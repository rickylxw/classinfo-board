<!-- CramExam.vue — 模拟卷：卷号种子组卷（10 题 × 10 分）· 计时 · 交卷判分 · 历史成绩 -->
<script setup>
import { ref, computed, onBeforeUnmount } from 'vue'
import { newSeed } from '../../../study/cram/rng.js'
import { buildExam, TYPE_INDEX } from '../../../study/cram/generators/index.js'
import { gradeFields } from '../../../study/cram/check.js'
import { kt, ktPlain, copyText } from '../../../study/cram/render.js'
import { TERMS } from '../../../study/cram/terms.js'
import { study } from '../../../study/store.js'
import { recordCramResult, recordCramExam } from '../../../study/cram/store.js'
import { toast } from '../../../store.js'

const emit = defineEmits(['redo'])

const stage = ref('start')     // start | doing | done
const examSeed = ref(0)
const slots = ref([])          // [{ typeId, seed, q, inputs, graded }]
const seconds = ref(0)
const showSol = ref({})        // 题号 → 是否展开解析
const termPopup = ref(null)
let timer = 0

const used = computed(() => `${Math.floor(seconds.value / 60)}:${String(seconds.value % 60).padStart(2, '0')}`)
const score = computed(() => slots.value.filter(s => s.graded?.okAll).length * 10)

function start() {
  examSeed.value = newSeed()
  slots.value = buildExam(examSeed.value).map(s => ({ ...s, inputs: {}, graded: null }))
  seconds.value = 0
  stage.value = 'doing'
  timer = setInterval(() => { seconds.value += 1 }, 1000)
}

function submitExam() {
  if (!confirm('确认交卷？未填的空将按错误计。')) return
  clearInterval(timer); timer = 0
  slots.value.forEach(s => { s.graded = gradeFields(s.q.fields, s.inputs) })
  stage.value = 'done'
  recordCramExam({ seed: examSeed.value, at: Date.now(), time: seconds.value, score: score.value, total: slots.value.length * 10 })
  slots.value.forEach(s => {
    if (!s.graded.okAll) recordCramResult(s.typeId, s.seed, false, { ...s.inputs }, TYPE_INDEX[s.typeId]?.name || '')
  })
  toast(`交卷：${score.value} / ${slots.value.length * 10} 分`, score.value >= 60 ? 'success' : 'error')
}

function fmtAns(v) { return typeof v === 'number' ? String(Math.round(v * 10000) / 10000) : String(v) }
function typeName(id) { return TYPE_INDEX[id]?.name || id }

async function copyForAI(slot, i) {
  const lines = [
    '请逐步讲解下面这道概率论与数理统计题（模拟卷第 ' + (i + 1) + ' 题）：',
    `【题型】${typeName(slot.typeId)}（卷号 ${examSeed.value} · 题号 ${slot.seed}）`,
    `【题目】${ktPlain(slot.q.html)}`,
    `【我的答案】${slot.q.fields.map(f => String(slot.inputs[f.key] ?? '未填')).join('、')}`,
    `【标准答案】${slot.q.fields.map(f => `${f.label}=${fmtAns(f.value)}`).join('、')}`,
    `【参考解析】${slot.q.steps.map(ktPlain).join(' ')}`,
  ]
  const ok = await copyText(lines.join('\n'))
  toast(ok ? '已复制' : '复制失败', ok ? 'success' : 'error')
}

function onHtmlClick(e) {
  const t = e.target.closest && e.target.closest('.cram-term')
  if (!t) return
  const key = t.getAttribute('data-term')
  termPopup.value = TERMS[key] ? { key, ...TERMS[key] } : null
}
function toggleSol(i) { showSol.value[i] = !showSol.value[i] }
onBeforeUnmount(() => { if (timer) clearInterval(timer) })
</script>

<template>
  <div class="cram-exam">
    <!-- 开考页 -->
    <template v-if="stage === 'start'">
      <section class="card cram-exam-start">
        <h3>📝 模拟卷</h3>
        <p class="muted" style="font-size:13px;line-height:1.8;">
          概念判断 ×1 + 每章一道计算大题，共 {{ 10 }} 题、每题 10 分。全部由参数随机生成——
          交卷后按整题判分（全对得满分），错题自动进错题本。开始后计时，做完点「交卷」。
        </p>
        <button class="btn primary" @click="start">▶ 开始答题</button>
        <div v-if="study.cram.exams.length" class="cram-exam-hist">
          <h4>最近成绩</h4>
          <div v-for="(e, i) in study.cram.exams.slice(0, 6)" :key="i" class="cram-exam-hist-row">
            <span class="muted" style="font-size:12px;">卷号 {{ e.seed }} · {{ new Date(e.at).toLocaleString() }} · 用时 {{ Math.floor(e.time / 60) }}:{{ String(e.time % 60).padStart(2, '0') }}</span>
            <b :class="e.score >= 60 ? 'ok-t' : 'bad-t'">{{ e.score }} / {{ e.total }}</b>
          </div>
        </div>
      </section>
    </template>

    <!-- 答题 / 结果 -->
    <template v-else>
      <div class="cram-exam-bar">
        <span>卷号 <b>{{ examSeed }}</b> · {{ slots.length }} 题 · 每题 10 分</span>
        <span class="muted">用时 {{ used }}</span>
        <span v-if="stage === 'done'" class="cram-score" :class="score >= 60 ? 'ok' : 'bad'">{{ score }} / {{ slots.length * 10 }}</span>
        <span style="flex:1"></span>
        <button v-if="stage === 'doing'" class="btn primary" @click="submitExam">交卷</button>
        <button v-else class="btn" @click="stage = 'start'">再来一套</button>
      </div>

      <section v-for="(s, i) in slots" :key="i" class="card cram-exam-q" @click="onHtmlClick">
        <div class="cram-exam-qhead">
          <h3>第 {{ i + 1 }} 题　{{ typeName(s.typeId) }}</h3>
          <span v-if="s.graded" class="cram-verdict" :class="s.graded.okAll ? 'ok' : 'bad'">
            {{ s.graded.okAll ? '✓ 满分 10' : `✗ ${s.graded.correct}/${s.graded.total} 空 · 0 分` }}
          </span>
          <span style="flex:1"></span>
          <button class="btn sm" @click="copyForAI(s, i)">复制给 AI 讲解</button>
          <button v-if="stage === 'done'" class="btn sm" @click="emit('redo', { typeId: s.typeId, seed: s.seed })">单独重练</button>
        </div>
        <div class="cram-q rich" v-html="kt(s.q.html)"></div>
        <div class="cram-fields">
          <div v-for="f in s.q.fields" :key="f.key" class="cram-field">
            <span class="cram-flabel">{{ f.label }}</span>
            <span v-if="f.kind === 'choice'" class="cram-choices">
              <span v-for="c in f.choices" :key="c" class="chip"
                    :class="{ on: s.inputs[f.key] === c, wrong: s.graded && s.inputs[f.key] === c && !s.graded.results.find(r => r.field.key === f.key)?.ok, right: s.graded && s.inputs[f.key] === c && s.graded.results.find(r => r.field.key === f.key)?.ok }"
                    @click="s.inputs[f.key] = c">{{ c }}</span>
            </span>
            <input v-else v-model="s.inputs[f.key]" :placeholder="f.ph" :disabled="stage === 'done'"
                   :class="{ bad: s.graded && !s.graded.results.find(r => r.field.key === f.key)?.ok, right: s.graded && s.graded.results.find(r => r.field.key === f.key)?.ok }">
            <span v-if="s.graded && !s.graded.results.find(r => r.field.key === f.key)?.ok" class="cram-verdict bad">
              答案：<code class="cram-ans">{{ fmtAns(f.value) }}</code>
            </span>
          </div>
        </div>
        <div v-if="stage === 'done'" class="cram-sol">
          <button class="btn sm" @click="toggleSol(i)">{{ showSol[i] ? '收起解析' : '看解析' }}</button>
          <ol v-if="showSol[i]" class="cram-steps">
            <li v-for="(st, j) in s.q.steps" :key="j" v-html="kt(st)"></li>
          </ol>
        </div>
      </section>

      <!-- 名词解释弹层 -->
      <div v-if="termPopup" class="overlay" @click.self="termPopup = null">
        <div class="dlg-body cram-term-dlg">
          <h2>📖 {{ termPopup.name }}</h2>
          <p class="cram-term-text">{{ termPopup.text }}</p>
          <div class="dlg-actions"><button class="btn" @click="termPopup = null">关闭</button></div>
        </div>
      </div>
    </template>
  </div>
</template>

<style scoped>
.cram-exam { display: flex; flex-direction: column; gap: 12px; }
.cram-exam-bar { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; font-size: 13px; }
.cram-score { font-size: 18px; font-weight: 800; }
.cram-score.ok { color: var(--ok); }
.cram-score.bad { color: var(--danger); }
.ok-t { color: var(--ok); }
.bad-t { color: var(--danger); }
.cram-exam-start { padding: 16px 20px; }
.cram-exam-hist { margin-top: 14px; border-top: 1px solid var(--line); padding-top: 10px; }
.cram-exam-hist h4 { font-size: 13px; margin: 0 0 6px; }
.cram-exam-hist-row { display: flex; justify-content: space-between; gap: 10px; padding: 3px 0; font-size: 12.5px; }
.cram-exam-q { padding: 12px 18px; }
.cram-exam-qhead { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; margin-bottom: 6px; }
.cram-exam-qhead h3 { font-size: 13.5px; margin: 0; }
.cram-q { font-size: 13.5px; line-height: 1.9; }
.cram-q :deep(.katex) { font-size: 1.05em; }
.cram-q :deep(.cram-term) { color: var(--info); border-bottom: 1px dashed var(--info); cursor: help; }
.cram-q :deep(.cram-note) { font-size: 12px; color: var(--muted); }
.cram-q :deep(.cram-mtable) { border-collapse: collapse; margin: 8px 0; font-size: 13px; }
.cram-q :deep(.cram-mtable th), .cram-q :deep(.cram-mtable td) { border: 1px solid var(--line); padding: 3px 9px; text-align: center; }
.cram-q :deep(.cram-mtable th) { background: var(--bg-soft); }
.cram-fields { display: flex; flex-direction: column; gap: 8px; margin-top: 10px; }
.cram-field { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.cram-flabel { font-size: 12.5px; font-weight: 600; min-width: 110px; }
.cram-field input { padding: 6px 9px; border: 1px solid var(--line); border-radius: 8px; outline: none; background: var(--card); color: var(--text); min-width: 170px; }
.cram-field input:disabled { opacity: .85; }
.cram-field input.bad { border-color: var(--danger); background: var(--danger-weak); }
.cram-field input.right { border-color: var(--ok); background: var(--ok-weak); }
.cram-choices { display: inline-flex; gap: 6px; flex-wrap: wrap; }
.cram-choices .chip { cursor: pointer; user-select: none; }
.cram-choices .chip.wrong { border-color: var(--danger); color: var(--danger); background: var(--danger-weak); }
.cram-choices .chip.right { border-color: var(--ok); color: var(--ok); background: var(--ok-weak); }
.cram-verdict { font-size: 12px; font-weight: 700; }
.cram-verdict.ok { color: var(--ok); }
.cram-verdict.bad { color: var(--danger); }
.cram-ans { background: var(--code-bg); padding: 1px 6px; border-radius: 4px; }
.cram-sol { margin-top: 10px; }
.cram-steps { margin: 10px 0 0; padding-left: 22px; display: flex; flex-direction: column; gap: 6px; font-size: 13px; line-height: 1.8; }
.cram-term-dlg { max-width: 420px; }
.cram-term-text { font-size: 13.5px; line-height: 1.8; }
@media (max-width: 640px) { .cram-flabel { min-width: auto; } .cram-field input { min-width: 0; flex: 1; } }
</style>
