/* render.js — 题面/解析渲染：$...$ 走 KaTeX，[[t:key|文字]] 变成可点击名词。
 * 生成器产出的字符串是一方内容，非数学段请勿使用 <> 字符（用 ≤ ≥ ≥ 代替）。 */
import katex from 'katex'
import 'katex/dist/katex.min.css'

const KATEX_OPTS = { throwOnError: false, output: 'html' }

/** 题面 HTML：$..$ → KaTeX；[[t:key|label]] → .cram-term */
export function kt(str = '') {
  const marked = String(str).replace(/\[\[t:([\w-]+)\|([^\]]+)\]\]/g,
    (_, key, label) => `<span class="cram-term" data-term="${key}">${label}</span>`)
  const parts = marked.split('$')
  let out = ''
  for (let i = 0; i < parts.length; i++) {
    if (i % 2 === 1 && parts[i]) out += katex.renderToString(parts[i], KATEX_OPTS)
    else out += parts[i]
  }
  return out
}

/** 纯文本化（复制给 AI / 存档用）：术语取显示文字，公式去 TeX 壳 */
export function ktPlain(str = '') {
  return String(str)
    .replace(/\[\[t:([\w-]+)\|([^\]]+)\]\]/g, (_, _k, label) => label)
    .replace(/\$([^$]*)\$/g, (_, tex) =>
      tex.replace(/\\frac\s*{([^}]*)}{([^}]*)}/g, '(($1)/($2))')
        .replace(/\\leq|\\le/g, '≤').replace(/\\geq|\\ge/g, '≥')
        .replace(/\\times/g, '×').replace(/\\cup/g, '∪').replace(/\\cap/g, '∩')
        .replace(/\\sim/g, '~').replace(/\\infty/g, '∞')
        .replace(/\\sqrt\s*{([^}]*)}/g, '√($1)')
        .replace(/\\[a-zA-Z]+\s*/g, ' ').replace(/[{}]/g, '').trim())
}

export function ktPlainAll(items) { return (items || []).map(ktPlain) }

/** 复制文本到剪贴板（HTTP 局域网无 navigator.clipboard，落回 execCommand） */
export async function copyText(text) {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch (e) { /* 落到下面的兜底 */ }
  try {
    const ta = document.createElement('textarea')
    ta.value = text
    ta.style.position = 'fixed'; ta.style.opacity = '0'
    document.body.appendChild(ta)
    ta.select()
    const ok = document.execCommand('copy')
    ta.remove()
    return ok
  } catch (e) { return false }
}
