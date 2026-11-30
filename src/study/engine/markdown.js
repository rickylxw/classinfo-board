/* markdown.js — 题面 / 解题方式的 Markdown 渲染
 * 与板子作业要求同一套 marked + DOMPurify，输出风格一致且防 XSS。
 * 额外处理行内公式：$...$ / $$...$$ 先摘出来占位（避免 Markdown 把公式里的 * _ 当强调语法），
 * 渲染并净化后再放回为 <code class="math">。 */
import { marked } from 'marked'
import DOMPurify from 'dompurify'

// 在 DOMPurify 默认 URI 白名单基础上不额外放开任何协议（题面里不需要自定义 scheme）
const escapeHtml = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

/** 把公式替换为占位符，返回处理后的文本与公式列表 */
function stashMath(text) {
  const maths = []
  const keep = tex => { maths.push(tex.trim()); return '%%MATH' + (maths.length - 1) + '%%' }
  let out = ''
  let i = 0
  while (i < text.length) {
    const ch = text[i]
    if (ch === '\\') { out += text.slice(i, i + 2); i += 2; continue }          // 转义字符原样保留
    if (ch === '`') {                                                             // 行内代码里不动公式
      const j = text.indexOf('`', i + 1)
      if (j === -1) { out += text.slice(i); break }
      out += text.slice(i, j + 1); i = j + 1; continue
    }
    if (ch === '$') {
      const before = text[i - 1]
      const block = text[i + 1] === '$'
      const close = block ? text.indexOf('$$', i + 2) : text.indexOf('$', i + 1)
      if (close !== -1 && !(before && /[\\A-Za-z0-9]/.test(before))) {           // 排除 \$ 转义与 "US$5" 这类货币写法
        const after = text[close + (block ? 2 : 1)]
        const inner = text.slice(i + (block ? 2 : 1), close)
        if (inner.trim() && !/\n\s*\n/.test(inner) && !(after && /[0-9]/.test(after))) {   // 排除 "$5 和 $6" 这类区间写法
          out += keep(inner)
          i = close + (block ? 2 : 1)
          continue
        }
      }
    }
    out += ch
    i++
  }
  return { text: out, maths }
}

export function renderMd(src) {
  const s = String(src || '')
  if (!s.trim()) return ''
  const { text, maths } = stashMath(s)
  // breaks：识别出的题面通常一行一句，按换行分行展示；不依赖其它模块对 marked 的全局配置
  let html = DOMPurify.sanitize(marked.parse(text, { breaks: true, gfm: true }))
  html = html.replace(/%%MATH(\d+)%%/g, (_, n) => '<code class="math">' + escapeHtml(maths[Number(n)]) + '</code>')
  return html
}
