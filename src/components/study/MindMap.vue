<script setup>
/* MindMap.vue — 思维导图画布（SVG）
 * 布局计算在 engine/layout.js；本组件负责渲染、平移缩放、折叠、节点双击编辑、导出。
 * 主题适配：分支/根用固定调色板填充（白字，深浅色均可读），叶子节点用 var(--card)+彩色描边。
 * 折叠状态为组件内部状态；工具栏通过 defineExpose 的方法驱动（fitView/expandAll/…）。 */
import { ref, reactive, computed, watch, onMounted, onBeforeUnmount, nextTick } from 'vue'
import { layoutTree, buildSvg } from '../../study/engine/layout.js'

const props = defineProps({
  tree: { type: Object, default: null },
  isKp: { type: Function, default: () => false },   // 节点名是否命中考点（⭐）
  baseName: { type: String, default: 'mindmap' },   // 导出文件名基础
})
const emit = defineEmits(['rename', 'focus-deck'])

const wrapEl = ref(null)
const svgEl = ref(null)
const editorEl = ref(null)
const canvasW = ref(800), canvasH = ref(600)
const view = reactive({ x: 0, y: 0, k: 1 })
const collapsed = reactive(new Set())
const rev = ref(0)
const selectedId = ref(null)
const editing = ref(null)

const PALETTE = ['#e6514e', '#ef7d2f', '#dfa010', '#7cb342', '#26a69a', '#3b8fe3', '#5c6bc0', '#9c5bc4', '#ec6bab', '#8d6e63']
const family = computed(() => getComputedStyle(document.body).fontFamily || DEFAULT_FAMILY)
const DEFAULT_FAMILY = "'Segoe UI','Microsoft YaHei',system-ui,sans-serif"
const measCtx = document.createElement('canvas').getContext('2d')
function measure(text, font) {
  measCtx.font = font.replace('__FONT__', family.value)
  return measCtx.measureText(text).width
}
function fontOf(depth) {
  const fs = depth === 0 ? 17 : depth === 1 ? 14 : 12.5
  const fw = depth === 0 ? 700 : depth === 1 ? 600 : 400
  return { fs, fw, font: `${fw} ${fs}px __FONT__` }
}

const layout = computed(() => layoutTree(props.tree, {
  collapsed,
  isKp: name => props.isKp(name),
  measure,
}))
const nodes = computed(() => { rev.value; return layout.value.nodes })
const links = computed(() => { rev.value; return layout.value.links })
const bounds = computed(() => layout.value.bounds)

let resizeObserver = null
onMounted(() => {
  const el = wrapEl.value
  if (!el) return
  resizeObserver = new ResizeObserver(() => {
    canvasW.value = el.clientWidth
    canvasH.value = el.clientHeight
  })
  resizeObserver.observe(el)
  canvasW.value = el.clientWidth
  canvasH.value = el.clientHeight
})
onBeforeUnmount(() => resizeObserver && resizeObserver.disconnect())

watch(() => [props.tree, canvasW.value, canvasH.value], () => nextTick(fitView))

/* ---------- 平移缩放 ---------- */
let pan = null
function onDown(e) {
  if (e.button !== 0) return
  pan = { x: e.clientX, y: e.clientY, ox: view.x, oy: view.y, moved: false }
}
function onMove(e) {
  if (!pan) return
  const dx = e.clientX - pan.x, dy = e.clientY - pan.y
  if (!pan.moved && Math.abs(dx) + Math.abs(dy) > 4) pan.moved = true
  if (pan.moved) { view.x = pan.ox + dx; view.y = pan.oy + dy }
}
function onUp() { setTimeout(() => (pan = null), 0) }
function zoomAt(sx, sy, factor) {
  const k2 = Math.min(4, Math.max(0.12, view.k * factor))
  view.x = sx - (sx - view.x) * (k2 / view.k)
  view.y = sy - (sy - view.y) * (k2 / view.k)
  view.k = k2
}
function onWheel(e) {
  const rect = wrapEl.value.getBoundingClientRect()
  zoomAt(e.clientX - rect.left, e.clientY - rect.top, e.deltaY < 0 ? 1.12 : 1 / 1.12)
}
function zoomIn() { zoomAt(canvasW.value / 2, canvasH.value / 2, 1.2) }
function zoomOut() { zoomAt(canvasW.value / 2, canvasH.value / 2, 1 / 1.2) }
function fitView() {
  const b = bounds.value
  if (!b || !canvasW.value) return
  const k = Math.min((canvasW.value - 60) / b.w, (canvasH.value - 60) / b.h, 1.2)
  view.k = Math.max(0.12, k)
  view.x = (canvasW.value - b.w * view.k) / 2 - b.minX * view.k
  view.y = (canvasH.value - b.h * view.k) / 2 - b.minY * view.k
}

/* ---------- 折叠 / 展开 ---------- */
function toggleNode(n) {
  if (collapsed.has(n.id)) collapsed.delete(n.id)
  else collapsed.add(n.id)
  rev.value++
}
function expandAll() { collapsed.clear(); rev.value++; nextTick(fitView) }
function collapseBranches() {
  ;(function walk(n, depth) {
    if (depth >= 1 && n.children && n.children.length) collapsed.add(n.id)
    ;(n.children || []).forEach(c => walk(c, depth + 1))
  })(props.tree || { children: [] }, 0)
  rev.value++
  nextTick(fitView)
}

/* ---------- 选中 / 聚焦 / 编辑 ---------- */
function onNodeClick(n) {
  if (pan && pan.moved) return
  selectedId.value = n.id
  if (n.slideNo) emit('focus-deck', n.slideNo)
}
function focusSlide(no) {
  const n = nodes.value.find(v => v.slideNo === no && v.depth === 1)
    || nodes.value.find(v => v.slideNo === no)
  if (!n) return
  selectedId.value = n.id
  view.x = canvasW.value / 2 - (n.x + n.w / 2) * view.k
  view.y = canvasH.value / 2 - (n.y + n.h / 2) * view.k
}
function findTreeNode(id) {
  let found = null
  ;(function walk(n) { if (n.id === id) { found = n; return } ; (n.children || []).forEach(walk) })(props.tree || {})
  return found
}
function startEdit(n) {
  const rect = wrapEl.value.getBoundingClientRect()
  const k = view.k
  editing.value = {
    id: n.id,
    value: n.name,
    style: {
      left: rect.left + view.x + n.x * k + 'px',
      top: rect.top + view.y + n.y * k + 'px',
      width: Math.max(n.w * k, 150) + 'px',
      height: Math.max(n.h * k, 40) + 'px',
      fontSize: Math.max(12, n.fs * k) + 'px',
    },
  }
  nextTick(() => { editorEl.value && editorEl.value.select() })
}
function endEdit(save) {
  const ed = editing.value
  if (!ed) return
  editing.value = null
  if (!save) return
  const name = ed.value.replace(/\s+/g, ' ').trim()
  const node = findTreeNode(ed.id)
  if (node && name && name !== node.name) emit('rename', { id: ed.id, name })
}

/* ---------- 导出（颜色解析为当前主题实际值） ---------- */
function svgSnapshot() {
  const b = bounds.value
  if (!b || !svgEl.value) return null
  const clone = svgEl.value.cloneNode(true)
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
  clone.setAttribute('width', Math.round(b.w))
  clone.setAttribute('height', Math.round(b.h))
  clone.setAttribute('viewBox', `${b.minX} ${b.minY} ${Math.round(b.w)} ${Math.round(b.h)}`)
  const g = clone.querySelector('g')
  if (g) g.removeAttribute('transform')
  const css = getComputedStyle(document.body)
  const bg = document.createElementNS('http://www.w3.org/2000/svg', 'rect')
  bg.setAttribute('x', b.minX); bg.setAttribute('y', b.minY)
  bg.setAttribute('width', Math.round(b.w)); bg.setAttribute('height', Math.round(b.h))
  bg.setAttribute('fill', css.getPropertyValue('--card').trim() || '#ffffff')
  clone.insertBefore(bg, clone.firstChild)
  // style 里的 CSS 变量解析为实际颜色（离屏导出没有页面 CSS 环境）
  for (const el of [clone, ...clone.querySelectorAll('[style*="var("]')]) {
    const style = el.getAttribute('style')
    if (!style) continue
    el.setAttribute('style', style.replace(/var\((--[a-z0-9-]+)(?:\s*,[^)]*)?\)/gi, (_, name) => css.getPropertyValue(name).trim() || '#94a3b8'))
  }
  return clone
}
function baseName() {
  const b = props.baseName || 'mindmap'
  return b.replace(/[\\/:*?"<>|\s]+/g, '_').slice(0, 40) || 'mindmap'
}
function download(name, blob) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 4000)
}
function exportSVG() {
  const clone = svgSnapshot()
  if (!clone) return false
  const data = new XMLSerializer().serializeToString(clone)
  download(baseName() + '.svg', new Blob(['<?xml version="1.0" encoding="UTF-8"?>\n' + data], { type: 'image/svg+xml;charset=utf-8' }))
  return true
}
function exportPNG() {
  const clone = svgSnapshot()
  if (!clone) return Promise.resolve(false)
  const data = new XMLSerializer().serializeToString(clone)
  const url = URL.createObjectURL(new Blob([data], { type: 'image/svg+xml;charset=utf-8' }))
  return new Promise(resolve => {
    const img = new Image()
    img.onload = () => {
      const scale = 2
      const cv = document.createElement('canvas')
      cv.width = Math.round(parseFloat(clone.getAttribute('width'))) * scale
      cv.height = Math.round(parseFloat(clone.getAttribute('height'))) * scale
      const c2 = cv.getContext('2d')
      c2.fillStyle = '#ffffff'
      c2.fillRect(0, 0, cv.width, cv.height)
      c2.drawImage(img, 0, 0, cv.width, cv.height)
      URL.revokeObjectURL(url)
      cv.toBlob(blob => {
        if (blob) { download(baseName() + '.png', blob); resolve(true) } else resolve(false)
      }, 'image/png')
    }
    img.onerror = () => { URL.revokeObjectURL(url); resolve(false) }
    img.src = url
  })
}
defineExpose({ fitView, expandAll, collapseBranches, focusSlide, exportSVG, exportPNG })
</script>

<template>
  <section
    class="mm-canvas" ref="wrapEl"
    @pointerdown="onDown" @pointermove="onMove" @pointerup="onUp" @pointerleave="onUp"
    @wheel.prevent="onWheel" @dragover.prevent="$emit('drag-active', true)"
    @dragleave.prevent="$emit('drag-active', false)" @drop.prevent="$emit('drop', $event)">
    <svg ref="svgEl" :width="canvasW" :height="canvasH" class="mm-svg" style="touch-action:none">
      <g :transform="`translate(${view.x},${view.y}) scale(${view.k})`">
        <path v-for="l in links" :key="l.key" :d="l.d" :stroke="l.hue"
              :stroke-width="l.w" fill="none" stroke-linecap="round" opacity="0.85"/>
        <g v-for="n in nodes" :key="n.id" class="mm-node"
           :class="{ selected: n.id === selectedId }"
           :transform="`translate(${n.x},${n.y})`"
           @click.stop="onNodeClick(n)" @dblclick.stop="startEdit(n)">
          <rect :width="n.w" :height="n.h" rx="9"
                :fill="n.depth >= 2 ? 'var(--card)' : n.hue"
                :stroke="n.depth >= 2 ? n.hue : n.hue"
                :stroke-width="n.depth >= 2 ? 1.4 : 0"/>
          <text v-for="(ln, i) in n.lines" :key="i"
                :x="n.textX" :y="n.textY0 + i * n.lh"
                :font-size="n.fs" :font-weight="n.fw"
                :fill="n.depth >= 2 ? 'var(--text)' : '#ffffff'" :text-anchor="n.anchor">{{ ln }}</text>
          <text v-if="n.star" :x="n.side === 1 ? n.w + 5 : -5" y="6"
                font-size="13" text-anchor="middle">⭐</text>
          <g v-if="n.childrenCount" class="mm-toggle" @click.stop="toggleNode(n)">
            <circle :cx="n.toggleX" :cy="n.h / 2" r="8" :fill="n.hue" stroke="#fff" stroke-width="1.5"/>
            <text :x="n.toggleX" :y="n.h / 2 + 3.5" text-anchor="middle" font-size="11"
                  fill="#fff" font-weight="bold">{{ n.collapsed ? '+' : '−' }}</text>
          </g>
          <text v-if="n.collapsed" :x="n.countX" :y="n.h / 2 + 4"
                :text-anchor="n.side === 1 ? 'start' : 'end'" font-size="11"
                style="fill: var(--muted)">{{ n.childrenCount }} 项</text>
        </g>
      </g>
    </svg>

    <div class="zoom-ctrl" v-show="nodes.length">
      <button @click="zoomIn" title="放大">＋</button>
      <button @click="fitView" title="适应窗口">⛶</button>
      <button @click="zoomOut" title="缩小">－</button>
    </div>

    <textarea v-if="editing" class="mm-editor" v-model="editing.value"
              :style="editing.style" @keydown.enter.prevent="endEdit(true)" @keydown.esc.prevent="endEdit(false)"
              @blur="endEdit(true)" :ref="el => (editorEl = el)" spellcheck="false"></textarea>
  </section>
</template>

<style scoped>
.mm-canvas {
  position: relative; overflow: hidden;
  background: var(--bg-soft);
  border-radius: var(--radius);
  min-height: 320px;
  cursor: grab;
}
.mm-canvas:active { cursor: grabbing; }
.mm-svg { display: block; }
.mm-node { cursor: pointer; }
.mm-node.selected > rect { stroke-width: 2.5; }
.mm-node > text { pointer-events: none; }
.mm-toggle { cursor: pointer; }
.mm-editor {
  position: fixed; z-index: 60;
  border: 2px solid var(--accent); border-radius: 6px;
  outline: none; background: var(--card); color: var(--text);
  padding: 4px 6px; resize: none;
  font-family: "PingFang SC", "Microsoft YaHei", sans-serif;
}
.zoom-ctrl {
  position: absolute; right: 10px; bottom: 10px;
  display: flex; flex-direction: column; gap: 4px;
}
.zoom-ctrl button {
  width: 30px; height: 30px; border-radius: 8px;
  border: 1px solid var(--line); background: var(--card); color: var(--text);
  font-size: 15px; cursor: pointer;
}
.zoom-ctrl button:hover { border-color: var(--accent); color: var(--accent); }
</style>
