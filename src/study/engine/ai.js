/* ai.js — AI 接口调用（OpenAI 兼容的 chat/completions）
 * 统一经板子后端 /api/ai-proxy 中转：浏览器直连各家接口会遇到 CORS、HTTPS 页面请求
 * http 接口被当混合内容拦截、校园网到境外接口不稳定等问题；走板子服务器转发则全部规避，
 * 局域网 / 板子服务器上的 Ollama 也能用。API Key 只随请求体透传，后端不落盘、不记日志。
 * 后端较旧没有该端点时，回退为浏览器直连。 */

const PROXY = '/api/ai-proxy'

/* 会话令牌由应用层（src/study/store.js）注入：引擎层不直接依赖应用状态，便于独立测试 */
let tokenProvider = () => ''
export function setAuthTokenProvider(fn) { tokenProvider = fn || (() => '') }

function directFetch(url, apiKey, payload, signal) {
  return fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + (apiKey || '') },
    body: JSON.stringify(payload),
    signal,
  })
}

async function aiFetch(url, apiKey, payload, signal) {
  const token = tokenProvider()
  try {
    const res = await fetch(PROXY, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
      body: JSON.stringify({ target: url, apiKey, payload }),
      signal,
    })
    // 响应带 X-Ai-Proxy 头 = 确实是中转端点的应答（含它转回来的上游 4xx/5xx）；否则说明后端没有该端点
    if (!res.headers.get('x-ai-proxy')) return directFetch(url, apiKey, payload, signal)
    return res
  } catch (e) {
    if (e.name === 'AbortError') throw e          // 主动超时，不再回退直连
    return directFetch(url, apiKey, payload, signal)
  }
}

function providerMessage(data, status) {
  const err = data && data.error
  if (err && typeof err === 'object' && err.message) return String(err.message)
  if (typeof err === 'string' && err) return err
  if (data && typeof data.message === 'string') return data.message
  return '接口返回 ' + status
}

/* 串行队列：同时只发一个请求，避免并发触发服务商 429 */
let aiChain = Promise.resolve()

/**
 * @param {string} url      完整的 chat/completions 地址
 * @param {string} apiKey
 * @param {object} body     OpenAI 格式请求体
 * @param {number} [timeoutMs]
 * @returns {Promise<string>} 模型回复的文本
 */
export function chatCompletion(url, apiKey, body, timeoutMs = 240000) {
  const run = async () => {
    const ctrl = new AbortController()
    const timer = setTimeout(() => ctrl.abort(), timeoutMs)
    try {
      let res = await aiFetch(url, apiKey, body, ctrl.signal)
      if (res.status === 429) {                    // 限流：等 3 秒自动重试一次
        await new Promise(r => setTimeout(r, 3000))
        res = await aiFetch(url, apiKey, body, ctrl.signal)
      }
      const data = await res.json().catch(() => null)
      if (!res.ok) throw new Error(providerMessage(data, res.status))
      let content = (data && data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content) || ''
      if (Array.isArray(content)) content = content.map(c => c.text || '').join('')
      return String(content)
    } catch (e) {
      if (e.name === 'AbortError') throw new Error('AI 响应超时，请稍后重试')
      if (e instanceof TypeError) throw new Error('无法连接接口（检查网络与接口地址）')
      throw e
    } finally {
      clearTimeout(timer)
    }
  }
  const p = aiChain.then(run, run)                 // 无论前一个成功失败都接着执行
  aiChain = p.then(() => {}, () => {})
  return p
}
