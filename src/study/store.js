/* store.js — 学习助手状态仓库：响应式状态 + 云同步（clh-data 整包，按学号隔离）
 *
 * 数据分两层：
 *   - 课程/课件/考点/题目：IndexedDB（引擎层 db.js），云同步整包上传
 *   - 掌握状态/到期调度：localStorage（engine/srs.js），云同步 payload.mastery
 * 本模块持有 Vue 响应式状态，界面组件只读写这里；落盘与上云由内部防抖调度。
 *
 * 与旧独立学习助手的兼容：库名、表名、localStorage 键完全一致，同一浏览器里
 * 旧助手写入的课程与做题记录原地可用；退出登录由 wipeStudyData() 清空本机。 */
import { reactive, ref, computed, watch as vueWatch } from 'vue'
import { fetchBoardStudy } from '../api.js'
import { setAuthTokenProvider } from './engine/ai.js'
import * as db from './engine/db.js'
import { normMasteryRec, nextMastery, masteryOf as srsMasteryOf, isDue as srsIsDue, buildSession, dueLabel, levelName } from './engine/srs.js'
import { staticChaptersFor } from './content/index.js'

const MASTERY_KEY = 'clh-review-mastery'
const LAST_SYNC_KEY = 'clh-last-sync'
const SETTINGS_KEY = 'clh-ppt2mindmap'
const CRAM_KEY = 'clh-cram-v1'
const RV_INTERVALS = [0, 864e5, 3 * 864e5, 7 * 864e5, 16 * 864e5, 35 * 864e5]

/* ---------------- 响应式状态（界面消费） ---------------- */
export const study = reactive({
  courses: [],            // [{ id, name, decks:[{id,name,slides,points,questions,...}], images:[…] }]
  sharedBoards: [],       // 来自 /api/board/study：[{ key, courseId, courseName, canAnalyze, files:[{id,name,size,study}] }]
  activeCourseId: null,
  activeDeckId: null,
  viewMode: 'map',        // 'map' | 'bank' | 'review' | 'stats' | 'quiz'
  mastery: {},            // 卡片 key → { s, level, due, t }
  attempts: {},           // 题目 key → 做题记录
  cram: { attempts: {}, wrong: {}, exams: [] },  // 随机练习：统计 / 错题本 / 模拟卷历史
  lastSyncAt: Number(localStorage.getItem(LAST_SYNC_KEY) || 0),
  syncing: false,
  syncErr: '',
  settings: {
    condense: true, includeNotes: false, practiceMode: true, cloudAuto: true,
    board: { xh: '', password: '' },
    lastCourseId: null, lastDeckId: null, lastView: 'map',
  },
})

export const activeCourse = computed(() => study.courses.find(c => c.id === study.activeCourseId) || null)
export const activeDeck = computed(() =>
  (activeCourse.value && activeCourse.value.decks.find(d => d.id === study.activeDeckId)) || null)

/* ---------------- 掌握状态（复习调度） ---------------- */

const masteryOf = key => study.mastery[key] || { s: 'pending', level: 0, due: 0, t: 0 }
const isDueCard = c => isDue(srsMasteryOf(study.mastery, c.key))

/** 复习卡片：当前课程全部考点 + 题目 + 已完成图片题 */
export const reviewCards = computed(() => {
  const c = activeCourse.value
  if (!c) return []
  const cards = []
  for (const d of c.decks) {
    for (const p of d.points || []) {
      cards.push({
        key: 'p:' + normText(p.text).slice(0, 40),
        kind: 'point', stars: p.stars || 1, text: p.text, slideNo: p.slideNo,
        tags: p.tags || [], deckName: d.name,
        context: ((d.slides || [])[p.slideNo - 1] || {}).items
          ? d.slides[p.slideNo - 1].items.map(it => it.text) : [],
      })
    }
    for (const q of d.questions || []) {
      cards.push({
        key: 'q:' + normText(q.text).slice(0, 40),
        kind: 'question', qtype: q.type || '题目', text: q.text, slideNo: q.slideNo,
        points: q.points || [], deckName: d.name,
        answer: q.answer || '', pitfalls: q.pitfalls || [],
      })
    }
  }
  for (const img of c.images || []) {
    if (img.status !== 'done') continue
    cards.push({
      key: 'i:' + img.id,
      kind: 'question', qtype: img.type || '其他',
      text: String(img.md || '').replace(/[#*`>\n]+/g, ' ').trim().slice(0, 80) || '（图片题）',
      md: img.md, solution: img.solution, imageData: img.imageData,
      points: img.points || [], deckName: '图片题',
      answer: img.answer || '', pitfalls: img.pitfalls || [],
    })
  }
  return cards
})

function normText(t) { return String(t || '').trim().toLowerCase().replace(/\s+/g, '') }

/** 一次复习会话：到期卡在前（越早到期越靠前），未到期卡殿后自由练习 */
export const reviewSession = computed(() => buildSession(reviewCards.value, study.mastery))

export function markCard(key, state) {
  const now = Date.now()
  study.mastery[key] = nextMastery(masteryOf(key), state, now)
  persistMastery()
  scheduleCloudPush()
}

/* ---------------- 做题记录 ---------------- */
export function recordAttempt(qKey, status, extra = {}) {
  const prev = study.attempts[qKey]
  const rec = {
    qKey, status,
    wrongTags: extra.wrongTags || (prev && prev.status === '错' ? prev.wrongTags : []),
    updatedAt: Date.now(),
    ...(extra.meta || {}),
  }
  study.attempts[qKey] = rec
  db.attWrite(JSON.parse(JSON.stringify(rec)))
  scheduleCloudPush()
}
export async function loadAttempts() {
  for (const r of await db.attRead()) study.attempts[r.qKey] = r
}

/* ---------------- 设置 ---------------- */
try {
  const saved = JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}')
  Object.assign(study.settings, saved)
  study.settings.board = Object.assign({ xh: '', password: '', webOrigin: '' }, saved.board)
} catch (e) { /* 忽略损坏的本地配置 */ }
vueWatch(() => study.settings, v => localStorage.setItem(SETTINGS_KEY, JSON.stringify(v)), { deep: true })

/* ---------------- 掌握状态持久化与迁移 ---------------- */
function persistMastery() {
  try { localStorage.setItem(MASTERY_KEY, JSON.stringify(study.mastery)) } catch (e) { /* 配额满则只走云端 */ }
}
export function loadMasteryLocal() {
  let raw = {}
  try { raw = JSON.parse(localStorage.getItem(MASTERY_KEY) || '{}') } catch (e) { raw = {} }
  for (const [k, v] of Object.entries(raw)) {
    const rec = normMasteryRec(v)
    const cur = study.mastery[k]
    if (!cur || rec.t >= (cur.t || 0)) study.mastery[k] = rec
  }
}
loadMasteryLocal()

/* ---------------- 随机练习状态（localStorage 本地 + 云载荷 cram 字段） ---------------- */
function loadCramLocal() {
  try {
    const saved = JSON.parse(localStorage.getItem(CRAM_KEY) || 'null')
    if (saved && typeof saved === 'object') {
      study.cram.attempts = saved.attempts && typeof saved.attempts === 'object' ? saved.attempts : {}
      study.cram.wrong = saved.wrong && typeof saved.wrong === 'object' ? saved.wrong : {}
      study.cram.exams = Array.isArray(saved.exams) ? saved.exams : []
    }
  } catch (e) { /* 忽略损坏的本地数据 */ }
}
export function persistCramLocal() {
  try { localStorage.setItem(CRAM_KEY, JSON.stringify(study.cram)) } catch (e) { /* 配额满则只走云端 */ }
}
/** 云端 cram 覆盖本地（服务器权威，与 courses 同策略） */
export function applyRemoteCram(remote) {
  if (!remote || typeof remote !== 'object') return
  study.cram.attempts = remote.attempts && typeof remote.attempts === 'object' ? remote.attempts : {}
  study.cram.wrong = remote.wrong && typeof remote.wrong === 'object' ? remote.wrong : {}
  study.cram.exams = Array.isArray(remote.exams) ? remote.exams : []
  persistCramLocal()
}
loadCramLocal()

/* 深链 ?cram=题型:种子：根 store 已把视图切到学习助手，这里再切到随机练习模式，
 * CramView 挂载后由 consumeCramDeepLink() 消费参数直达题目 */
if (/[?&]cram=/.test(location.search || '')) {
  study.viewMode = 'quiz'
  study.settings.lastView = 'quiz'
}

/* ---------------- 投影隔离：板子课程投影 / 共享课件 deck 只在内存存活 ----------------
 * 投影数据（board-* 课程、shared deck）由 loadSharedStudy 从 /api/board/study 实时生成：
 * 不入 IndexedDB、不上云。否则切回标签页时 visibilitychange → onCloudDataEvent 用
 * clh-data 云端快照整包替换 study.courses，投影就会整体消失。 */
const isProjectedCourse = c => /^board-/.test(String(c && c.id) || '')
function stripProjections(courses) {
  return (Array.isArray(courses) ? courses : [])
    .filter(c => c && typeof c === 'object' && !isProjectedCourse(c))
    .map(c => {
      const copy = JSON.parse(JSON.stringify(c))
      copy.decks = (copy.decks || []).filter(d => !d.shared)
      return copy
    })
}

/* AI 引擎的令牌来源：跟随板子登录态 */
let authToken = ''
export function setStudyAuthToken(t) { authToken = t || ''; setAuthTokenProvider(() => authToken) }

/* ---------------- 课程读写 ---------------- */
export async function loadStudyCourses() {
  const raw = (await db.all()) || []
  // 清理历史遗留的投影课 / 共享 deck（早期版本曾误入库，现改由服务器实时投影）
  const staleIds = []
  for (const c of raw) if (isProjectedCourse(c)) staleIds.push(c.id)
  const list = raw.filter(c => !isProjectedCourse(c))
  for (const id of staleIds) await db.remove(id)
  for (const c of list) {
    const decks = (c.decks || []).filter(d => !d.shared)
    if (decks.length !== (c.decks || []).length) { c.decks = decks; await db.put(JSON.parse(JSON.stringify(c))) }
  }
  study.courses = list
  for (const c of study.courses) {
    c.decks = Array.isArray(c.decks) ? c.decks : []
    c.images = Array.isArray(c.images) ? c.images : []
    for (const d of c.decks) {
      d.slides = Array.isArray(d.slides) ? d.slides : []
      d.points = Array.isArray(d.points) ? d.points : []
      d.questions = Array.isArray(d.questions) ? d.questions : []
      if (!d.id) d.id = c.id + '-' + Math.random().toString(36).slice(2, 8)
    }
    for (const img of c.images || []) {
      if (img.status === 'processing') { img.status = 'error'; img.errMsg = '上次识别被中断' }
    }
  }
  // 恢复上次位置
  const c = study.courses.find(x => x.id === study.settings.lastCourseId)
  if (c) {
    study.activeCourseId = c.id
    const d = c.decks.find(x => x.id === study.settings.lastDeckId)
    if (d) { openDeck(c.id, d.id); return }
    study.viewMode = study.settings.lastView || 'bank'
  }
}

const lastSavedJson = new Map()
export function saveCourse(c) {
  if (!c) return
  const snapshot = JSON.stringify(c)
  if (lastSavedJson.get(String(c.id)) === snapshot) return
  lastSavedJson.set(String(c.id), snapshot)
  db.put(JSON.parse(snapshot))
}
export function saveActive() {
  if (activeCourse.value) {
    saveCourse(activeCourse.value)
    scheduleCloudPush()
  }
}

export function openDeck(courseId, deckId) {
  study.activeCourseId = courseId
  study.activeDeckId = deckId
  study.viewMode = 'map'
  study.settings.lastCourseId = courseId
  study.settings.lastDeckId = deckId
  study.settings.lastView = 'map'
}
export function openBank(courseId) {
  study.activeCourseId = courseId
  study.viewMode = 'bank'
  study.settings.lastCourseId = courseId
  study.settings.lastDeckId = null
  study.settings.lastView = 'bank'
}
export function openReview() {
  study.viewMode = 'review'
  study.settings.lastView = 'review'
}
export function openStats() {
  study.viewMode = 'stats'
  study.settings.lastView = 'stats'
}
export function openQuiz() {
  study.viewMode = 'quiz'
  study.settings.lastView = 'quiz'
}
export function goMap() {
  study.viewMode = 'map'
  study.settings.lastView = 'map'
  const c = activeCourse.value
  if ((!activeDeck.value || !c.decks.some(d => d.id === activeDeck.value.id)) && c && c.decks.length) {
    openDeck(c.id, c.decks[c.decks.length - 1].id)
  }
}

export async function removeStudyCourse(id) {
  await db.remove(id)
  lastSavedJson.delete(String(id))
  study.courses = study.courses.filter(x => x.id !== id)
  if (study.activeCourseId === id) {
    study.activeCourseId = null
    study.activeDeckId = null
  }
  scheduleCloudPush()
}

/* ---------------- 云同步（clh-data 整包，按学号隔离） ---------------- */
let cloudToken = ''
export function setCloudToken(t) { cloudToken = t || '' }

let applyingRemote = false
let pushTimer = 0
let pullInFlight = false
export function scheduleCloudPush() {
  if (!cloudToken || applyingRemote || !study.settings.cloudAuto) return
  if (pushTimer) return
  pushTimer = setTimeout(async () => {
    pushTimer = 0
    try { await cloudPushNow(false) } catch (e) { study.syncErr = e.message }
  }, 2500)
}

async function clhCall(path, opts = {}) {
  const headers = { ...(opts.headers || {}) }
  if (cloudToken) headers.Authorization = 'Bearer ' + cloudToken
  const res = await fetch(path, { ...opts, headers })
  const data = await res.json().catch(() => null)
  if (!res.ok) throw new Error((data && data.error) || ('接口返回 ' + res.status))
  return data
}

export async function cloudPushNow(notify = true) {
  study.syncErr = ''
  study.syncing = true
  try {
    await clhCall('/api/clh-data', {
      method: 'PUT',
      body: JSON.stringify({
        updatedAt: Date.now(),
        courses: stripProjections(study.courses),
        attempts: Object.values(study.attempts).map(a => JSON.parse(JSON.stringify(a))),
        mastery: JSON.parse(JSON.stringify(study.mastery)),
        cram: JSON.parse(JSON.stringify(study.cram)),
      }),
    })
    study.lastSyncAt = Date.now()
    localStorage.setItem(LAST_SYNC_KEY, String(study.lastSyncAt))
    if (notify) console.log('[study] 已上传到云端')
  } finally {
    study.syncing = false
  }
}

export async function cloudPullNow() {
  study.syncErr = ''
  study.syncing = true
  pullInFlight = true
  try {
    const r = await clhCall('/api/clh-data')
    if (!r || !Array.isArray(r.courses)) {
      if (r === null) return false       // 云端从未同步过
      return false
    }
    applyingRemote = true
    try {
      // 只取个人课程（投影课不入云，云端遗留的投影一并剥离），随后重新投影板子课程
      study.courses = stripProjections(r.courses)
      for (const c of study.courses) await db.put(JSON.parse(JSON.stringify(c)))
      study.attempts = {}
      if (Array.isArray(r.attempts)) {
        for (const rec of r.attempts) {
          study.attempts[rec.qKey] = rec
          db.attWrite(JSON.parse(JSON.stringify(rec)))
        }
      }
      study.mastery = normMasteryRec(r.mastery || {})
      persistMastery()
      applyRemoteCram(r.cram)
      study.activeCourseId = null
      study.activeDeckId = null
    } finally {
      applyingRemote = false
    }
    study.lastSyncAt = Date.now()
    localStorage.setItem(LAST_SYNC_KEY, String(study.lastSyncAt))
    await loadSharedStudy()
    return true
  } finally {
    study.syncing = false
    pullInFlight = false
  }
}

/* 云端到达（SSE data 事件）时由 App 层调用：拉取云端并合并学习数据。
 * 切回标签页时 visibilitychange 也会触发这里——替换后必须重新投影板子课程，
 * 否则学习助手里直连共享板的内容会整体消失。 */
export async function onCloudDataEvent() {
  if (pullInFlight || applyingRemote || !cloudToken) return
  try {
    const r = await clhCall('/api/clh-data')
    if (!r || !Array.isArray(r.courses)) return
    applyingRemote = true
    try {
      // 服务器权威：个人课程整包以云端为准（投影课不入云，云端遗留投影一并剥离）
      study.courses = stripProjections(r.courses)
      for (const c of study.courses) await db.put(JSON.parse(JSON.stringify(c)))
      if (r.attempts) {
        study.attempts = {}
        for (const rec of r.attempts) { study.attempts[rec.qKey] = rec; db.attWrite(JSON.parse(JSON.stringify(rec))) }
      }
      if (r.mastery && typeof r.mastery === 'object') {
        study.mastery = normMasteryRec(r.mastery)
        persistMastery()
      }
      applyRemoteCram(r.cram)
    } finally {
      applyingRemote = false
    }
    await loadSharedStudy()
  } catch (e) { /* 静默，下次广播再试 */ }
}

/* 退出登录：清空本机全部学习数据（云端保留） */
export async function wipeStudyData() {
  await db.clearAll()
  study.courses = []
  study.activeCourseId = null
  study.activeDeckId = null
  study.mastery = {}
  study.attempts = {}
  study.cram = { attempts: {}, wrong: {}, exams: [] }
  localStorage.removeItem(CRAM_KEY)
  study.lastSyncAt = 0
  localStorage.removeItem(LAST_SYNC_KEY)
}

/* 学习课程与板子课程同名匹配（共享附件/推送定位用） */
const normName = s => String(s || '').trim().toLowerCase().replace(/\s+/g, '')
export function findStudyCourseByName(name) {
  const n = normName(name)
  if (!n) return null
  return study.courses.find(c => normName(c.name) === n)
    || study.courses.find(c => normName(c.name).includes(n) || n.includes(normName(c.name)))
    || null
}
export function ensureStudyCourseByName(name) {
  const hit = findStudyCourseByName(name)
  if (hit) return hit
  const c = { id: db.uid(), name: String(name || '我的课程'), createdAt: new Date().toISOString(), decks: [], images: [] }
  study.courses.push(c)
  saveCourse(c)
  scheduleCloudPush()
  return c
}

/* ---------------- 共享板已审核课件同步（直连板子课程） ---------------- */
export async function loadSharedStudy() {
  if (!cloudToken) { study.sharedBoards = []; return }
  try {
    const r = await fetchBoardStudy()
    const boards = Array.isArray(r?.boards) ? r.boards : []
    study.sharedBoards = boards
    // 把板子课程与已分析共享课件同步投影进 study.courses，做到无需手动导入课程/课件
    for (const b of boards) {
      let c = findStudyCourseByName(b.courseName)
      if (!c) {
        // 无同名个人课程才建投影课（board- 前缀，仅内存存活）
        c = { id: 'board-' + (b.courseId || b.key), name: b.courseName, boardKey: b.key, canAnalyze: !!b.canAnalyze, createdAt: new Date().toISOString(), decks: [], images: [] }
        study.courses.push(c)
      }
      // 有同名个人课程则只把共享 deck 挂进去，课程本身保持个人属性
      // 同步已分析好的共享课件（按 sharedFileId 去重更新）
      const sharedFiles = (b.files || []).filter(f => f.study && f.study.status === 'ready')
      for (const f of sharedFiles) {
        const deckId = 'sf-' + f.id
        const existing = c.decks.find(d => d.id === deckId)
        const baseName = String(f.name || '').replace(/\.(pptx|pdf)$/i, '')
        const deckData = {
          id: deckId,
          sharedFileId: f.id,
          boardKey: b.key,
          shared: true,
          name: baseName,
          fileName: f.name,
          slides: [],
          tree: f.study.tree || null,
          aiTree: f.study.tree || null,
          points: Array.isArray(f.study.points) ? f.study.points : [],
          questions: Array.isArray(f.study.questions) ? f.study.questions : [],
          analyzedAt: f.study.analyzedAt || 0,
          analyzedBy: f.study.analyzedBy || '',
          engine: f.study.engine || 'local',
          aiModel: f.study.aiModel || '',
        }
        if (existing) Object.assign(existing, deckData)
        else c.decks.push(deckData)
      }
      // 代码库静态章节（src/study/content/）：课程名命中即注入虚拟章节课件，排在最前。
      // 内容由开发组在仓库里维护，替代已下线的 AI 生成；未命中课程不受影响。
      const chapters = staticChaptersFor(b.courseName)
      for (let i = 0; i < chapters.length; i++) {
        const ch = chapters[i]
        const deckId = 'st-' + normName(b.courseName) + '-' + i
        const deckData = {
          id: deckId,
          shared: true,
          staticRepo: true,
          boardKey: b.key,
          name: ch.name,
          fileName: '',
          slides: [],
          tree: ch.tree || null,
          points: Array.isArray(ch.points) ? ch.points : [],
          questions: Array.isArray(ch.questions) ? ch.questions : [],
          analyzedAt: 0,
          analyzedBy: '',
          engine: 'repo',
          aiModel: '',
        }
        const existing = c.decks.find(d => d.id === deckId)
        if (existing) Object.assign(existing, deckData)
        else c.decks.push(deckData)
      }
      const stDecks = c.decks.filter(d => d.staticRepo)
      const restDecks = c.decks.filter(d => !d.staticRepo)
      c.decks = [...stDecks, ...restDecks]
    }
    if (!study.activeCourseId && study.courses.length) {
      study.activeCourseId = study.courses[0].id
      const first = study.courses[0]
      if (first.decks.length) study.activeDeckId = first.decks[0].id
    }
  } catch (e) {
    console.warn('[study] 拉取共享课件失败:', e.message)
  }
}

/* ---------------- 学习助手视图联动 ---------------- */
/* AI 引擎令牌 / 云同步令牌跟随板子登录态（App 在会话变化时调用） */
export function syncStudyAuth(token) {
  setAuthTokenProvider(() => token || '')
  setCloudToken(token || '')
}
/* 课程页深链：设置待聚焦的学习课程名，StudyView 挂载/监听后自动选中 */
export const presetCourseName = ref('')
export function focusStudyCourse(name) {
  presetCourseName.value = name
}
