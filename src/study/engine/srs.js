/* srs.js — 间隔重复调度（SM-2 lite）
 * 每张复习卡的掌握状态：{ s:'known'|'again', level:0..5, due:到期时间戳, t:最后复习时间戳 }
 *   没记住 → 级别归零，AGAIN_DELAY 之后再次到期
 *   记住了 → 级别 +1，按 RV_INTERVALS[level] 顺延（1 / 3 / 7 / 16 / 35 天）
 * 状态随学习数据云同步（payload.mastery），按卡片 key 存放。 */
export const RV_INTERVALS = [0, 864e5, 3 * 864e5, 7 * 864e5, 16 * 864e5, 35 * 864e5]
export const AGAIN_DELAY = 6e5          // 10 分钟
const LEGACY_KNOWN_DELAY = 2592e5       // 旧版「记住了」没有时间信息：3 天后自然到期

/** 单条记录规范化：旧版把状态存成 'known' | 'again' 字符串，读取时自动升级为对象 */
export function normMasteryRec(v, now = Date.now()) {
  if (v && typeof v === 'object') {
    return {
      s: v.s === 'again' ? 'again' : 'known',
      level: Math.min(5, Math.max(0, Number(v.level) || 0)),
      due: Number(v.due) || 0,
      t: Number(v.t) || 0,
    }
  }
  return v === 'again'
    ? { s: 'again', level: 0, due: 0, t: 0 }
    : { s: 'known', level: 1, due: now + LEGACY_KNOWN_DELAY, t: 0 }
}

export function normMasteryMap(raw, now = Date.now()) {
  const out = {}
  if (raw && typeof raw === 'object') {
    for (const [k, v] of Object.entries(raw)) out[k] = normMasteryRec(v, now)
  }
  return out
}

/** 一次复习后的新状态 */
export function nextMastery(prev, state, now = Date.now()) {
  const level = state === 'again' ? 0 : Math.min(5, ((prev && prev.level) || 0) + 1)
  const due = state === 'again' ? now + AGAIN_DELAY : now + RV_INTERVALS[level]
  return { s: state, level, due, t: now }
}

/** 没有记录的卡视为新卡：到期时间 0 → 立即该复习 */
export const masteryOf = (mastery, key) => mastery[key] || { s: 'pending', level: 0, due: 0, t: 0 }

export function isDue(rec, now = Date.now()) {
  return rec.s === 'again' || (rec.due || 0) <= now
}

const DAY = 864e5, HOUR = 36e5, MIN = 6e4
/** 到期时间的简短说明：「现在」「约 8 分钟后」「2 天后」…… */
export function dueLabel(rec, now = Date.now()) {
  if (isDue(rec, now)) return '现在'
  const d = rec.due - now
  if (d < HOUR) return Math.max(1, Math.round(d / MIN)) + ' 分钟后'
  if (d < DAY) return Math.round(d / HOUR) + ' 小时后'
  return Math.round(d / DAY) + ' 天后'
}

export const LEVEL_NAMES = ['待学习', '初识', '入门', '熟悉', '熟练', '精通']
export const levelName = level => LEVEL_NAMES[Math.min(5, Math.max(0, level | 0))]

/**
 * 组建一次复习的会话队列：到期卡在前（越早到期越靠前），未到期卡按原顺序在后（自由练习）。
 * @param {Array} cards      卡片列表（含 key）
 * @param {object} mastery   key → 掌握状态
 * @param {number} now
 */
export function buildSession(cards, mastery, now = Date.now()) {
  const due = [], rest = []
  for (const c of cards) (isDue(masteryOf(mastery, c.key), now) ? due : rest).push(c)
  due.sort((a, b) => (masteryOf(mastery, a.key).due || 0) - (masteryOf(mastery, b.key).due || 0))
  return [...due, ...rest]
}

/** 「没记住」的卡在同一轮里隔几步再出现一次（当场巩固），而不是等 10 分钟后的下一次 */
export const AGAIN_STEP = 3
export function requeue(list, index, card) {
  const at = Math.min(list.length, index + AGAIN_STEP)
  list.splice(at, 0, card)
  return list
}
