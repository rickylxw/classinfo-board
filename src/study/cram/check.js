/* check.js — 答案判分：数值（分数/小数/百分数）+ 选择（对/错、选项）+ 文本 */

/** 解析用户输入为数值：支持 0.25 / 3/5 / 25% / .5，非法返回 null */
export function parseNum(s) {
  if (s == null) return null
  let t = String(s).trim().replace(/\s+/g, '').replace('％', '%')
  if (!t) return null
  let pct = false
  if (t.endsWith('%')) { pct = true; t = t.slice(0, -1) }
  let v = null
  const fm = /^(-?\d+(?:\.\d+)?)\/(-?\d+(?:\.\d+)?)$/.exec(t)
  if (fm) {
    const d = parseFloat(fm[2])
    v = d === 0 ? null : parseFloat(fm[1]) / d
  } else if (/^-?(?:\d+(?:\.\d+)?|\.\d+)$/.test(t)) {
    v = parseFloat(t)
  }
  if (v == null || Number.isNaN(v)) return null
  return pct ? v / 100 : v
}

/** 单空判分：{ ok, empty, note } —— note 给展示用（用户的值或错误类型） */
export function checkField(field, raw) {
  const input = String(raw ?? '').trim()
  if (!input) return { ok: false, empty: true, note: '还没填' }
  if (field.kind === 'num') {
    const v = parseNum(input)
    if (v == null) return { ok: false, note: '格式不对' }
    const tol = field.tol != null ? field.tol : Math.max(1e-9, Math.abs(field.value) * 1e-6)
    return { ok: Math.abs(v - field.value) <= tol, note: input }
  }
  if (field.kind === 'choice') {
    return { ok: input === String(field.value), note: input }
  }
  const norm = s => String(s).replace(/\s+/g, '').toLowerCase()
  return { ok: norm(input) === norm(String(field.value)), note: input }
}

/** 整题判分：results 与 fields 一一对应；okAll = 全空都对 */
export function gradeFields(fields, inputs) {
  const results = (fields || []).map(f => ({ field: f, ...checkField(f, inputs && inputs[f.key]) }))
  return {
    results,
    okAll: results.length > 0 && results.every(r => r.ok),
    correct: results.filter(r => r.ok).length,
    total: results.length,
  }
}
