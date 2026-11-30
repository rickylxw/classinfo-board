/* layout.js — 思维导图布局与导出
 * 横向 tidy-tree：根居中，一级分支按子树高度左右平衡分布，同侧各列左对齐。
 * 纯计算、不修改传入的树，输出 { nodes, links, bounds } 交给 SVG 渲染；
 * 文本测量通过 measure(text, font) → 宽度 注入（浏览器用 canvas，测试里可用估算函数）。 */

export const PALETTE = ['#e6514e', '#ef7d2f', '#dfa010', '#7cb342', '#26a69a', '#3b8fe3', '#5c6bc0', '#9c5bc4', '#ec6bab', '#8d6e63']
export const HGAP = 52
export const VGAP = 10
export const DEFAULT_FONT = '"PingFang SC", "Microsoft YaHei", "Segoe UI", system-ui, sans-serif'

const EMPTY = new Set()
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

let defaultMeasurer = null
/** 浏览器默认测量器：canvas 2D，字体跟随页面正文字体 */
function measurer() {
  if (!defaultMeasurer) {
    let family = DEFAULT_FONT
    try { family = getComputedStyle(document.body).fontFamily || family } catch (e) { /* 非浏览器环境 */ }
    const ctx = document.createElement('canvas').getContext('2d')
    defaultMeasurer = (text, font) => { ctx.font = font.replace('__FONT__', family); return ctx.measureText(text).width }
  }
  return defaultMeasurer
}

/** 各层级的几何样式（字号 / 字重）；颜色由渲染方按主题决定 */
function styleFor(depth) {
  if (depth === 0) return { fs: 17, fw: 700, font: '700 17px __FONT__' }
  if (depth === 1) return { fs: 14, fw: 600, font: '600 14px __FONT__' }
  return { fs: 12.5, fw: 400, font: '400 12.5px __FONT__' }
}

/** 逐字换行到 maxW 宽度、最多 maxLines 行；放不下的部分末尾加省略号 */
function wrapText(text, font, maxW, maxLines, measure) {
  const t = String(text)
  if (measure(t, font) <= maxW) return [t]
  const lines = []
  let cur = ''
  for (const ch of t) {
    if (cur && measure(cur + ch, font) > maxW) {
      lines.push(cur)
      if (lines.length === maxLines) break
      cur = ch
    } else cur += ch
  }
  if (lines.length < maxLines && cur) lines.push(cur)
  if (lines.join('').length < t.length && lines.length) {
    const last = lines[lines.length - 1]
    lines[lines.length - 1] = last.slice(0, Math.max(0, last.length - 1)) + '…'
  }
  return lines
}

/**
 * @param {{id,name,slideNo?,children?[]}} tree
 * @param {{collapsed?:Set, isKp?:(name:string)=>boolean, measure?:(text:string,font:string)=>number}} [opts]
 *   collapsed  被折叠节点的 id 集合；isKp  节点名是否命中考点（渲染 ⭐）
 */
export function layoutTree(tree, opts = {}) {
  const collapsed = opts.collapsed || EMPTY
  const isKp = opts.isKp || (() => false)
  const measure = opts.measure || measurer()
  if (!tree) return { nodes: [], links: [], bounds: null }

  const geo = new Map()
  let hueIdx = 0
  const g = n => geo.get(n)

    ;(function measureNode(n, depth, hue) {
    const st = styleFor(depth)
    const maxW = depth === 0 ? 260 : depth === 1 ? 190 : 160
    const lines = wrapText(n.name, st.font, maxW, depth === 0 ? 3 : 4, measure)
    const lh = st.fs * 1.5
    const padX = depth === 0 ? 20 : 14, padY = depth === 0 ? 13 : 9
    const w = Math.ceil(Math.max(40, ...lines.map(L => measure(L, st.font)))) + padX * 2
    const h = Math.ceil(lines.length * lh + padY * 2)
    const expanded = !!(n.children && n.children.length) && !collapsed.has(n.id)
    geo.set(n, { depth, hue, fs: st.fs, fw: st.fw, lines, lh, padX, w, h, textY0: padY + st.fs * 1.02, expanded })
    if (expanded) {
      let sum = 0
      for (const c of n.children) {
        measureNode(c, depth + 1, depth === 0 ? PALETTE[hueIdx++ % PALETTE.length] : hue)
        sum += g(c).sub + VGAP
      }
      g(n).childSum = sum - VGAP
      g(n).sub = Math.max(g(n).childSum, h)
    } else {
      g(n).childSum = 0
      g(n).sub = h
    }
  })(tree, 0, null)

  // 每一层的列宽 = 该层最宽的节点
  const colW = []
  for (const info of geo.values()) colW[info.depth] = Math.max(colW[info.depth] || 0, info.w)
  const colXRight = [0], colXLeft = [0]
  for (let d = 1; d < colW.length; d++) {
    colXRight[d] = colXRight[d - 1] + colW[d - 1] + HGAP
    colXLeft[d] = colXLeft[d - 1] - (colW[d - 1] + HGAP) - colW[d]
  }

  // 根的一级分支左右分摊：谁那边矮就放谁那边（根被折叠时没有已测量的子节点）
  let leftH = 0, rightH = 0
  for (const c of tree.children || []) {
    if (!g(c)) continue
    g(c).side = leftH <= rightH ? -1 : 1
    if (g(c).side === -1) leftH += g(c).sub + VGAP
    else rightH += g(c).sub + VGAP
  }
  leftH = Math.max(leftH - VGAP, 0)
  rightH = Math.max(rightH - VGAP, 0)
  const root = g(tree)
  const center = Math.max(leftH, rightH, root.h) / 2
  root.x = 0
  root.y = center - root.h / 2
  root.side = 1

  function place(n, top) {
    const info = g(n)
    info.y = top + (info.sub - info.h) / 2
    info.x = info.side === -1 ? colXLeft[info.depth] : colXRight[info.depth]
    info.anchor = info.side === -1 ? 'end' : 'start'
    info.textX = info.side === -1 ? info.w - info.padX : info.padX
    if (info.expanded) {
      let cy = top + (info.sub - info.childSum) / 2
      for (const c of n.children) { g(c).side = info.side; place(c, cy); cy += g(c).sub + VGAP }
    }
  }
  for (const side of [-1, 1]) {
    let cy = center - (side === -1 ? leftH : rightH) / 2
    for (const c of tree.children || []) {
      if (!g(c) || g(c).side !== side) continue
      place(c, cy)
      cy += g(c).sub + VGAP
    }
  }

  const nodes = [], links = []
  function edge(p, c) {
    const P = g(p), C = g(c)
    const x1 = C.side === 1 ? P.x + P.w : P.x
    const y1 = P.y + P.h / 2
    const x2 = C.side === 1 ? C.x : C.x + C.w
    const y2 = C.y + C.h / 2
    const dx = (x2 - x1) * 0.5
    return {
      key: `${p.id}-${c.id}`,
      d: `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`,
      hue: C.hue,
      w: C.depth === 1 ? 3 : C.depth === 2 ? 2 : 1.4,
    }
  }
  ;(function emit(n) {
    const i = g(n)
    nodes.push({
      id: n.id, name: n.name, slideNo: n.slideNo, depth: i.depth, side: i.side,
      x: i.x, y: i.y, w: i.w, h: i.h, lines: i.lines,
      fs: i.fs, fw: i.fw, hue: i.hue, lh: i.lh, textX: i.textX, textY0: i.textY0, anchor: i.anchor,
      childrenCount: (n.children || []).length,
      collapsed: !i.expanded && (n.children || []).length > 0,
      star: isKp(n.name),
      toggleX: i.side === 1 ? i.w : 0,
      countX: i.side === 1 ? i.w + 13 : -13,
    })
    if (i.expanded) for (const c of n.children) { links.push(edge(n, c)); emit(c) }
  })(tree)

  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity
  for (const n of nodes) {
    minX = Math.min(minX, n.x); minY = Math.min(minY, n.y)
    maxX = Math.max(maxX, n.x + n.w + 30); maxY = Math.max(maxY, n.y + n.h + 30)
  }
  const bounds = nodes.length ? { minX: minX - 40, minY: minY - 40, w: maxX - minX + 80, h: maxY - minY + 80 } : null
  return { nodes, links, bounds }
}

/**
 * 生成可独立打开的 SVG（导出 PNG / SVG 用）。页面上的导图用 CSS 变量着色，
 * 导出时由调用方传入当前主题的实际颜色，保证深色模式下导出的图同样可读。
 * @param {{nodes:Array,links:Array,bounds:object}} layout  layoutTree 的输出
 * @param {{root:string,hueFallback:string,leaf:string,leafText:string,muted:string,bg:string,font:string}} colors
 */
export function buildSvg(layout, colors) {
  const { nodes, links, bounds } = layout
  if (!bounds) return ''
  const pick = n => n.hue || colors.hueFallback
  const font = colors.font || DEFAULT_FONT
  const escFont = esc(font)
  const parts = []
  for (const l of links) {
    parts.push(`<path d="${l.d}" fill="none" stroke="${pick(l)}" stroke-width="${l.w}" stroke-linecap="round" opacity="0.8"/>`)
  }
  for (const n of nodes) {
    const fill = n.depth >= 2 ? colors.leaf : pick(n)
    const stroke = n.depth >= 2 ? pick(n) : fill
    const text = n.depth >= 2 ? colors.leafText : '#ffffff'
    parts.push(`<g transform="translate(${n.x},${n.y})">`)
    parts.push(`<rect width="${n.w}" height="${n.h}" rx="10" fill="${fill}" stroke="${stroke}" stroke-width="${n.depth >= 2 ? 1.4 : 0}"/>`)
    n.lines.forEach((ln, i) => {
      parts.push(`<text x="${n.textX}" y="${n.textY0 + i * n.lh}" font-family="${escFont}" font-size="${n.fs}" font-weight="${n.fw}" fill="${text}" text-anchor="${n.anchor}">${esc(ln)}</text>`)
    })
    if (n.star) {
      parts.push(`<text x="${n.side === 1 ? n.w + 5 : -5}" y="6" font-size="13" text-anchor="middle">⭐</text>`)
    }
    if (n.childrenCount) {
      const cy = n.h / 2
      parts.push(`<circle cx="${n.toggleX}" cy="${cy}" r="8" fill="${pick(n)}" stroke="${colors.bg}" stroke-width="1.5"/>`)
      parts.push(`<text x="${n.toggleX}" y="${cy + 3.5}" text-anchor="middle" font-size="11" fill="#ffffff" font-weight="bold">${n.collapsed ? '+' : '−'}</text>`)
      if (n.collapsed) {
        parts.push(`<text x="${n.countX}" y="${cy + 4}" text-anchor="${n.side === 1 ? 'start' : 'end'}" font-size="11" fill="${colors.muted}">${n.childrenCount} 项</text>`)
      }
    }
    parts.push('</g>')
  }
  const w = Math.ceil(bounds.w), h = Math.ceil(bounds.h)
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="${bounds.minX} ${bounds.minY} ${w} ${h}">`
    + `<rect x="${bounds.minX}" y="${bounds.minY}" width="${w}" height="${h}" fill="${colors.bg}"/>`
    + parts.join('')
    + '</svg>'
}
