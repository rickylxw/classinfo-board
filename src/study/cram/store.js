/* store.js — 随机练习状态：挂在 study.cram 上，本地 localStorage 优先、
 * 随 clh-data 云载荷同步（服务器权威，整包覆盖，与课程数据同一节奏）。 */
import { computed } from 'vue'
import { study, scheduleCloudPush, persistCramLocal } from '../store.js'
import { courseKeyOfCourseName } from './generators/index.js'

export const cramWrongCount = computed(() => Object.keys(study.cram.wrong || {}).length)

/** 当前课程的题库 key（null = 未匹配到任何题库，如只有其他课程） */
export const cramActiveCourseKey = computed(() => {
  const c = study.courses.find(x => x.id === study.activeCourseId) || study.courses[0] || null
  return c ? courseKeyOfCourseName(c.name) : null
})
export const cramActiveCourseName = computed(() =>
  (study.courses.find(x => x.id === study.activeCourseId) || study.courses[0] || {}).name || '')

/** 每题型聚合统计：{ typeId: { n, r, w } } */
export const cramTypeStats = computed(() => {
  const out = {}
  for (const [key, rec] of Object.entries(study.cram.attempts || {})) {
    const typeId = key.split(':')[0]
    const t = out[typeId] || (out[typeId] = { n: 0, r: 0, w: 0 })
    t.n += rec.n || 0; t.r += rec.r || 0; t.w += rec.w || 0
  }
  return out
})

/** 提交判分后记录：全对清出错题本，否则记入（含当次答案便于重做对照） */
export function recordCramResult(typeId, seed, okAll, answers, note = '') {
  const key = typeId + ':' + seed
  const a = study.cram.attempts[key] || (study.cram.attempts[key] = { n: 0, r: 0, w: 0, last: 0 })
  a.n += 1
  if (okAll) a.r += 1; else a.w += 1
  a.last = Date.now()
  if (okAll) delete study.cram.wrong[key]
  else study.cram.wrong[key] = { typeId, seed, at: Date.now(), answers: { ...(answers || {}) }, ...(note ? { note } : {}) }
  persistCramLocal()
  scheduleCloudPush()
}

export function removeCramWrong(key) {
  delete study.cram.wrong[key]
  persistCramLocal()
  scheduleCloudPush()
}

export function clearCramWrong() {
  study.cram.wrong = {}
  persistCramLocal()
  scheduleCloudPush()
}

/** 交卷结果入档（保留最近 20 份） */
export function recordCramExam(exam) {
  study.cram.exams = [exam, ...(study.cram.exams || [])].slice(0, 20)
  persistCramLocal()
  scheduleCloudPush()
}

/* 深链 ?cram=题型:种子 —— 由根 store 在启动时把视图切到学习助手，这里消费参数直达题目 */
const m = /[?&]cram=([\w-]+):(\d+)/.exec(location.search || '')
export const cramDeepLink = m ? { typeId: m[1], seed: Number(m[2]) } : null
export function consumeCramDeepLink() {
  if (!cramDeepLink) return null
  try {
    const rest = (location.search || '').replace(/([?&])cram=[\w-]+:\d+/, '$1').replace(/[?&]$/, '')
    history.replaceState(null, '', location.pathname + rest)
  } catch (e) { /* 忽略 */ }
  return cramDeepLink
}
