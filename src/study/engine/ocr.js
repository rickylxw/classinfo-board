/* ocr.js — 图片题目识别
 *   visionExtract(dataURL, cfg, pointNames)  AI 视觉：题面 Markdown + 解题方式 + 知识点
 *   ocrImage(dataURL, onProgress)            本地 OCR（Tesseract.js，引擎首次使用需联网下载）
 *   ocrToQuestion(text)                       OCR 文本 → 题面
 *
 * 本地 OCR 的引擎脚本来自第三方 CDN，不在持有登录令牌的主页面里执行：
 * 放进一个 sandbox="allow-scripts"（没有同源权限）的隐藏辅助页 /clh/ocr.html，
 * 它读不到板子的 localStorage / DOM，与主页面只通过 postMessage 交换图片和文字。
 * 辅助页内复用一个识别 worker：批量导入图片题时，只有第一张需要加载引擎与中文模型。 */
import { chatCompletion } from './ai.js'

/* ---------------- AI 视觉识别 ---------------- */
const VISION_SYS = [
  '你是题目整理助手。识别图片中的题目，只输出一个 JSON 对象，不要任何其他文字：',
  '{"md":"题面（Markdown；数学公式用 $...$ LaTeX；保留选项/图形描述）","type":"选择|填空|判断|计算|简答|思考|其他","solution":"解题思路与关键步骤（Markdown，简洁，含最终答案）","points":["涉及的知识点，尽量使用给定列表中的名称"]}',
  '若图片不是题目，md 里简要说明图片内容，type 用「其他」，solution 留空。',
].join('\n')

export async function visionExtract(dataURL, cfg, pointNames) {
  let content = await chatCompletion(cfg.baseUrl.replace(/\/+$/, '') + '/chat/completions', cfg.apiKey, {
    model: cfg.visionModel || cfg.model || 'gpt-4o-mini',
    temperature: 0.2,
    messages: [
      { role: 'system', content: VISION_SYS },
      {
        role: 'user',
        content: [
          { type: 'text', text: '本课程知识点列表：' + (pointNames.join('、') || '（暂无）') },
          { type: 'image_url', image_url: { url: dataURL } },
        ],
      },
    ],
  })
  content = String(content).trim()
  if (Array.isArray(content)) content = content.map(c => c.text || '').join('')   // 兼容分段返回
  content = String(content).trim()

  // 优先按约定的 JSON 解析；解析失败则视为纯 OCR 模型（如 GLM-OCR），
  // 把整段返回当作题面 markdown —— 解题方式与知识点需手动补充。
  const jsonStr = (content.match(/\{[\s\S]*\}/) || [])[0]
  if (jsonStr) {
    try {
      const obj = JSON.parse(jsonStr)
      if (obj.md || obj.question || obj.content) {
        return {
          md: String(obj.md || obj.question || obj.content).trim(),
          type: String(obj.type || '其他'),
          solution: String(obj.solution || '').trim(),
          points: Array.isArray(obj.points) ? obj.points.map(s => String(s).trim()).filter(Boolean).slice(0, 4) : [],
        }
      }
    } catch (e) { /* JSON 损坏 → 走纯文本分支 */ }
  }
  const md = content.replace(/^```(?:markdown|md)?\s*\n?/i, '').replace(/\n?```\s*$/, '').trim()
  if (!md) throw new Error('接口返回内容为空')
  return { md, type: '其他', solution: '', points: [] }
}

/* ---------------- 本地 OCR（沙箱辅助页） ---------------- */
const READY_TIMEOUT = 15000

let frame = null
let ready = false
let seq = 0
let inFlight = false            // 一次只识别一张：进度回调按 id 对得上，也不会同时起多个重 worker
const jobs = new Map()          // id → { resolve, reject, onProgress }
const queue = []                // 待投递的图片

function ensureFrame() {
  if (frame) return frame
  frame = document.createElement('iframe')
  frame.src = '/clh/ocr.html'
  frame.setAttribute('sandbox', 'allow-scripts')
  frame.setAttribute('aria-hidden', 'true')
  frame.tabIndex = -1
  frame.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;border:0;visibility:hidden'
  window.addEventListener('message', onMessage)
  document.body.appendChild(frame)
  setTimeout(() => { if (!ready) failAll(new Error('OCR 辅助页加载失败')) }, READY_TIMEOUT)
  return frame
}

function failAll(err) {
  const pending = [...jobs.values()]
  jobs.clear()
  queue.length = 0
  inFlight = false
  for (const j of pending) j.reject(err)
}

function onMessage(e) {
  if (!frame || e.source !== frame.contentWindow) return     // 只认辅助页发来的消息
  const d = e.data
  if (!d || typeof d !== 'object') return
  if (d.type === 'ocr-ready') { ready = true; pump(); return }
  if (d.type === 'ocr-progress') {
    const j = jobs.get(d.id)
    if (j && j.onProgress) j.onProgress(d.status, d.progress)
    return
  }
  if (d.type !== 'ocr-done' && d.type !== 'ocr-error') return
  const job = jobs.get(d.id)
  if (!job) return
  jobs.delete(d.id)
  inFlight = false
  if (d.type === 'ocr-done') job.resolve(String(d.text || '').trim())
  else job.reject(new Error(d.message || 'OCR 识别失败'))
  pump()
}

function pump() {
  if (!ready || inFlight || !queue.length || !frame?.contentWindow) return
  const task = queue.shift()
  inFlight = true
  frame.contentWindow.postMessage({ type: 'ocr', id: task.id, image: task.image }, '*')
}

/**
 * @param {string} dataURL   图片 data URL
 * @param {(status:string, progress:number) => void} [onProgress]
 * @returns {Promise<string>} 识别出的文字
 */
export function ocrImage(dataURL, onProgress) {
  return new Promise((resolve, reject) => {
    ensureFrame()
    const id = ++seq
    jobs.set(id, { resolve, reject, onProgress })
    queue.push({ id, image: dataURL })
    pump()
  })
}

export function ocrToQuestion(text) {
  const t = String(text || '').replace(/[ \t]+/g, ' ').trim()
  return {
    md: t ? '## 题面\n\n' + t : '',
    type: '其他',
    solution: '',
    points: [],
  }
}
