<script setup>
/* StudyView.vue — 学习助手（原 CLH）原生视图
 * 视图：导图（课件 → 思维导图 + 考点/题目抽屉）/ 题目本 / 复习（间隔重复）/ 弱点画像
 * 数据：IndexedDB 本地优先 + clh-data 云同步（按学号隔离）；AI 走 /api/ai-proxy 中转
 * 与旧内嵌版差异：板子设计体系原生界面（深浅色自适应）、AI/云同步登录态直连会话 */
import { ref, reactive, computed, watch, onMounted, onBeforeUnmount, nextTick } from 'vue'
import { store, toast } from '../../store.js'
import { session } from '../../api.js'
import * as api from '../../api.js'
import * as db from '../../study/engine/db.js'
import {
  study, activeCourse, activeDeck,
  loadStudyCourses, loadSharedStudy, loadAttempts, saveCourse, saveActive,
  openDeck, openBank, goMap, openReview, openStats,
  removeStudyCourse, setCloudToken, setStudyAuthToken,
  cloudPushNow, cloudPullNow, scheduleCloudPush, onCloudDataEvent,
  loadMasteryLocal, reviewCards, reviewSession, markCard,
  presetCourseName, findStudyCourseByName, ensureStudyCourseByName,
} from '../../study/store.js'
import { analyzeAndPublishBoardFile, isAnalyzableFile } from '../../study/analyzeBoardFile.js'
import { parsePptx } from '../../study/engine/pptx.js'
import { parsePdf } from '../../study/engine/pdfdoc.js'
import * as SummaryBuilder from '../../study/engine/summary.js'
import * as KnowledgeExtractor from '../../study/engine/knowledge.js'
import { renderMd } from '../../study/engine/markdown.js'
import { visionExtract, ocrImage, ocrToQuestion } from '../../study/engine/ocr.js'
import { chatCompletion } from '../../study/engine/ai.js'
import { buildItems, matchCourse, boardKeyOf, buildBoardSubmitMarkdown } from '../../study/engine/boardItems.js'
import MindMap from './MindMap.vue'

const Q_TYPE_LIST = ['选择', '填空', '判断', '计算', '简答', '思考', '例题', '习题', '其他']
const WRONG_TAGS = ['概念不清', '公式记错', '末端操作', '约定未锁']
const AI_PRESETS = {
  zhipu:       { baseUrl: 'https://open.bigmodel.cn/api/paas/v4', model: 'glm-4-flash' },
  zhipuCoding: { baseUrl: 'https://open.bigmodel.cn/api/coding/paas/v4', model: 'glm-5.3-flash' },
  deepseek:    { baseUrl: 'https://api.deepseek.com/v1', model: 'deepseek-chat' },
  moonshot:    { baseUrl: 'https://api.moonshot.cn/v1', model: 'moonshot-v1-8k' },
  qwen:        { baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1', model: 'qwen-plus' },
  ollama:      { baseUrl: 'http://192.168.3.5:11434/v1', model: '' },
}
const AI_SYSTEM = [
  '你是课程笔记助手。用户给出 PPT 课件逐页大纲，请提炼为一张思维导图。',
  '只输出一个 JSON 对象，格式：{"name":"课件主题","children":[{"name":"要点","children":[{"name":"子要点"}]}]}。',
  '要求：层级最多 4 层；每个节点不超过 16 个字；合并同义重复内容；覆盖全部一级主题；不要输出 JSON 以外的任何文字。',
].join('\n')

/* ---------- 学习课程联动：课程页 / 侧栏 preset ---------- */
watch(presetCourseName, async name => {
  if (!name) return
  if (!study.courses.length) await loadStudyCourses()
  const c = ensureStudyCourseByName(name)
  if (c) openBank(c.id)
  presetCourseName.value = ''
})
function focusStudyCourse(name) {
  presetCourseName.value = name
  store.view = { type: 'clh', id: null, q: '' }
}

/* ---------- 顶部状态 ---------- */
const fileInput = ref(null), folderInput = ref(null), imgInput = ref(null)
const view = computed(() => study.viewMode)
const loadingText = ref('')
const exportMenu = ref(false)
const dragActive = ref(false)
const showKP = ref(false)
const showAI = ref(false)
const showCloud = ref(false)
const showBoardPush = ref(false)
const showBoardFiles = ref(false)
const showBoardSubmit = ref(false)
const previewImage = ref(null)
const aiForm = reactive({ baseUrl: '', apiKey: '', model: '', visionModel: '', boardXh: '', boardPassword: '', boardWebOrigin: '' })

function showToast(msg, type = 'success') { toast(msg, type === 'error' ? 'error' : '') }

/* ---------- 云同步 ---------- */
const cloudErr = ref('')
const cloudBusy = ref(false)
const cloudLoggedIn = ref(false)
const cloudInfo = computed(() => session.xh || '')
let applyingRemote = false
let pushTimer = 0

function syncCredentialsReady() { return !!session.token }
async function clhCall(path, opts = {}) {
  const headers = { ...(opts.headers || {}) }
  if (session.token) headers.Authorization = 'Bearer ' + session.token
  const res = await fetch(path, { ...opts, headers })
  const data = await res.json().catch(() => null)
  if (!res.ok) throw new Error((data && data.error) || ('接口返回 ' + res.status))
  return data
}
async function cloudPull(notify = true) {
  cloudErr.value = ''
  cloudBusy.value = true
  try {
    const applied = await cloudPullNow()
    if (notify) showToast(applied ? '已拉取云端数据' : '云端暂无数据', applied ? 'success' : '')
  } catch (e) {
    cloudErr.value = '拉取失败：' + e.message
  } finally {
    cloudBusy.value = false
  }
}
async function cloudPush(notify = true) {
  cloudErr.value = ''
  cloudBusy.value = true
  try {
    await cloudPushNow(false)
    if (notify) showToast('已上传到云端', 'success')
  } catch (e) {
    cloudErr.value = '上传失败：' + e.message
  } finally {
    cloudBusy.value = false
  }
}
function openCloudSync() {
  showCloud.value = true
  cloudErr.value = ''
  if (!session.token) cloudErr.value = '请先登录板子账号'
}

/* ---------- 课程 / 作业状态 ---------- */
const addingCourse = ref(false)
const newCourseName = ref('')
const renamingId = ref(null)
const renameValue = ref('')
const renameEl = ref(null)

const bankFilter = ref('')
const bankStatus = ref('')
const revealMap = reactive({})
const wrongSel = ref('')
const attemptsMap = computed(() => study.attempts)

const activeCourseId = computed(() => study.activeCourseId)
const activeDeckId = computed(() => study.activeDeckId)
const viewMode = computed(() => study.viewMode)
const slides = computed(() => activeDeck.value?.slides || [])
const tree = computed(() => {
  const deck = activeDeck.value
  if (!deck) return null
  // 自定义树（AI 重提炼）与共享课件的板载树（服务器 AI 整理结果）直接使用
  if ((deck.treeCustom || deck.shared) && deck.tree) return deck.tree
  return SummaryBuilder.buildTree(deck.slides || [], deck.deckTitle || deck.name, {
    condense: study.settings.condense, includeNotes: study.settings.includeNotes, fallbackName: deck.name,
  })
})
const deckTitle = computed(() => activeDeck.value?.deckTitle || activeDeck.value?.name || '')

function ensureCourse() {
  if (activeCourse.value) return activeCourse.value
  const c = ensureStudyCourseByName('我的课程')
  study.activeCourseId = c.id
  return c
}
function startAddCourse() { addingCourse.value = true; newCourseName.value = '' }
function confirmAddCourse() {
  const name = newCourseName.value.trim() || `课程 ${study.courses.length + 1}`
  const c = ensureStudyCourseByName(name) || ensureStudyCourseByName(name)
  if (study.courses.find(x => x.id === c.id) && c.name !== name) c.name = name
  addingCourse.value = false
  saveCourse(c)
  openBank(c.id)
  showToast(`已创建「${c.name}」`)
}
function startRename(c) { renamingId.value = c.id; renameValue.value = c.name; nextTick(() => renameEl.value && renameEl.value.focus()) }
function setRenameEl(el) { renameEl.value = el }
function confirmRename(c) {
  if (renamingId.value !== c.id) return
  const name = renameValue.value.trim()
  if (name) c.name = name
  renamingId.value = null
  saveCourse(c)
}
async function removeCourse(c) {
  if (!confirm(`删除课程「${c.name}」及其全部作业和题目？此操作不可恢复。`)) return
  for (const d of c.decks || []) await dbRemoveFile(d.id)
  await removeStudyCourse(c.id)
  showToast('课程已删除')
}
async function removeDeck(c, d) {
  if (!confirm(`从「${c.name}」移除作业「${d.name}」？`)) return
  c.decks = c.decks.filter(x => x.id !== d.id)
  await dbRemoveFile(d.id)
  if (study.activeDeckId === d.id) study.activeDeckId = null
  saveCourse(c)
}
async function dbRemoveFile(id) { const { removeFile } = await import('../../study/engine/db.js'); await removeFile(id) }

function openBankById(id) { openBank(id); bankFilter.value = '' }
function bankCount(c) {
  return c.decks.reduce((s, d) => s + (d.questions || []).length, 0) + (c.images || []).length
}

/* ---------- 导图：解析 / AI / 折叠 ---------- */
const aiLoading = ref(false)
const aiButtonTitle = computed(() =>
  study.settings.ai.baseUrl && study.settings.ai.apiKey ? '用 AI 重新提炼导图' : '先在设置中配置 AI 接口（可选）')
function applyPreset(name) {
  const p = AI_PRESETS[name]
  if (!p) return
  aiForm.baseUrl = p.baseUrl
  if (p.model) aiForm.model = p.model
  showToast('已填入 ' + name + ' 接口地址与默认模型，请补全 API Key')
}
function openAI() {
  Object.assign(aiForm, study.settings.ai)
  showAI.value = true
}
function saveAI() {
  study.settings.ai = { baseUrl: aiForm.baseUrl, apiKey: aiForm.apiKey, model: aiForm.model, visionModel: aiForm.visionModel }
  showAI.value = false
  showToast('设置已保存')
}
async function aiSummarize() {
  if (!study.settings.ai.baseUrl || !study.settings.ai.apiKey) {
    openAI()
    showToast('使用 AI 总结前，请先填写接口配置', 'error')
    return
  }
  aiLoading.value = true
  try {
    const content = await chatCompletion(study.settings.ai.baseUrl.replace(/\/+$/, '') + '/chat/completions', study.settings.ai.apiKey, {
      model: study.settings.ai.model || 'gpt-4o-mini',
      temperature: 0.3,
      messages: [
        { role: 'system', content: AI_SYSTEM },
        { role: 'user', content: `课件标题：${deckTitle.value}\n\n${SummaryBuilder.outlineText(slides.value)}` },
      ],
    })
    const jsonStr = (content.match(/\{[\s\S]*\}/) || [])[0]
    if (!jsonStr) throw new Error('回复中没有 JSON')
    const deck = activeDeck.value
    deck.tree = SummaryBuilder.normalizeAITree(JSON.parse(jsonStr))
    deck.treeCustom = true
    saveCourse(activeCourse.value)
    mm.value && mm.value.fitView()
    showToast('AI 总结完成')
  } catch (err) {
    showToast('AI 总结失败：' + err.message + '（已保留当前导图）', 'error')
  } finally {
    aiLoading.value = false
  }
}

/* ---------- 画布交互 / 拖放导入 ---------- */
const mm = ref(null)
function onRenameNode({ id, name }) {
  const deck = activeDeck.value
  if (!deck) return
  const find = n => { if (n.id === id) return n; for (const c of n.children || []) { const r = find(c); if (r) return r } return null }
  const node = find(tree.value)
  if (node) {
    node.name = name
    deck.treeCustom = true
    deck.tree = JSON.parse(JSON.stringify(tree.value))
    saveCourse(activeCourse.value)
  }
}
function pickFile() { fileInput.value && fileInput.value.click() }
function pickFolder() { folderInput.value && folderInput.value.click() }
function onFile(e) {
  const files = [...(e.target.files || [])]
  e.target.value = ''
  if (files.length) parseQueue(files)
}
function onFolder(e) {
  const all = [...(e.target.files || [])]
  e.target.value = ''
  if (!all.length) return
  const pptx = all.filter(f => /\.(pptx|pdf)$/i.test(f.name))
  const skipped = all.length - pptx.length
  if (!pptx.length) { showToast('文件夹里没有 .pptx / .pdf 文件', 'error'); return }
  parseQueue(pptx, skipped)
}
async function onDrop(e) {
  dragActive.value = false
  const dt = e.dataTransfer
  if (!dt) return
  const files = [], skippedSet = { n: 0 }
  const entries = []
  for (const item of (dt.items || [])) {
    const en = item.webkitGetAsEntry && item.webkitGetAsEntry()
    if (en) entries.push(en)
  }
  const walk = async entry => {
    if (!entry) return
    if (entry.isFile) {
      const f = await new Promise(res => entry.file(res, () => res(null)))
      if (f && /\.(pptx|pdf)$/i.test(f.name)) files.push(f); else skippedSet.n++
    } else if (entry.isDirectory) {
      const reader = entry.createReader()
      let batch
      do {
        batch = await new Promise(res => reader.readEntries(res, () => res([])))
        for (const en of batch) await walk(en)
      } while (batch.length)
    }
  }
  for (const en of entries) await walk(en)
  if (!files.length) {
    if (skippedSet.n) showToast(`拖入的内容里没有 .pptx / .pdf 文件（跳过 ${skippedSet.n} 个其他文件）`, 'error')
    return
  }
  parseQueue(files, skippedSet.n)
}
async function parseQueue(files, skippedExt = 0) {
  const course = ensureCourse()
  const ok = [], failed = []
  const multi = files.length > 1
  for (let i = 0; i < files.length; i++) {
    const f = files[i]
    const label = multi ? `(${i + 1}/${files.length}) ${f.name} · ` : ''
    try {
      ok.push(await parseOne(course, f, label))
    } catch (err) {
      failed.push(`${f.name}（${err.message || '解析失败'}）`)
    }
  }
  loadingText.value = ''
  if (ok.length) {
    saveCourse(course)
    openDeck(ok[0].course.id, ok[0].deck.id)
  }
  const parts = [`导入 ${ok.length} 个课件`]
  if (skippedExt) parts.push(`跳过 ${skippedExt} 个非课件文件`)
  if (failed.length) parts.push(`失败 ${failed.length} 个`)
  showToast(parts.join('，'), ok.length ? '' : 'error')
}
async function parseOne(course, file, label = '') {
  const isPdf = /\.pdf$/i.test(file.name)
  if (!isPdf && !/\.pptx$/i.test(file.name)) {
    throw new Error('仅支持 .pptx / .pdf；旧版 .ppt 请先另存为 .pptx 或导出 PDF')
  }
  loadingText.value = `${label}正在读取文件…`
  const result = isPdf
    ? await parsePdf(file, {
        onProgress: (i, n) => (loadingText.value = `${label}正在解析第 ${i} / ${n} 页…`),
        fallbackName: file.name.replace(/\.pdf$/i, ''),
      })
    : await parsePptx(file, {
        includeNotes: study.settings.includeNotes,
        onProgress: (i, n) => (loadingText.value = `${label}正在解析第 ${i} / ${n} 页…`),
      })
  const deck = {
    id: dbUid(),
    name: result.title || file.name.replace(/\.(pptx|pdf)$/i, ''),
    deckTitle: result.title,
    addedAt: new Date().toISOString(),
    slides: result.slides,
    points: [], questions: [],
    tree: null, treeCustom: false,
    kpSource: 'local', hasFile: false,
  }
  deck.hasFile = await dbPutFile(deck.id, file, file.name)
  deck.points = KnowledgeExtractor.extractLocal(deck.slides)
  deck.questions = KnowledgeExtractor.linkQuestions(
    KnowledgeExtractor.extractQuestions(deck.slides), deck.points)
  if (course.decks.some(d => d.name === deck.name)) {
    const keep = confirm('课程里已存在同名课件「' + deck.name + '」，仍要再导入一份吗？（取消则跳过这个文件）')
    if (!keep) throw new Error('已跳过（课程中已有同名课件）')
  }
  course.decks.unshift(deck)
  return { course, deck }
}

/* ---------- 考点 / 题目抽屉 ---------- */
const kpTab = ref('points')
const kpFilter = ref(0)
const kpAILoading = ref(false)
const kpList = computed(() => activeDeck.value?.points || [])
const qList = computed(() => activeDeck.value?.questions || [])
const kpStats = computed(() => {
  const s = { 1: 0, 2: 0, 3: 0 }
  for (const p of kpList.value) s[p.stars] = (s[p.stars] || 0) + 1
  return s
})
const kpFiltered = computed(() => kpFilter.value ? kpList.value.filter(p => p.stars === kpFilter.value) : kpList.value)
function extractLocal() {
  const deck = activeDeck.value
  if (!deck || !deck.slides.length) return
  deck.points = KnowledgeExtractor.extractLocal(deck.slides)
  deck.questions = KnowledgeExtractor.linkQuestions(
    KnowledgeExtractor.extractQuestions(deck.slides), deck.points)
  deck.kpSource = 'local'
  deck.kpAI = true
  saveCourse(activeCourse.value)
}
async function extractAI() {
  if (!study.settings.ai.baseUrl || !study.settings.ai.apiKey) {
    openAI()
    showToast('AI 提取前请先配置接口', 'error')
    return
  }
  kpAILoading.value = true
  try {
    const { points, questions } = await KnowledgeExtractor.aiExtractAll(slides.value, deckTitle.value, study.settings.ai)
    const deck = activeDeck.value
    deck.points = points
    deck.questions = questions
    deck.kpSource = 'ai'
    deck.kpAI = true
    saveCourse(activeCourse.value)
    showToast(`AI 提取到 ${points.length} 个考点、${questions.length} 道题`)
  } catch (err) {
    showToast('AI 提取失败：' + err.message + '（已保留当前结果）', 'error')
  } finally {
    kpAILoading.value = false
  }
}
function focusSlide(no) { mm.value && mm.value.focusSlide(no) }
function rebuildTree() {
  const deck = activeDeck.value
  if (!deck) return
  deck.treeCustom = false
  deck.tree = null
  saveCourse(activeCourse.value)
}
watch(() => [study.settings.condense, study.settings.includeNotes],
  () => { if (slides.value.length) rebuildTree() })

/* ---------- 题目本（课程级） ---------- */
const bankItems = computed(() => {
  const c = activeCourse.value
  if (!c) return []
  const out = []
  for (const d of c.decks) {
    (d.questions || []).forEach((q, i) => out.push({
      ...q, key: `d${d.id}-${i}`, source: 'ppt', deckName: d.name, deckId: d.id,
    }))
  }
  (c.images || []).forEach(img => out.push({
    ...img, key: `i${img.id}`, source: 'image',
    slideNo: null, deckName: '图片题',
  }))
  return out
})
const bankTypes = computed(() => {
  const set = []
  for (const q of bankItems.value) if (!set.includes(q.type)) set.push(q.type)
  return set
})
const bankFiltered = computed(() => bankItems.value.filter(q => {
  if (bankFilter.value && q.type !== bankFilter.value) return false
  const st = attStatus(q)
  if (bankStatus.value === '待做') return st === '未做' || st === '跳过'
  if (bankStatus.value === '错') return st === '错'
  if (bankStatus.value === '对') return st === '对'
  return true
}))
function bankTypeCount(t) { return bankItems.value.filter(q => q.type === t).length }
const coursePointNames = computed(() => {
  const c = activeCourse.value
  if (!c) return []
  const out = []; const seen = new Set()
  for (const d of c.decks) {
    for (const p of d.points || []) {
      const k = KnowledgeExtractor.norm(p.text)
      if (k && !seen.has(k)) { seen.add(k); out.push(p.text) }
    }
  }
  return out
})

function pickImages() { imgInput.value && imgInput.value.click() }
function onImages(e) {
  const files = [...(e.target.files || [])]
  e.target.value = ''
  if (!files.length) return
  const course = ensureCourse()
  for (const f of files) {
    const reader = new FileReader()
    reader.onload = () => {
      const img = {
        id: dbUid(), deckId: null, addedAt: new Date().toISOString(),
        imageData: reader.result, md: '', type: '其他', solution: '', points: [],
        status: 'processing', progressMsg: '',
      }
      course.images = course.images || []
      course.images.unshift(img)
      saveCourse(course)
      processImage(img)
    }
    reader.readAsDataURL(f)
  }
  showToast(`已加入 ${files.length} 张题目图片，开始识别…`)
}
async function processImage(item) {
  item.status = 'processing'
  item.progressMsg = ''
  try {
    if (study.settings.ai.baseUrl && study.settings.ai.apiKey) {
      item.progressMsg = 'AI 识别中'
      const r = await visionExtract(item.imageData, study.settings.ai, coursePointNames.value)
      item.md = r.md; item.type = Q_TYPE_LIST.includes(r.type) ? r.type : '其他'
      item.solution = r.solution
      const names = coursePointNames.value
      item.points = r.points.filter(pt => names.some(n => n === pt || n.includes(pt) || pt.includes(n)))
      item.points.push(...r.points.filter(pt => !item.points.includes(pt)).slice(0, 2))
    } else {
      const text = await ocrImage(item.imageData,
        (s, p) => { item.progressMsg = s === 'recognizing text' ? `识别文字 ${Math.round((p || 0) * 100)}%` : s })
      const r = ocrToQuestion(text)
      item.md = r.md
      if (/A[．.、]/.test(text) || /下列/.test(text)) item.type = '选择'
      else if (/_{2,}|（\s*）/.test(text)) item.type = '填空'
      else if (text.includes('？')) item.type = '思考'
    }
    item.status = 'done'
    showToast('识别完成')
  } catch (err) {
    item.status = 'error'
    item.errMsg = err.message || String(err)
  }
  saveCourse(activeCourse.value)
}
function touchImageQ(q) {
  const c = activeCourse.value
  const img = c && (c.images || []).find(x => x.id === q.id)
  if (img) { img.solution = q.solution; saveCourse(c) }
}
function setType(q, t) {
  const c = activeCourse.value
  const img = c && (c.images || []).find(x => x.id === q.id)
  if (img) { img.type = t; saveCourse(c) }
}
function assignPoint(q, pt) {
  if (!pt || q.points.includes(pt)) return
  const c = activeCourse.value
  const img = c && (c.images || []).find(x => x.id === q.id)
  if (img) { img.points.push(pt); saveCourse(c) }
}
function unassignPoint(q, pt) {
  const c = activeCourse.value
  const img = c && (c.images || []).find(x => x.id === q.id)
  if (img) { img.points = img.points.filter(x => x !== pt); saveCourse(c) }
}
async function removeImageQ(q) {
  if (!confirm('删除这道图片题？')) return
  const c = activeCourse.value
  c.images = (c.images || []).filter(x => x.id !== q.id)
  saveCourse(c)
}
function courseAggregates() {
  const c = activeCourse.value
  if (!c) return { pts: [], questions: [] }
  const seen = new Set()
  const pts = []
  for (const d of c.decks) {
    for (const p of d.points || []) {
      const k = KnowledgeExtractor.norm(p.text)
      if (!seen.has(k)) { seen.add(k); pts.push({ text: p.text, slide: p.slideNo, importance: p.stars, tags: p.tags || [] }) }
    }
  }
  const questions = []
  for (const d of c.decks) {
    for (const q of d.questions || []) {
      questions.push({ text: q.text, slide: q.slideNo, type: q.type, knowledgePoints: q.points || [], deck: d.name })
    }
  }
  for (const img of c.images || []) {
    if (img.status !== 'done') continue
    questions.push({
      text: String(img.md || '').replace(/[#*`>\n]+/g, ' ').trim().slice(0, 80) || '（图片题）',
      slide: null, type: img.type, knowledgePoints: img.points || [], deck: '图片题',
      md: img.md, solution: img.solution,
    })
  }
  return { pts, questions }
}
function exportCourseBoard() {
  const c = activeCourse.value
  if (!c) return
  const { pts, questions } = courseAggregates()
  const json = KnowledgeExtractor.toBoardJSON(c.name, pts, questions)
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([JSON.stringify(json, null, 2)], { type: 'application/json' }))
  a.download = (c.name || 'course').replace(/[\\/:*?"<>|\s]+/g, '_') + '-board.json'
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 4000)
  showToast('已导出课程 Board 数据')
}

/* ---------- Board：推送 / 附件拉取 / 投递（复用登录态） ---------- */
const boardErr = ref('')
const boardLoading = ref(false)
const boardReady = ref(false)
const boardCourses = ref([])
const boardTarget = ref('')
const boardPushing = ref(false)
const boardPushKP = ref(true)
const boardPushQ = ref(true)
const pushAgg = computed(() => courseAggregates())
const pushPoints = computed(() => pushAgg.value.pts)
const pushQuestions = computed(() => pushAgg.value.questions)

async function boardEnsure() {
  if (!session.token) throw new Error('请先登录板子账号')
}
async function openBoardPush() {
  showBoardPush.value = true
  boardErr.value = ''
  try {
    await boardEnsure()
    const data = await api.fetchCloudData()
    boardCourses.value = (data.courses || []).slice().sort((a, b) => String(a.name).localeCompare(String(b.name), 'zh'))
    const hit = matchCourse(boardCourses.value, activeCourse.value && activeCourse.value.name)
    boardTarget.value = hit ? hit.id : ''
    boardReady.value = true
  } catch (e) {
    boardErr.value = '连接 Board 失败：' + e.message
  } finally {
    boardLoading.value = false
  }
}
async function confirmBoardPush() {
  const course = activeCourse.value
  if (!course || !boardTarget.value) return
  boardPushing.value = true
  try {
    const { pts, questions } = courseAggregates()
    const items = buildItems(boardTarget.value, course.name,
      boardPushKP.value ? pts : [], boardPushQ.value ? questions : [])
    if (!items.length) { showToast('没有可推送的内容', 'error'); return }
    await api.pushOps([{ op: 'upsert', coll: 'assignments', items }])
    showBoardPush.value = false
    showToast(`已推送到 Board：考点 ${boardPushKP.value ? pts.length : 0} 条 · 题目 ${boardPushQ.value ? questions.length : 0} 道`)
  } catch (e) {
    boardErr.value = '推送失败：' + e.message
  } finally {
    boardPushing.value = false
  }
}

/* 一键投稿：本课程全部考点/题目合成一份作业投到共享板（自动按 课程名+教师 对齐板子，走审核后全班可见） */
const submittingBoard = ref(false)
async function quickBoardSubmit() {
  const course = activeCourse.value
  if (!course || submittingBoard.value) return
  const { pts, questions } = courseAggregates()
  if (!pts.length && !questions.length) { showToast('还没有可投稿的内容，先导入课件分析生成考点/题目', 'error'); return }
  submittingBoard.value = true
  try {
    await boardEnsure()
    await api.submitBoardAssignment(boardKeyOf(course), {
      title: `📚 学习助手：${course.name} 考点与练习题`,
      requirement: buildBoardSubmitMarkdown(course.name, pts, questions),
    })
    showToast('已投稿到共享板，审核通过后全班可见')
  } catch (e) {
    showToast('投稿失败：' + e.message, 'error')
  } finally { submittingBoard.value = false }
}

const boardFileBoards = ref([])
const boardFileCourse = ref('')
const pullingId = ref('')
const submitDeckName = ref('')
const submitHasFile = ref(false)
const submitPickedFile = ref(null)

async function openBoardFiles() {
  showBoardFiles.value = true
  boardErr.value = ''
  boardFileBoards.value = []
  boardFileCourse.value = ''
  try {
    await boardEnsure()
    const synced = await api.fetchSync()
    const boards = (synced || []).map(b => ({ key: b.key, from: b.from || '', files: (b.files || []).slice() }))
    const data = await api.fetchCloudData()
    boardCourses.value = (data.courses || []).slice().sort((a, b) => String(a.name).localeCompare(String(b.name), 'zh'))
    for (const c of boardCourses.value) {
      const key = courseKeyOfBoardCourse(c)
      if (boards.some(b => b.key === key)) continue
      let owned = null
      try { owned = await api.fetchBoard(key) } catch (e) { /* 非负责人 → 忽略 */ }
      if (owned && Array.isArray(owned.files) && owned.files.length) {
        boards.push({ key, from: '我管理', files: owned.files.slice() })
      }
    }
    for (const b of boards) {
      const hit = boardCourses.value.find(c => courseKeyOfBoardCourse(c) === b.key)
      b.label = hit ? hit.name : b.key.split('|')[0]
    }
    boardFileBoards.value = boards.filter(b => b.files.length)
    boardReady.value = true
    if (!boardFileBoards.value.length) boardErr.value = '你的课程共享板里还没有附件'
  } catch (e) {
    boardErr.value = '连接 Board 失败：' + e.message
  } finally {
    boardLoading.value = false
  }
}
function courseKeyOfBoardCourse(c) {
  return normText(c.name) + '|' + normText(c.teacher)
}
const currentBoardFiles = computed(() => {
  const b = boardFileBoards.value.find(x => x.key === boardFileCourse.value)
  return b ? b.files : []
})
async function pullBoardFile(f) {
  const b = boardFileBoards.value.find(x => x.key === boardFileCourse.value)
  if (!b) return
  pullingId.value = f.id
  try {
    const blob = await api.fetchBoardFileBlob(b.key, f.id)
    const file = new File([blob], f.name,
      { type: 'application/vnd.openxmlformats-officedocument.presentationml.presentation' })
    showBoardFiles.value = false
    await parseQueue([file])
  } catch (e) {
    boardErr.value = '拉取失败：' + e.message
  } finally {
    pullingId.value = ''
  }
}
const submitDeck = ref(null)
function openBoardSubmit(deck) {
  if (!deck) return
  submitDeck.value = deck
  submitDeckName.value = deck.name + '.pptx'
  submitPickedFile.value = null
  showBoardSubmit.value = true
  boardErr.value = ''
  boardLoading.value = true
  ;(async () => {
    try {
      await boardEnsure()
      const data = await api.fetchCloudData()
      boardCourses.value = (data.courses || []).slice().sort((a, b) => String(a.name).localeCompare(String(b.name), 'zh'))
      const hit = matchCourse(boardCourses.value, deck.name)
      boardTarget.value = hit ? hit.id : ''
      submitHasFile.value = !!(await db.getFile(deck.id))
      boardReady.value = true
    } catch (e) {
      boardErr.value = '连接 Board 失败：' + e.message
    } finally {
      boardLoading.value = false
    }
  })()
}
function onSubmitFilePick(e) {
  const f = e.target.files && e.target.files[0]
  e.target.value = ''
  if (f) submitPickedFile.value = f
}
async function confirmBoardSubmit() {
  const deck = submitDeck.value
  if (!deck || !boardTarget.value) return
  boardPushing.value = true
  try {
    const rec = await db.getFile(deck.id)
    const blob = (rec && rec.blob) || submitPickedFile.value
    const name = (rec && rec.name) || (submitPickedFile.value && submitPickedFile.value.name) || (deck.name + '.pptx')
    if (!blob) throw new Error('本地没有 PPT 原件，也未重新选择文件')
    const boardCourse = boardCourses.value.find(c => c.id === boardTarget.value)
    if (!boardCourse) throw new Error('请选择目标课程')
    const key = courseKeyOfBoardCourse(boardCourse)
    const r = await api.boardUploadFile(key, name, blob)
    showBoardSubmit.value = false
    showToast(r.published ? '已发布到 Board 共享附件' : '已投稿，等待课程负责人审核')
  } catch (e) {
    boardErr.value = '投递失败：' + e.message
  } finally {
    boardPushing.value = false
  }
}

/* ---------- 导出 ---------- */
function download(name, blob) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 4000)
}
function exportKP() {
  if (!kpList.value.length) return
  const md = KnowledgeExtractor.toMarkdown(kpList.value, deckTitle.value)
  download(baseName() + '-考点清单.md', new Blob([md], { type: 'text/markdown;charset=utf-8' }))
  showToast('已导出考点清单')
}
function exportBoard() {
  if (!qList.value.length && !kpList.value.length) return
  const json = KnowledgeExtractor.toBoardJSON(deckTitle.value, kpList.value, qList.value)
  download(baseName() + '-board.json', new Blob([JSON.stringify(json, null, 2)], { type: 'application/json' }))
  showToast('已导出 Board 数据（题目 + 知识点关联）')
}
function baseName() {
  return (deckTitle.value || 'mindmap').replace(/[\\/:*?"<>|\s]+/g, '_').slice(0, 40) || 'mindmap'
}
function exportMarkdown() {
  const t = tree.value
  if (!t) return
  let out = `# ${t.name}\n`
  ;(function walk(n, depth) {
    for (const c of n.children || []) {
      if (depth === 1) out += `\n## ${c.name}\n`
      else out += `${'  '.repeat(depth - 2)}- ${c.name}\n`
      walk(c, depth + 1)
    }
  })(t, 1)
  download(baseName() + '.md', new Blob([out], { type: 'text/markdown;charset=utf-8' }))
  showToast('已导出 Markdown')
}
function exportJSON() {
  const t = tree.value
  if (!t) return
  const walk = n => ({ name: n.name, children: (n.children || []).map(walk) })
  download(baseName() + '.json', new Blob([JSON.stringify(walk(t), null, 2)], { type: 'application/json' }))
  showToast('已导出 JSON')
}
function exportFreeMind() {
  const t = tree.value
  if (!t) return
  const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
  const walk = n => `<node TEXT="${esc(n.name)}">${(n.children || []).map(walk).join('')}</node>`
  const xml = `<?xml version="1.0" encoding="UTF-8"?><map version="1.0.1">${walk(t)}</map>`
  download(baseName() + '.mm', new Blob([xml], { type: 'text/xml;charset=utf-8' }))
  showToast('已导出 FreeMind（可导入 XMind）')
}
async function exportPNG() {
  const okk = mm.value ? await mm.value.exportPNG() : false
  if (okk) showToast('已导出 PNG')
  else showToast('没有可导出的导图', 'error')
}
function exportSVG() {
  const okk = mm.value ? mm.value.exportSVG() : false
  if (okk) showToast('已导出 SVG')
  else showToast('没有可导出的导图', 'error')
}

/* ---------- 复习视图 ---------- */
const rvFilter = ref('all')
const rvIdx = ref(0)
const rvFlipped = ref(false)
const rvInput = ref('')
const rvGradedKey = ref('')
const rvVerdictOK = ref(false)
const masteryOfKey = key => study.mastery[key] || { s: 'pending', level: 0, due: 0, t: 0 }
const isDueCard = c => { const m = masteryOfKey(c.key); return m.s === 'again' || (m.due || 0) <= nowTick.value }
const nowTick = ref(0)
setInterval(() => { nowTick.value = Date.now() }, 60000)
const rvCounts = computed(() => {
  const n = { 3: 0, 2: 0, 1: 0, q: 0 }
  for (const c of reviewCards.value) {
    if (c.kind === 'question') n.q++
    else n[c.stars] = (n[c.stars] || 0) + 1
  }
  return n
})
const againCount = computed(() => reviewCards.value.filter(c => masteryOfKey(c.key).s === 'again').length)
const dueCount = computed(() => { nowTick.value; return reviewCards.value.filter(isDueCard).length })
const todayCount = computed(() => {
  const d0 = new Date(); d0.setHours(0, 0, 0, 0)
  return Object.values(study.mastery).filter(m => (Number(m.t) || 0) >= d0.getTime()).length
})
const rvCards = computed(() => reviewCards.value.filter(c => {
  const f = rvFilter.value
  if (f === 'all') return true
  if (f === 'due') return isDueCard(c)
  if (f === 'q') return c.kind === 'question'
  return Number(f) === c.stars
}))
const rvQueue = computed(() => {
  nowTick.value
  const base = rvCards.value.slice()
  const due = base.filter(isDueCard).sort((a, b) => (masteryOfKey(a.key).due || 0) - (masteryOfKey(b.key).due || 0))
  const rest = base.filter(c => !isDueCard(c))
  return [...due, ...rest]
})
const rvCurrent = computed(() => {
  const q = rvQueue.value
  if (rvIdx.value >= q.length) rvIdx.value = 0
  return q[rvIdx.value] || null
})
const rvGradable = computed(() => {
  const c = rvCurrent.value
  return !!c && !!c.answer && (c.qtype === '选择' || c.qtype === '填空')
})
const rvGraded = computed(() => !!rvCurrent.value && rvGradedKey.value === rvCurrent.value.key)
function normalizeAns(s) {
  return String(s || '').trim().toLowerCase().replace(/[\s]+/g, '')
}
function rvSubmit() {
  const c = rvCurrent.value
  if (!c || rvGraded.value || !rvInput.value.trim()) return
  const ok = normalizeAns(rvInput.value) === normalizeAns(c.answer)
  rvGradedKey.value = c.key
  rvVerdictOK.value = ok
  rvMark(ok ? 'known' : 'again')
  rvFlipped.value = true
}
function rvFilterSet(f) { rvFilter.value = f; rvIdx.value = 0; rvFlipped.value = false; rvGradedKey.value = ''; rvInput.value = '' }
function rvNext() { const n = rvQueue.value.length; if (!n) return; rvIdx.value = (rvIdx.value + 1) % n; rvFlipped.value = false; rvGradedKey.value = ''; rvInput.value = '' }
function rvPrev() { const n = rvQueue.value.length; if (!n) return; rvIdx.value = (rvIdx.value - 1 + n) % n; rvFlipped.value = false; rvGradedKey.value = ''; rvInput.value = '' }
function rvMark(state) {
  const c = rvCurrent.value
  if (!c) return
  markCard(c.key, state)
  rvNext()
}
/* ---------- 弱点画像 ---------- */
const statItems = computed(() => bankItems.value.map(q => {
  const k = qKeyOf(q)
  const rec = study.attempts[k]
  return { ...q, aKey: k, status: rec ? rec.status : '未做', wrongTags: rec ? rec.wrongTags : [] }
}))
const attemptSummary = computed(() => {
  const n = { '对': 0, '错': 0, '跳过': 0, '未做': 0 }
  for (const s of statItems.value) n[s.status] = (n[s.status] || 0) + 1
  return n
})
const wrongTagStats = computed(() => {
  const cnt = {}
  for (const s of statItems.value) {
    if (s.status !== '错') continue
    for (const t of (s.wrongTags || [])) cnt[t] = (cnt[t] || 0) + 1
  }
  const max = Math.max(0, ...Object.values(cnt))
  return Object.entries(cnt).map(([tag, count]) => ({
    tag, count, pct: max ? Math.round(count / max * 100) : 0,
  })).sort((a, b) => b.count - a.count)
})
const kpMastery = computed(() => {
  const acc = {}
  for (const s of statItems.value) {
    for (const p of (s.points || [])) {
      const k = KnowledgeExtractor.norm(p)
      if (!acc[k]) acc[k] = { name: p, total: 0, wrong: 0 }
      acc[k].total++
      if (s.status === '错') acc[k].wrong++
    }
  }
  return Object.values(acc).map(k => {
    const mastery = k.total ? Math.round((k.total - k.wrong) / k.total * 100) : 0
    return { ...k, mastery, level: mastery >= 80 ? 'ok' : mastery >= 50 ? 'mid' : 'bad' }
  }).sort((a, b) => b.wrong - a.wrong || b.total - a.total)
})
const wrongItems = computed(() => statItems.value.filter(s => s.status === '错'))
function qKeyOf(q) {
  return q.source === 'image'
    ? 'i:' + q.id
    : 'd:' + q.deckId + ':' + (q.slideNo || 0) + ':' + KnowledgeExtractor.norm(q.text).slice(0, 60)
}
function attStatus(q) {
  const rec = study.attempts[qKeyOf(q)]
  return rec ? rec.status : '未做'
}
function recordAttempt(q, status, wrongTag) {
  const qKey = qKeyOf(q)
  const prev = study.attempts[qKey]
  const wrongTags = wrongTag
    ? [wrongTag]
    : (prev && prev.status === '错' ? prev.wrongTags : [])
  studyStoreRecordAttempt(qKey, status, wrongTags, q)
  wrongSel.value = ''
}
function studyStoreRecordAttempt(qKey, status, wrongTags, q) {
  // 走 study.attempts + 云同步（记录写入与上云一条龙）
  const prev = study.attempts[qKey]
  const rec = {
    qKey, status, wrongTags,
    type: q.type || '', text: String(q.text || q.md || '').slice(0, 60),
    points: q.points || [], deckName: q.deckName || '', slideNo: q.slideNo ?? null,
    updatedAt: Date.now(),
  }
  study.attempts[qKey] = rec
  import('../../study/engine/db.js').then(m => m.attWrite(JSON.parse(JSON.stringify(rec)))).catch(() => {})
  scheduleCloudPush()
}
function toggleWrongTag(q) {
  const k = qKeyOf(q)
  wrongSel.value = wrongSel.value === k ? '' : k
}

/* ---------- 教学群卡片数据（学习课程对应板子课程的共享群） ---------- */
const groupChip = computed(() => {
  const c = activeCourse.value
  if (!c) return null
  const key = norm(c.name) + '|' + norm(c.teacher)
  const g = store.synced[key]?.group
  return g && (g.num || g.link || g.note) ? g : null
})

/* ---------- 生命周期 ---------- */
const currentSharedBoard = computed(() => {
  const c = activeCourse.value
  if (!c) return null
  return study.sharedBoards.find(b => b.key === c.boardKey || b.courseName === c.name) || null
})
const unanalyzedSharedFiles = computed(() => {
  const b = currentSharedBoard.value
  if (!b) return []
  return (b.files || []).filter(f => isAnalyzableFile(f.name) && !(f.study && f.study.status === 'ready'))
})
const analyzingFileId = ref('')
const aiConfigured = computed(() =>
  !!(study.settings.ai && study.settings.ai.baseUrl && study.settings.ai.apiKey && study.settings.ai.model))
async function analyzeSharedFile(file) {
  const b = currentSharedBoard.value
  if (!b || !file || analyzingFileId.value) return
  analyzingFileId.value = file.id
  try {
    const res = await analyzeAndPublishBoardFile(b.key, file.id, file.name, {
      onProgress: msg => { loadingText.value = msg },
    })
    await loadSharedStudy()
    showToast(res && res.engine === 'ai'
      ? `「${file.name}」AI（${res.aiModel}）整理完成，已共享给全班`
      : `「${file.name}」已用本地规则整理（未配置 AI——⚙ AI 设置填写后重新整理可获 AI 导图）`)
  } catch (e) {
    showToast('分析失败：' + e.message, 'error')
  } finally {
    loadingText.value = ''
    analyzingFileId.value = ''
  }
}

let keyHandler = null
onMounted(async () => {
  setStudyAuthToken(session.token)
  setCloudToken(session.token)
  await loadStudyCourses()
  await loadSharedStudy()
  await loadAttempts()
  if (presetCourseName.value) {
    const name = presetCourseName.value
    presetCourseName.value = ''
    const c = ensureStudyCourseByName(name)
    if (c) openBank(c.id)
  }
  keyHandler = e => {
    if (viewMode.value === 'review') {
      if (e.key === 'ArrowRight') rvNext()
      else if (e.key === 'ArrowLeft') rvPrev()
      else if (e.key === ' ') { e.preventDefault(); rvFlipped.value = !rvFlipped.value }
      else if (e.key === '1') rvMark('known')
      else if (e.key === '2') rvMark('again')
      return
    }
    if (e.key === 'Escape') { exportMenu.value = false; showAI.value = false; previewImage.value = null }
  }
  document.addEventListener('keydown', keyHandler)
})
onBeforeUnmount(() => {
  if (keyHandler) document.removeEventListener('keydown', keyHandler)
})
</script>

<template>
  <div>
    <div class="page-title">
      <h2>🎓 学习助手</h2>
      <span class="muted">作业课件 → 思维导图 · 考点 · 题目 · 复习 · 弱点画像</span>
    </div>

    <!-- 侧栏课程列表 -->
    <section class="card">
      <div class="card-head">
        <h3>📚 我的课程 <span class="muted">（{{ study.courses.length }}）</span></h3>
        <div class="ops">
          <button class="btn sm" @click="addingCourse = !addingCourse">{{ addingCourse ? '取消' : '＋ 新建课程' }}</button>
        </div>
      </div>
      <div v-if="addingCourse" class="add-course-row">
        <input v-model="newCourseName" placeholder="课程名称，回车确认"
               @keydown.enter="confirmAddCourse" @keydown.esc="addingCourse = false">
      </div>
      <div v-if="!study.courses.length" class="empty"><span class="big">📚</span>还没有学习课程<br>导入课件（.pptx / .pdf）自动生成思维导图、考点与题目，或手动创建</div>
      <div v-for="c in study.courses" :key="c.id" class="study-course-row">
        <div class="sc-main" :class="{ active: c.id === activeCourseId }" @click="openBankById(c.id)">
          <span class="sc-name">{{ c.name }}</span>
          <span class="sc-meta muted">{{ (c.decks || []).length }} 课件 · {{ bankCount(c) }} 题</span>
        </div>
        <span class="asg-ops">
          <button class="icon-btn" title="重命名" @click="startRename(c)">✎</button>
          <button class="icon-btn" title="删除课程" @click="removeCourse(c)">🗑</button>
        </span>
        <input class="rename-input" v-if="renamingId === c.id" v-model="renameValue"
               @keydown.enter="confirmRename(c)" @blur="confirmRename(c)" :ref="el => setRenameEl(el)">
      </div>
      <div v-if="unanalyzedSharedFiles.length" class="shared-pending-box">
        <div class="shared-pending-head">
          <span>📎 已审核通过的共享课件（待整理：{{ unanalyzedSharedFiles.length }}）</span>
          <span class="muted">全班共享一份 AI 导图与考点，避免重复耗 token</span>
        </div>
        <div v-if="currentSharedBoard && currentSharedBoard.canAnalyze && !aiConfigured" class="shared-pending-row">
          <span class="muted">⚠ 未配置 AI——点「整理」会用本地规则算法（导图机械、无语义合并）。填好接口与 Key 后重新整理即为 AI 版。</span>
          <button class="btn sm" @click="openAI">⚙ AI 设置</button>
        </div>
        <div v-for="f in unanalyzedSharedFiles" :key="f.id" class="shared-pending-row">
          <span class="sc-name">{{ f.name }}</span>
          <button v-if="currentSharedBoard && currentSharedBoard.canAnalyze"
                  class="btn sm primary" :disabled="!!analyzingFileId"
                  @click="analyzeSharedFile(f)">
            {{ analyzingFileId === f.id ? '整理中…' : '✨ AI 整理并共享' }}
          </button>
          <span v-else class="muted">待课程负责人整理</span>
        </div>
      </div>
    </section>

    <!-- 导图视图 -->
    <template v-if="viewMode === 'map'">
      <section class="card">
        <div class="card-head">
          <h3>🧠 {{ deckTitle || (activeCourse ? activeCourse.name : '思维导图') }}
            <span v-if="activeDeck && activeDeck.shared" class="muted" style="font-weight:400;font-size:12px">
              · {{ activeDeck.engine === 'ai' ? `AI 整理（${activeDeck.aiModel}）` : '本地规则整理' }}
            </span>
          </h3>
          <div class="ops">
            <button class="btn sm" @click="pickFile">📂 打开 PPT / PDF</button>
            <input ref="fileInput" type="file" accept=".pptx,.pdf" multiple hidden @change="onFile">
            <button class="btn sm" title="导入文件夹中全部 .pptx / .pdf" @click="pickFolder">📁 文件夹</button>
            <button class="btn sm" :disabled="!slides.length" @click="showKP = !showKP">
              📌 考点<span v-if="kpList.length" class="tab-badge">{{ kpList.length }}</span>
            </button>
            <button class="btn sm ai" :disabled="!slides.length || aiLoading" @click="aiSummarize" :title="aiButtonTitle">
              {{ aiLoading ? '✨ AI 总结中…' : '✨ AI 总结' }}
            </button>
            <button class="btn sm" @click="exportMenu = !exportMenu">导出 ▾</button>
            <div v-if="exportMenu" class="export-menu" @click="exportMenu = false">
              <button @click="exportPNG">🖼 PNG 图片</button>
              <button @click="exportSVG">✏️ SVG 矢量图</button>
              <button @click="exportMarkdown">📝 Markdown</button>
              <button @click="exportJSON">🧩 JSON</button>
              <button @click="exportFreeMind">🌳 FreeMind (.mm)</button>
            </div>
          </div>
        </div>
        <div class="map-toggles" v-show="slides.length">
          <label class="switch"><input type="checkbox" v-model="study.settings.condense"><span>精简文字</span></label>
          <label class="switch"><input type="checkbox" v-model="study.settings.includeNotes"><span>包含备注</span></label>
          <button class="btn sm" @click="mm && mm.expandAll()">展开全部</button>
          <button class="btn sm" @click="mm && mm.collapseBranches()">收起分支</button>
        </div>
        <MindMap
          ref="mm"
          :tree="tree"
          :is-kp="name => nameMatchesKp(name)"
          base-name="导图"
          @rename="onRenameNode"
          @drop="onDrop"
          @drag-active="v => dragActive = v" />
        <div v-if="!slides.length" class="mm-empty-hint">
          💡 导入课件（.pptx / .pdf）后，这里会自动生成思维导图、考点与题目。<br>
          拖入文件到页面任意位置，或点上方「📂 打开 PPT / PDF」。
        </div>
        <div class="statusbar">
          <span>{{ slides.length ? `共 ${slides.length} 页 · 打开 ${activeDeckId ? '1' : '0'} 个作业` : (activeCourse ? '当前课程：' + activeCourse.name : '') }}</span>
          <span class="muted" style="font-size:12px;">拖拽平移 · 滚轮缩放 · 双击节点改文字</span>
        </div>
      </section>

      <!-- 考点 / 题目抽屉 -->
      <section class="card" v-if="showKP">
        <div class="card-head">
          <h3>📌 知识点 / 考点</h3>
          <div class="ops">
            <button class="btn sm" @click="showKP = false">✕ 收起</button>
          </div>
        </div>
        <div class="kp-tabs-row">
          <button class="chip" :class="{ on: kpTab === 'points' }" @click="kpTab = 'points'">📌 考点 {{ kpList.length }}</button>
          <button class="chip" :class="{ on: kpTab === 'questions' }" @click="kpTab = 'questions'">📝 题目 {{ qList.length }}</button>
        </div>
        <div class="kp-tools-row">
          <button class="btn sm" @click="extractLocal" title="用本地规则重新提取">🔄 重新提取</button>
          <button class="btn sm ai" :disabled="kpAILoading" @click="extractAI"
                  :title="study.settings.ai.baseUrl ? '用 AI 重新提取考点与题目' : '先在设置中配置 AI 接口（可选）'">
            {{ kpAILoading ? '✨ 提取中…' : '✨ AI 提取' }}
          </button>
          <button v-if="kpTab === 'points'" class="btn sm" :disabled="!kpList.length" @click="exportKP">⬇ 考点清单</button>
          <button v-else class="btn sm" :disabled="!qList.length" @click="exportBoard">⬇ Board JSON</button>
          <button class="btn sm primary" :disabled="submittingBoard" title="把本课程全部考点与题目合成一份作业投稿到共享板，审核通过后全班可见" @click="quickBoardSubmit">{{ submittingBoard ? '投稿中…' : '📤 一键投稿' }}</button>
        </div>
        <div class="muted" style="font-size:12px;margin-bottom:8px;">
          <template v-if="kpTab === 'points'">{{ deck?.kpSource === 'ai' ? '来源：AI 提取' : '来源：本地规则（重点动词 / 考点词 / 定义 / 对比表 / 小结 / 作业）' }}</template>
          <template v-else>题目自动识别后归类到知识点：同页优先，跨页按文本相似度匹配</template>
        </div>
        <div v-if="kpTab === 'points' && kpList.length" class="chips-row" style="margin-bottom:8px;">
          <span class="chip" :class="{ on: kpFilter === 0 }" @click="kpFilter = 0">全部 {{ kpList.length }}</span>
          <span class="chip" :class="{ on: kpFilter === 3 }" @click="kpFilter = 3">★★★ {{ kpStats[3] }}</span>
          <span class="chip" :class="{ on: kpFilter === 2 }" @click="kpFilter = 2">★★ {{ kpStats[2] }}</span>
          <span class="chip" :class="{ on: kpFilter === 1 }" @click="kpFilter = 1">★ {{ kpStats[1] }}</span>
        </div>
        <div class="kp-list">
          <template v-if="kpTab === 'points'">
            <div v-if="!slides.length" class="muted" style="font-size:12px;">先打开一个课件，再来提取考点</div>
            <div v-else-if="kpAILoading" class="muted" style="font-size:12px;">正在提取…</div>
            <div v-else-if="!kpList.length" class="muted" style="font-size:12px;">没有提取到明显考点，可尝试「✨ AI 提取」</div>
            <div v-for="p in kpFiltered" :key="p.text + p.slideNo" class="kp-item"
                 title="定位到导图对应分支" @click="mm && mm.focusSlide(p.slideNo)">
              <div class="kp-line">
                <span class="kp-stars" :class="'s' + p.stars">{{ '★'.repeat(p.stars) }}<i>{{ '☆'.repeat(3 - p.stars) }}</i></span>
                <span class="kp-page">P{{ p.slideNo }}</span>
              </div>
              <div class="kp-text">{{ p.text }}</div>
              <div class="kp-tags" v-if="p.tags.length">
                <span v-for="t in p.tags" :key="t" class="tag">{{ t }}</span>
              </div>
            </div>
          </template>
          <template v-else>
            <div v-if="!slides.length" class="muted" style="font-size:12px;">先打开一个课件</div>
            <div v-else-if="kpAILoading" class="muted" style="font-size:12px;">正在识别题目…</div>
            <div v-else-if="!qList.length" class="muted" style="font-size:12px;">没有识别到题目，可尝试「✨ AI 提取」</div>
            <div v-for="(q, i) in qList" :key="q.text + q.slideNo + i" class="kp-item"
                 title="定位到导图对应分支" @click="mm && mm.focusSlide(q.slideNo)">
              <div class="kp-line">
                <span class="badge">{{ q.type }}</span>
                <span class="kp-page">P{{ q.slideNo }}</span>
              </div>
              <div class="kp-text">{{ q.text }}</div>
              <div class="kp-tags" v-if="q.points.length">
                <span v-for="pt in q.points" :key="pt" class="tag">📌 {{ pt.slice(0, 14) }}{{ pt.length > 14 ? '…' : '' }}</span>
              </div>
              <div class="kp-tags" v-else><span class="tag">未匹配到知识点</span></div>
            </div>
          </template>
        </div>
      </section>
    </template>

    <!-- 题目本视图 -->
    <template v-else-if="viewMode === 'bank'">
      <section class="card">
        <div class="card-head">
          <h3>📝 {{ activeCourse ? activeCourse.name : '题目本' }} <span class="muted">共 {{ bankItems.length }} 题</span></h3>
          <div class="ops">
            <button class="btn sm" @click="goMap()">← 导图视图</button>
            <button class="btn sm primary" @click="pickImages">📷 导入题目图片</button>
            <input ref="imgInput" type="file" accept="image/*" multiple hidden @change="onImages">
            <button class="btn sm" :disabled="!activeCourse || !bankItems.length" @click="openBoardPush">🚀 推送到 Board</button>
            <button class="btn sm primary" :disabled="!activeCourse || submittingBoard" @click="quickBoardSubmit">📤 一键投稿到共享板</button>
            <button class="btn sm" :disabled="!bankItems.length" @click="exportCourseBoard">⬇ Board JSON</button>
          </div>
        </div>
        <div v-if="bankItems.length" class="chips-row">
          <span class="chip" :class="{ on: bankFilter === '' }" @click="bankFilter = ''">全部</span>
          <span v-for="t in bankTypes" :key="t" class="chip" :class="{ on: bankFilter === t }" @click="bankFilter = t">{{ t }} {{ bankTypeCount(t) }}</span>
        </div>
        <div v-if="bankItems.length" class="chips-row">
          <label class="switch"><input type="checkbox" v-model="study.settings.practiceMode"><span>🎯 练习模式（隐藏解答）</span></label>
          <span class="chip" :class="{ on: bankStatus === '' }" @click="bankStatus = ''">状态</span>
          <span class="chip" :class="{ on: bankStatus === '待做' }" @click="bankStatus = '待做'">待做 {{ statItems.filter(s => s.status === '未做' || s.status === '跳过').length }}</span>
          <span class="chip" :class="{ on: bankStatus === '错' }" @click="bankStatus = '错'">错题 {{ statItems.filter(s => s.status === '错').length }}</span>
          <span class="chip" :class="{ on: bankStatus === '对' }" @click="bankStatus = '对'">已对 {{ statItems.filter(s => s.status === '对').length }}</span>
        </div>
        <div v-if="!study.settings.ai.apiKey && activeCourse" class="muted" style="font-size:12px;margin:8px 0;">
          💡 未配置 AI：图片题将用浏览器本地 OCR 识别文字（首次需联网下载引擎，中文识别较慢），
          题面与解题方式可手动补充完善。配置 AI 后可自动生成 MD 题面、解题方式和知识点归类。
        </div>
        <div v-if="!activeCourse" class="empty">先创建课程</div>
        <div v-else-if="!bankItems.length" class="empty">
          还没有题目<br>点上方「📷 导入题目图片」，或打开作业课件自动收集题目
        </div>
        <div v-for="q in bankFiltered" :key="q.key" class="bank-card">
          <div class="bank-card-head">
            <span class="badge">{{ q.type }}</span>
            <span class="muted" style="font-size:12px;">{{ q.source === 'image' ? '📷 图片题' : q.deckName }}</span>
            <span style="flex:1;"></span>
            <select v-if="q.source === 'image'" class="type-select" :value="q.type"
                    @change="setType(q, $event.target.value)" title="修改题型">
              <option v-for="t in Q_TYPE_LIST" :key="t" :value="t">{{ t }}</option>
            </select>
            <button class="icon-btn" v-if="q.source === 'image'" @click="removeImageQ(q)" title="删除">🗑</button>
          </div>
          <div class="bank-card-body">
            <img v-if="q.imageData" class="bc-thumb" loading="lazy" :src="q.imageData" @click="previewImage = q.imageData" title="点击查看大图">
            <div class="bc-main">
              <div v-if="q.status === 'processing'" class="muted" style="font-size:12px;">识别中…（{{ q.progressMsg || '首次使用需下载中文 OCR 引擎（约 15MB），请耐心等待' }}）</div>
              <div v-else-if="q.status === 'error'" class="muted" style="font-size:12px;color:var(--danger);">
                {{ q.errMsg }}　<a style="cursor:pointer;text-decoration:underline;" @click="processImage(q)">重试</a>
              </div>
              <template v-else>
                <div class="rich" v-if="q.md" v-html="renderMd(q.md)"></div>
                <div class="rich" v-else-if="q.text">{{ q.text }}</div>
                <div v-else class="muted" style="font-size:12px;">（无题面）</div>
                <template v-if="!study.settings.practiceMode || revealMap[q.key]">
                  <details class="sol" :open="!!q.solution">
                    <summary>💡 解题方式</summary>
                    <div class="rich" v-if="q.solution" v-html="renderMd(q.solution)"></div>
                    <p v-else class="muted" style="font-size:12px;">暂无，可手动补充 ↓</p>
                    <textarea v-if="q.source === 'image'" class="sol-edit" v-model="q.solution"
                              @change="touchImageQ(q)" placeholder="补充 / 修改解题方式（支持 Markdown）"></textarea>
                  </details>
                  <div class="kp-tags">
                    <span v-for="pt in q.points" :key="pt" class="tag link"
                          :title="q.source === 'image' ? '点击移除' : pt"
                          @click="q.source === 'image' && unassignPoint(q, pt)">📌 {{ pt.slice(0, 16) }}{{ pt.length > 16 ? '…' : '' }}</span>
                    <select v-if="q.source === 'image'" class="assign-select" @change="assignPoint(q, $event.target.value); $event.target.value = ''">
                      <option value="">＋ 分配到知识点…</option>
                      <option v-for="p in coursePointNames" :key="p" :value="p"
                              :disabled="q.points.includes(p)">{{ p.slice(0, 20) }}</option>
                    </select>
                  </div>
                </template>
                <div v-else class="muted" style="margin-top:6px;">
                  <button class="btn sm primary" @click="revealMap[q.key] = true">👁 看解答与知识点</button>
                </div>
                <div class="practice-bar">
                  <span class="att-status" :class="'a-' + attStatus(q)">{{ attStatus(q) }}</span>
                  <button class="btn sm ok" @click="recordAttempt(q, '对')">✓ 对</button>
                  <button class="btn sm wrong" @click="toggleWrongTag(q)">✗ 错</button>
                  <button class="btn sm skip" @click="recordAttempt(q, '跳过')">⤼ 跳过</button>
                  <span v-if="wrongSel === qKeyOf(q)" class="wrong-tags">
                    <span v-for="t in WRONG_TAGS" :key="t" class="tag wtag" @click="recordAttempt(q, '错', t)">{{ t }}</span>
                    <span class="tag wtag" @click="recordAttempt(q, '错')">不标原因</span>
                  </span>
                </div>
              </template>
            </div>
          </div>
        </div>
      </section>
    </template>

    <!-- 复习视图 -->
    <template v-else-if="viewMode === 'review'">
      <section class="card">
        <div class="card-head">
          <h3>📖 复习模式 <span class="muted">{{ activeCourse ? activeCourse.name : '' }}</span></h3>
          <div class="ops">
            <button class="btn sm" @click="goMap()">← 导图视图</button>
          </div>
        </div>
        <div class="chips-row">
          <span class="chip" :class="{ on: rvFilter === 'all' }" @click="rvFilterSet('all')">全部 {{ reviewCards.length }}</span>
          <span class="chip" :class="{ on: rvFilter === 3 }" @click="rvFilterSet(3)">★★★ {{ rvCounts[3] }}</span>
          <span class="chip" :class="{ on: rvFilter === 2 }" @click="rvFilterSet(2)">★★ {{ rvCounts[2] }}</span>
          <span class="chip" :class="{ on: rvFilter === 1 }" @click="rvFilterSet(1)">★ {{ rvCounts[1] }}</span>
          <span class="chip" :class="{ on: rvFilter === 'q' }" @click="rvFilterSet('q')">✏️ 题目 {{ rvCounts.q }}</span>
          <span class="chip" :class="{ on: rvFilter === 'due' }" @click="rvFilterSet('due')">⏰ 到期 {{ dueCount }}</span>
          <span class="chip" title="今天已复习的卡片数">📅 今日 {{ todayCount }}</span>
        </div>
        <div v-if="rvCards.length && rvCurrent" class="review-stage">
          <div class="rv-progress">{{ rvIdx + 1 }} / {{ rvCards.length }}</div>
          <div class="rv-card" :class="{ flipped: rvFlipped }" @click="rvFlipped = !rvFlipped">
            <div class="rv-badge">
              <span v-if="rvCurrent.type === 'point'" class="kp-stars" :class="'s' + rvCurrent.stars">{{ '★'.repeat(rvCurrent.stars) }}</span>
              <span v-else class="badge">{{ rvCurrent.qtype || '题目' }}</span>
              <span class="muted" style="font-size:12px;">📁 {{ rvCurrent.deckName }}<template v-if="rvCurrent.slideNo"> · P{{ rvCurrent.slideNo }}</template></span>
            </div>
            <img v-if="rvCurrent.imageData && !rvFlipped" class="rv-thumb" loading="lazy" :src="rvCurrent.imageData" @click.stop="previewImage = rvCurrent.imageData" title="点击查看大图">
            <div class="rv-q" v-if="rvCurrent.type === 'point'">{{ rvCurrent.text }}</div>
            <div class="rv-q" v-else>{{ rvCurrent.md || rvCurrent.text }}</div>
            <div v-if="rvGradable" class="rv-input" @click.stop>
              <input v-model="rvInput" :disabled="rvGraded"
                     :placeholder="rvCurrent.qtype === '选择' ? '输入选项，如 A' : '输入你的答案'"
                     @keydown.enter.stop="rvSubmit" @keydown.esc.stop>
              <button v-if="!rvGraded" class="btn sm primary" @click.stop="rvSubmit">提交</button>
              <span v-if="rvGraded" class="rv-verdict" :class="rvVerdictOK ? 'ok' : 'bad'">{{ rvVerdictOK ? '✓ 正确' : '✗ 不对' }}</span>
            </div>
            <div class="rv-tip">点击卡片{{ rvFlipped ? '收起' : '查看答案' }}　·　空格翻面　·　← → 切换　·　1 记住了 / 2 没记住</div>
            <div class="rv-back" v-if="rvFlipped">
              <template v-if="rvCurrent.type === 'point'">
                <div class="rv-back-title">📌 本页要点（P{{ rvCurrent.slideNo }}）</div>
                <ul><li v-for="(line, i) in rvCurrent.context" :key="i">{{ line }}</li></ul>
                <div class="rv-meta" v-if="rvCurrent.tags.length">标签：{{ rvCurrent.tags.join(' / ') }}</div>
              </template>
              <template v-else>
                <template v-if="rvCurrent.answer">
                  <div class="rv-back-title">✅ 标准答案</div>
                  <div class="rv-answer">{{ rvCurrent.answer }}</div>
                </template>
                <template v-if="rvCurrent.pitfalls && rvCurrent.pitfalls.length">
                  <div class="rv-back-title">⚠️ 易错点</div>
                  <ul class="rv-pitfalls"><li v-for="(p, i) in rvCurrent.pitfalls" :key="i">{{ p }}</li></ul>
                </template>
                <div class="rv-back-title">💡 解题方式</div>
                <div class="rich" v-if="rvCurrent.solution" v-html="renderMd(rvCurrent.solution)"></div>
                <div v-else class="muted" style="font-size:12px;">暂无解答。关联知识点：{{ (rvCurrent.points || []).join('、') || '未分类' }}</div>
              </template>
            </div>
          </div>
          <div class="rv-btns">
            <button class="btn" @click="rvPrev">← 上一张</button>
            <button class="btn danger-ghost" @click="rvMark('again')">😵 没记住</button>
            <button class="btn" @click="rvNext">跳过 →</button>
            <button class="btn ok-btn" @click="rvMark('known')">✓ 记住了</button>
          </div>
        </div>
        <div v-else class="empty">
          {{ activeCourse ? '没有可复习的内容 —— 先导入课件，考点和题目会自动出现在这里' : '先创建并选择一门课程' }}
        </div>
      </section>
    </template>

    <!-- 弱点画像视图 -->
    <template v-else-if="viewMode === 'stats'">
      <section class="card">
        <div class="card-head">
          <h3>📊 弱点画像 <span class="muted">{{ activeCourse ? activeCourse.name : '' }}</span></h3>
          <div class="ops">
            <button class="btn sm" @click="goMap()">← 返回</button>
          </div>
        </div>
        <div v-if="!statItems.length" class="empty">当前课程还没有题目 —— 导入课件后这里会自动生成</div>
        <template v-else>
          <div class="stats-row">
            <div class="stat-card">总题数<b>{{ statItems.length }}</b></div>
            <div class="stat-card ok">✓ 对<b>{{ attemptSummary['对'] || 0 }}</b></div>
            <div class="stat-card bad">✗ 错<b>{{ attemptSummary['错'] || 0 }}</b></div>
            <div class="stat-card">⤼ 跳过<b>{{ attemptSummary['跳过'] || 0 }}</b></div>
            <div class="stat-card">未做<b>{{ attemptSummary['未做'] || 0 }}</b></div>
          </div>
          <div class="stats-block">
            <div class="stats-title">🩹 错因分布（概念全对、约定和末端全错 —— 这种聚类只有数据能看出来）</div>
            <div v-for="w in wrongTagStats" :key="w.tag" class="wtag-row">
              <span class="wtag-name">{{ w.tag }}</span>
              <div class="wtag-bar"><div class="wtag-fill" :style="{ width: w.pct + '%' }"></div></div>
              <span class="wtag-n">{{ w.count }}</span>
            </div>
            <div v-if="!wrongTagStats.length" class="muted" style="font-size:12px;">还没有错题记录</div>
          </div>
          <div class="stats-block">
            <div class="stats-title">🎯 知识点掌握度（按错题数排序，考前一眼看到该补哪）</div>
            <div v-for="k in kpMastery" :key="k.name" class="wtag-row">
              <span class="wtag-name" :title="k.name">{{ k.name.slice(0, 22) }}</span>
              <div class="wtag-bar"><div class="wtag-fill" :class="k.level" :style="{ width: k.mastery + '%' }"></div></div>
              <span class="wtag-n">{{ k.wrong }}错 / {{ k.total }}题</span>
            </div>
            <div v-if="!kpMastery.length" class="muted" style="font-size:12px;">题目还没有关联知识点（AI 提取后会自动归类）</div>
          </div>
          <div class="stats-block">
            <div class="stats-title">❌ 错题列表（{{ wrongItems.length }}）</div>
            <div v-for="(w, i) in wrongItems" :key="w.key + i" class="bank-card slim">
              <div class="bank-card-head">
                <span class="badge">{{ w.type }}</span>
                <span class="muted" style="font-size:12px;">{{ w.deckName }}<template v-if="w.slideNo"> · P{{ w.slideNo }}</template></span>
                <span v-for="t in w.wrongTags" :key="t" class="tag wtag">{{ t }}</span>
              </div>
              <div class="rich slim-text">{{ w.md || w.text }}</div>
            </div>
            <div v-if="!wrongItems.length" class="muted" style="font-size:12px;">没有错题，保持 👍</div>
          </div>
        </template>
      </section>
    </template>

    <!-- ===== 云同步弹窗 ===== -->
    <div class="overlay" v-if="showCloud" @click.self="showCloud = false">
      <div class="dlg-body">
        <h2>☁️ 云同步</h2>
        <p class="muted" style="font-size:12px;">
          与板子<b>共用账号</b>（已随登录态打通），课程 / 思维导图 / 题目 / 知识点 / 复习进度
          按账号保存在服务器上，换设备登录即取回。
        </p>
        <div v-if="cloudErr" style="color:var(--danger);font-size:12px;">⚠️ {{ cloudErr }}</div>
        <template v-if="session.xh">
          <p style="font-size:13px;">👤 已登录：{{ session.xh }}</p>
          <label class="switch"><input type="checkbox" v-model="study.settings.cloudAuto"> 修改后自动上传（防抖 2.5 秒）</label>
          <p class="muted" style="font-size:12px;">最近同步：{{ study.lastSyncAt ? new Date(study.lastSyncAt).toLocaleString() : '尚未同步' }}</p>
          <p class="muted" style="font-size:12px;">多设备同时编辑时，后保存的会覆盖先保存的；课件原件仍保存在本机浏览器中。</p>
          <div class="dlg-actions">
            <button class="btn" @click="cloudPull(false)" :disabled="study.syncing">⬇ 拉取云端（覆盖本地）</button>
            <button class="btn primary" @click="cloudPush()" :disabled="study.syncing">⬆ 上传本地（覆盖云端）</button>
          </div>
        </template>
        <div v-else class="muted" style="font-size:12px;">请先登录板子账号</div>
      </div>
    </div>

    <!-- ===== AI 设置弹窗 ===== -->
    <div class="overlay" v-if="showAI" @click.self="showAI = false">
      <div class="dlg-body">
        <h2>⚙ AI 设置（可选）</h2>
        <p class="muted" style="font-size:12px;">
          不配置也能用：本地规则完成考点/题目提取，图片题用本地 OCR。<br>
          配置任意 OpenAI 兼容接口后：✨AI 总结/提炼导图、✨AI 提取考点与题目、📷图片题自动生成
          MD 题面 + 解题方式 + 知识点归类（需多模态模型）。相关内容会经板子服务器中转发送到该接口，请注意隐私。
        </p>
        <label>接口地址 Base URL<input v-model.trim="aiForm.baseUrl" placeholder="https://api.example.com/v1"></label>
        <label>API Key<input v-model.trim="aiForm.apiKey" type="password" placeholder="sk-..."></label>
        <label>模型名称<input v-model.trim="aiForm.model" placeholder="gpt-4o-mini / glm-4-flash …"></label>
        <label>视觉模型（可选，图片题用；纯 OCR 模型只生成题面）
          <input v-model.trim="aiForm.visionModel" placeholder="留空则用上面的模型；本地部署如 http://localhost:8000/v1 + zai-org/GLM-OCR">
        </label>
        <hr style="border:none;border-top:1px solid var(--line);margin:12px 0;">
        <label class="switch"><input type="checkbox" v-model="study.settings.autoAIExtract"> 导入课件后自动用 AI 提取考点与题目（需已配置 AI；失败自动保留本地规则结果）</label>
        <label>常用服务商快捷填入
          <select @change="applyPreset($event.target.value); $event.target.value = ''">
            <option value="">—— 选择后自动填接口地址与模型 ——</option>
            <option value="zhipu">智谱 GLM（open.bigmodel.cn，glm-4-flash 免费）</option>
            <option value="zhipuCoding">智谱 GLM Coding Plan（glm-5.3-flash）</option>
            <option value="deepseek">DeepSeek（api.deepseek.com）</option>
            <option value="moonshot">月之暗面 Kimi</option>
            <option value="qwen">阿里通义千问</option>
            <option value="ollama">本地/局域网 Ollama（192.168.3.5:11434）</option>
          </select>
        </label>
        <div class="dlg-actions">
          <button class="btn" @click="showAI = false">取消</button>
          <button class="btn primary" @click="saveAI">保存</button>
        </div>
      </div>
    </div>

    <!-- 图片预览 -->
    <div class="overlay" v-if="previewImage" @click.self="previewImage = null">
      <img class="preview-img" :src="previewImage" @click="previewImage = null" style="max-width:92vw;max-height:92vh;border-radius:12px;">
    </div>

    <!-- 推送到 Board 对话框 -->
    <div class="overlay" v-if="showBoardPush" @click.self="showBoardPush = false">
      <div class="dlg-body">
        <h2>🚀 推送到 Classinfo Board</h2>
        <p class="muted" style="font-size:12px;">
          把本课程的考点清单与题目推送为板子里的<b>个人作业</b>（状态：待完成）。
          重复推送只会更新同一批条目，不会产生重复；推送内容进入你自己的账号，不影响班级共享板。
        </p>
        <div v-if="boardErr" style="color:var(--danger);font-size:12px;">⚠️ {{ boardErr }}</div>
        <template v-if="boardReady">
          <label>目标 Board 课程
            <select v-model="boardTarget">
              <option disabled value="">选择课程…</option>
              <option v-for="c in boardCourses" :key="c.id" :value="c.id">
                {{ c.name }}{{ c.teacher ? '（' + c.teacher + '）' : '' }}{{ c.semester ? ' · ' + c.semester : '' }}
              </option>
            </select>
          </label>
          <label class="switch"><input type="checkbox" v-model="boardPushKP"> 📐 考点清单（{{ pushPoints.length }} 条）</label>
          <label class="switch"><input type="checkbox" v-model="boardPushQ"> ✏️ 题目（{{ pushQuestions.length }} 道，含解题方式）</label>
          <div class="dlg-actions">
            <button class="btn" @click="showBoardPush = false">取消</button>
            <button class="btn primary" :disabled="!boardTarget || boardPushing || (!boardPushKP && !boardPushQ)"
                    @click="confirmBoardPush">{{ boardPushing ? '推送中…' : '🚀 推送' }}</button>
          </div>
        </template>
        <div v-else-if="boardLoading" class="muted" style="font-size:12px;">连接 Board 中…</div>
      </div>
    </div>

    <!-- Board 附件拉取对话框 -->
    <div class="overlay" v-if="showBoardFiles" @click.self="showBoardFiles = false">
      <div class="dlg-body">
        <h2>☁️ Board 共享附件</h2>
        <p class="muted" style="font-size:12px;">选择 Board 课程共享板里的课件，直接拉取到本地并自动分析（导图 / 考点 / 题目）。</p>
        <div v-if="boardErr" style="color:var(--danger);font-size:12px;">⚠️ {{ boardErr }}</div>
        <template v-if="boardReady">
          <label>课程
            <select v-model="boardFileCourse" @change="() => {}">
              <option disabled value="">选择课程…</option>
              <option v-for="b in boardFileBoards" :key="b.key" :value="b.key">
                {{ b.label }}（{{ b.files.length }} 个附件{{ b.from ? ' · 来自 ' + b.from : '' }}）
              </option>
            </select>
          </label>
          <div style="margin-top:8px;">
            <div v-if="!boardFileCourse" class="muted" style="font-size:12px;">先选择一门课程</div>
            <div v-else-if="!currentBoardFiles.length" class="muted" style="font-size:12px;">该共享板还没有附件</div>
            <div v-for="f in currentBoardFiles" :key="f.id" class="file-item">
              <span class="ficon">{{ /\.pptx$/i.test(f.name) ? '📊' : '📎' }}</span>
              <div class="f-main">
                <div class="f-name" :title="f.name">{{ f.name }}</div>
                <div class="f-sub">{{ (f.size / 1048576).toFixed(1) }} MB</div>
              </div>
              <button v-if="/\.pptx$/i.test(f.name)" class="btn sm primary" :disabled="pullingId === f.id"
                      @click="pullBoardFile(f)">{{ pullingId === f.id ? '分析中…' : '⬇ 拉取分析' }}</button>
              <span v-else class="badge b-none">非课件</span>
            </div>
          </div>
          <div class="dlg-actions">
            <button class="btn" @click="showBoardFiles = false">关闭</button>
          </div>
        </template>
        <div v-else-if="boardLoading" class="muted" style="font-size:12px;">连接 Board 中…</div>
      </div>
    </div>

    <!-- 投递课件到 Board 附件对话框 -->
    <div class="overlay" v-if="showBoardSubmit" @click.self="showBoardSubmit = false">
      <div class="dlg-body">
        <h2>📨 投递课件到 Board 附件</h2>
        <p class="muted" style="font-size:12px;">
          把课件 <b>原件</b>投递到 Board 课程共享附件：负责人直接发布，成员投稿后由负责人审核。
          全班同学都能在「班级同步」里下载。
        </p>
        <div v-if="boardErr" style="color:var(--danger);font-size:12px;">⚠️ {{ boardErr }}</div>
        <template v-if="boardReady">
          <p style="font-size:13px;">📄 {{ submitDeckName }}</p>
          <label>目标 Board 课程
            <select v-model="boardTarget">
              <option disabled value="">选择课程…</option>
              <option v-for="c in boardCourses" :key="c.id" :value="c.id">
                {{ c.name }}{{ c.teacher ? '（' + c.teacher + '）' : '' }}{{ c.semester ? ' · ' + c.semester : '' }}
              </option>
            </select>
          </label>
          <template v-if="!submitHasFile">
            <p style="color:var(--warn);font-size:12px;">这份作业是在此功能上线前导入的，本地没保存原件，请重新选择一次文件：</p>
            <label>选择课件文件<input type="file" accept=".pptx" @change="onSubmitFilePick"></label>
          </template>
          <div class="dlg-actions">
            <button class="btn" @click="showBoardSubmit = false">取消</button>
            <button class="btn primary" :disabled="!boardTarget || boardPushing || (!submitHasFile && !submitPickedFile)"
                    @click="confirmBoardSubmit">{{ boardPushing ? '投递中…' : '📨 投递' }}</button>
          </div>
        </template>
        <div v-else-if="boardLoading" class="muted" style="font-size:12px;">连接 Board 中…</div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.study-course-row { display: flex; align-items: center; gap: 8px; padding: 6px 8px; border-radius: 8px; flex-wrap: wrap; }
.study-course-row:hover { background: var(--bg-soft); }
.sc-main { display: flex; align-items: baseline; gap: 8px; cursor: pointer; flex: 1; min-width: 0; }
.sc-main.active .sc-name { color: var(--accent); font-weight: 700; }
.sc-name { font-weight: 600; }
.sc-meta { font-size: 12px; }
.rename-input { border: 1px solid var(--accent); border-radius: 6px; padding: 2px 8px; outline: none; background: var(--card); color: var(--text); width: 200px; }
.add-course-row input { width: 100%; padding: 6px 10px; border: 1px solid var(--line); border-radius: 8px; outline: none; background: var(--card); color: var(--text); }
.add-course-row input:focus { border-color: var(--accent); }
.chips-row { display: flex; gap: 6px; flex-wrap: wrap; align-items: center; margin-bottom: 10px; }
.map-toggles { display: flex; gap: 12px; align-items: center; margin-bottom: 8px; flex-wrap: wrap; }
.kp-tabs-row { display: flex; gap: 6px; margin-bottom: 8px; }
.kp-tools-row { display: flex; gap: 6px; margin-bottom: 8px; flex-wrap: wrap; }
.kp-list { max-height: 420px; overflow-y: auto; }
.kp-item { border: 1px solid var(--line); border-radius: 10px; padding: 8px 10px; margin-bottom: 8px; cursor: pointer; background: var(--card); }
.kp-item:hover { border-color: var(--accent); }
.kp-line { display: flex; justify-content: space-between; align-items: center; margin-bottom: 4px; }
.kp-stars.s3 { color: var(--warn); font-weight: 700; }
.kp-stars.s2 { color: var(--text); }
.kp-stars.s1 { color: var(--muted); }
.kp-page { font-size: 11px; color: var(--muted); }
.kp-text { font-size: 13px; }
.kp-tags { margin-top: 4px; display: flex; gap: 4px; flex-wrap: wrap; }
.tag { font-size: 11px; background: var(--bg-soft); color: var(--muted); border-radius: 6px; padding: 1px 6px; }
.tag.link { cursor: pointer; }
.tag.wtag { background: var(--danger-weak); color: var(--danger); }
.bank-card { border: 1px solid var(--line); border-radius: var(--radius); padding: 12px 14px; margin-bottom: 12px; background: var(--card); }
.bank-card.slim { padding: 8px 12px; }
.bank-card-head { display: flex; align-items: center; gap: 8px; margin-bottom: 6px; flex-wrap: wrap; }
.bank-card-body { display: flex; gap: 12px; }
.bc-thumb { width: 120px; max-height: 120px; object-fit: cover; border-radius: 8px; cursor: zoom-in; border: 1px solid var(--line); }
.bc-main { flex: 1; min-width: 0; }
.type-select { border: 1px solid var(--line); border-radius: 6px; background: var(--card); color: var(--text); font-size: 12px; padding: 2px 6px; }
.assign-select { border: 1px solid var(--line); border-radius: 6px; background: var(--card); color: var(--muted); font-size: 11px; padding: 2px 6px; max-width: 180px; }
.sol { margin: 8px 0; font-size: 13px; }
.sol summary { cursor: pointer; color: var(--accent); font-size: 12px; user-select: none; width: fit-content; }
.sol-edit { width: 100%; min-height: 60px; margin-top: 6px; border: 1px solid var(--line); border-radius: 8px; padding: 6px 8px; background: var(--card); color: var(--text); font-size: 12.5px; resize: vertical; }
.practice-bar { display: flex; gap: 6px; align-items: center; margin-top: 10px; flex-wrap: wrap; }
.att-status { font-size: 12px; font-weight: 700; min-width: 30px; }
.att-status.a-对 { color: var(--ok); }
.att-status.a-错 { color: var(--danger); }
.att-status.a-跳过 { color: var(--muted); }
.btn.ok { color: var(--ok); border-color: color-mix(in srgb, var(--ok) 40%, var(--line)); }
.btn.ok:hover { background: var(--ok-weak); border-color: var(--ok); }
.btn.wrong { color: var(--danger); border-color: color-mix(in srgb, var(--danger) 40%, var(--line)); }
.btn.wrong:hover { background: var(--danger-weak); border-color: var(--danger); }
.btn.skip { color: var(--muted); }
.wrong-tags { display: flex; gap: 4px; flex-wrap: wrap; }
.review-stage { max-width: 640px; margin: 0 auto; }
.rv-progress { text-align: center; font-size: 12px; color: var(--muted); margin-bottom: 10px; }
.rv-card {
  border: 1px solid var(--line); border-radius: 16px; background: var(--card);
  padding: 18px 20px; min-height: 220px; cursor: pointer;
  box-shadow: var(--shadow);
}
.rv-badge { display: flex; align-items: center; gap: 8px; margin-bottom: 10px; flex-wrap: wrap; }
.rv-thumb { max-width: 100%; max-height: 220px; border-radius: 10px; margin-bottom: 10px; cursor: zoom-in; border: 1px solid var(--line); }
.rv-q { font-size: 16px; font-weight: 600; line-height: 1.7; }
.rv-input { display: flex; gap: 8px; margin-top: 12px; align-items: center; flex-wrap: wrap; }
.rv-input input { flex: 1; min-width: 160px; padding: 7px 10px; border: 1px solid var(--line); border-radius: 8px; outline: none; background: var(--card); color: var(--text); }
.rv-input input:focus { border-color: var(--accent); }
.rv-verdict { font-weight: 700; }
.rv-verdict.ok { color: var(--ok); }
.rv-verdict.bad { color: var(--danger); }
.rv-tip { margin-top: 12px; font-size: 11.5px; color: var(--faint); }
.rv-back { margin-top: 12px; padding-top: 10px; border-top: 1px solid var(--line); font-size: 13px; }
.rv-back-title { font-weight: 700; font-size: 12px; color: var(--muted); margin: 8px 0 4px; }
.rv-answer { font-weight: 600; }
.rv-pitfalls { margin: 4px 0; padding-left: 18px; color: var(--warn); }
.rv-btns { display: flex; gap: 8px; margin-top: 14px; justify-content: center; flex-wrap: wrap; }
.btn.ai { color: var(--accent); border-color: var(--accent-line); }
.btn.ai:hover { background: var(--accent-weak); }
.btn.board { color: var(--info); border-color: color-mix(in srgb, var(--info) 35%, var(--line)); }
.btn.board:hover { background: var(--info-weak); border-color: var(--info); }
.btn.kp { color: var(--warn); border-color: color-mix(in srgb, var(--warn) 35%, var(--line)); }
.btn.kp:hover { background: var(--warn-weak); }
.tab-badge {
  background: var(--danger); color: #fff; font-size: 10px; font-weight: 700;
  min-width: 15px; height: 15px; border-radius: 999px; padding: 0 4px;
  display: inline-flex; align-items: center; justify-content: center; margin-left: 4px;
}
.export-menu {
  position: absolute; z-index: 40; right: 0; top: calc(100% + 4px);
  background: var(--card); border: 1px solid var(--line); border-radius: 10px;
  box-shadow: var(--shadow-lg); padding: 6px; display: flex; flex-direction: column; gap: 2px; min-width: 160px;
}
.export-menu button { border: none; background: transparent; text-align: left; padding: 7px 10px; border-radius: 8px; font-size: 13px; cursor: pointer; color: var(--text); }
.export-menu button:hover { background: var(--bg-soft); }
.statusbar { display: flex; justify-content: space-between; gap: 10px; margin-top: 10px; font-size: 12px; color: var(--muted); flex-wrap: wrap; }
.stats-row { display: flex; gap: 10px; flex-wrap: wrap; margin-bottom: 16px; }
.stat-card { flex: 1; min-width: 90px; background: var(--bg-soft); border: 1px solid var(--line); border-radius: 12px; padding: 10px 12px; font-size: 12px; color: var(--muted); display: flex; flex-direction: column; gap: 2px; }
.stat-card b { font-size: 20px; color: var(--text); }
.stat-card.ok b { color: var(--ok); }
.stat-card.bad b { color: var(--danger); }
.stats-block { border-top: 1px solid var(--line); margin-top: 14px; padding-top: 12px; }
.stats-title { font-size: 12.5px; font-weight: 700; margin-bottom: 8px; }
.wtag-row { display: flex; align-items: center; gap: 10px; margin-bottom: 8px; font-size: 12.5px; }
.wtag-name { width: 180px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--muted); flex-shrink: 0; }
.wtag-bar { flex: 1; height: 8px; border-radius: 999px; background: var(--bg-soft); overflow: hidden; }
.wtag-fill { height: 100%; border-radius: 999px; background: var(--accent); }
.wtag-fill.bad { background: var(--danger); }
.wtag-fill.mid { background: var(--warn); }
.wtag-fill.ok { background: var(--ok); }
.wtag-n { min-width: 60px; text-align: right; color: var(--muted); font-size: 11.5px; }
.rich :deep(code.math) { background: var(--code-bg); color: var(--text); border-radius: 4px; padding: 0 4px; font-family: 'Cambria Math', 'STIX Two Math', serif; }
.rich.slim-text, .slim-text { font-size: 12.5px; color: var(--muted); }
.kp-stars i { opacity: .4; font-style: normal; }
@media (max-width: 760px) {
  .wtag-name { width: 120px; }
  .bank-card-body { flex-direction: column; }
  .bc-thumb { width: 100%; max-height: 180px; }
}
</style>
