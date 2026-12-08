<!-- CramPractice.vue — 刷题页：提交 / 提示一步 / 看答案 / 下一题 / 复制给 AI / 复制本题链接 -->
<script setup>
import { ref, computed } from 'vue'
import { newSeed } from '../../../study/cram/rng.js'
import { genQuestion, TYPE_INDEX } from '../../../study/cram/generators/index.js'
import { gradeFields } from '../../../study/cram/check.js'
import { kt, ktPlain, ktPlainAll, copyText } from '../../../study/cram/render.js'
import { TERMS } from '../../../study/cram/terms.js'
import { recordCramResult } from '../../../study/cram/store.js'
import { toast } from '../../../store.js'

const props = defineProps({ target: { type: Object, required: true } })  // { typeId, seed }
const emit = defineEmits(['back'])

const seed = ref(props.target.seed || newSeed())
const q = ref(genQuestion(props.target.typeId, seed.value))
const inputs = ref({})
const graded = ref(null)      // gradeFields 结果（提交后）
const hintIdx = ref(0)        // 已解锁提示条数
const revealed = ref(false)   // 是否已看答案（解析常驻）
const termPopup = ref(null)   // 点击的名词

const meta = computed(() => TYPE_INDEX[props.target.typeId])

function build(newSeedVal) {
  seed.value = newSeedVal
  q.value = genQuestion(props.target.typeId, seed.value)
  inputs.value = {}
  graded.value = null
  hintIdx.value = 0
  revealed.value = false
  termPopup.value = null
}
function next() { build(newSeed()) }

function submit() {
  graded.value = gradeFields(q.value.fields, inputs.value)
  recordCramResult(props.target.typeId, seed.value, graded.value.okAll, { ...inputs.value }, meta.value?.name || '')
  if (graded.value.okAll) toast('全对，漂亮！', 'success')
  else toast(`有错（${graded.value.correct}/${graded.value.total} 空），已记入错题本。改完可以再提交`, 'error')
}

function hint() {
  if (hintIdx.value < q.value.hints.length) hintIdx.value += 1
}

function reveal() {
  revealed.value = true
  hintIdx.value = q.value.hints.length
}

function resultOf(f) {
  if (!graded.value) return null
  return graded.value.results.find(r => r.field.key === f.key)
}
function fmtAns(v) {
  return typeof v === 'number' ? String(Math.round(v * 10000) / 10000) : String(v)
}

async function copyForAI() {
  const lines = [
    '请逐步讲解下面这道概率论与数理统计题：',
    `【题型】${meta.value?.name || ''}（题号 ${seed.value}）`,
    `【题目】${ktPlain(q.value.html)}`,
    `【待填空位】${q.value.fields.map(f => f.label).join('、')}`,
    `【我的答案】${q.value.fields.map(f => String(inputs.value[f.key] ?? '未填')).join('、')}`,
    `【标准答案】${q.value.fields.map(f => `${f.label}=${fmtAns(f.value)}`).join('、')}`,
    `【参考解析】${ktPlainAll(q.value.steps).join(' ')}`,
  ]
  const ok = await copyText(lines.join('\n'))
  toast(ok ? '已复制——题目、你的答案、标准答案与解析都在里面，去常用的 AI 粘贴即可' : '复制失败，请手动选择文本', ok ? 'success' : 'error')
}

async function copyLink() {
  const url = `${location.origin}${location.pathname}?cram=${props.target.typeId}:${seed.value}`
  const ok = await copyText(url)
  toast(ok ? '本题链接已复制，打开直达同一道题' : '复制失败', ok ? 'success' : 'error')
}

function onHtmlClick(e) {
  const t = e.target.closest && e.target.closest('.cram-term')
  if (!t) return
  const key = t.getAttribute('data-term')
  termPopup.value = TERMS[key] ? { key, ...TERMS[key] } : null
}
</script>

<template>
  <div class="cram-practice">
    <div class="cram-top">
      <button class="btn sm" @click="emit('back')">← 全部题型</button>
      <span class="cram-meta">{{ meta?.name }}</span>
      <span class="muted cram-seed">题号 {{ seed }}</span>
      <span style="flex:1"></span>
      <button class="btn sm" @click="copyForAI">复制给 AI 讲解</button>
      <button class="btn sm" @click="copyLink">复制本题链接</button>
    </div>

    <section class="card cram-qcard" @click="onHtmlClick">
      <div class="cram-q rich" v-html="kt(q.html)"></div>

      <div class="cram-fields">
        <div v-for="f in q.fields" :key="f.key" class="cram-field">
          <span class="cram-flabel">{{ f.label }}</span>
          <span v-if="f.kind === 'choice'" class="cram-choices">
            <span v-for="c in f.choices" :key="c" class="chip"
                  :class="{ on: inputs[f.key] === c, wrong: graded && inputs[f.key] === c && !resultOf(f)?.ok, right: graded && inputs[f.key] === c && resultOf(f)?.ok }"
                  @click="inputs[f.key] = c">{{ c }}</span>
          </span>
          <input v-else v-model="inputs[f.key]" :placeholder="f.ph"
                 :class="{ bad: graded && !resultOf(f)?.ok, right: graded && resultOf(f)?.ok }"
                 @keydown.enter="submit">
          <span v-if="graded && resultOf(f)" class="cram-verdict" :class="resultOf(f).ok ? 'ok' : 'bad'">
            {{ resultOf(f).ok ? '✓' : '✗ ' + (resultOf(f).empty ? '还没填' : '不对') }}
            <template v-if="!resultOf(f).ok">　答案：<code class="cram-ans">{{ fmtAns(f.value) }}</code></template>
          </span>
        </div>
      </div>

      <div class="cram-btns">
        <button class="btn primary" :disabled="graded?.okAll" @click="submit">提交</button>
        <button class="btn" :disabled="hintIdx >= q.hints.length" @click="hint">提示一步</button>
        <button class="btn" :disabled="revealed" @click="reveal">看答案</button>
        <button class="btn" @click="next">下一题</button>
      </div>

      <p v-if="graded" class="cram-msg" :class="graded.okAll ? 'ok' : 'bad'">
        {{ graded.okAll ? '✓ 全对！可以点「下一题」继续刷同题型。' : `有错（${graded.correct}/${graded.total} 空），已记入错题本。改完可以再提交，也可以点「提示一步」。` }}
      </p>

      <div v-if="hintIdx" class="cram-hints">
        <div v-for="(h, i) in q.hints.slice(0, hintIdx)" :key="i" class="cram-hint">💡 {{ h }}</div>
      </div>

      <ol v-if="revealed" class="cram-steps">
        <li v-for="(s, i) in q.steps" :key="i" v-html="kt(s)"></li>
      </ol>
    </section>

    <!-- 名词解释弹层 -->
    <div v-if="termPopup" class="overlay" @click.self="termPopup = null">
      <div class="dlg-body cram-term-dlg">
        <h2>📖 {{ termPopup.name }}</h2>
        <p class="cram-term-text">{{ termPopup.text }}</p>
        <div class="dlg-actions">
          <button class="btn" @click="termPopup = null">关闭</button>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.cram-top { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.cram-meta { font-weight: 700; }
.cram-seed { font-size: 12px; }
.cram-qcard { padding: 14px 18px; }
.cram-q { font-size: 14px; line-height: 1.9; }
.cram-q :deep(.katex) { font-size: 1.05em; }
.cram-q :deep(.cram-term) { color: var(--info); border-bottom: 1px dashed var(--info); cursor: help; }
.cram-q :deep(.cram-note) { font-size: 12px; color: var(--muted); }
.cram-q :deep(.cram-mtable) { border-collapse: collapse; margin: 8px 0; font-size: 13px; }
.cram-q :deep(.cram-mtable th), .cram-q :deep(.cram-mtable td) { border: 1px solid var(--line); padding: 4px 10px; text-align: center; }
.cram-q :deep(.cram-mtable th) { background: var(--bg-soft); }
.cram-q :deep(.cram-blank) { color: var(--warn); }
.cram-fields { display: flex; flex-direction: column; gap: 10px; margin: 14px 0 4px; }
.cram-field { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.cram-flabel { font-size: 13px; font-weight: 600; min-width: 120px; }
.cram-field input { padding: 7px 10px; border: 1px solid var(--line); border-radius: 8px; outline: none; background: var(--card); color: var(--text); min-width: 200px; }
.cram-field input:focus { border-color: var(--accent); }
.cram-field input.bad { border-color: var(--danger); background: var(--danger-weak); }
.cram-field input.right { border-color: var(--ok); background: var(--ok-weak); }
.cram-choices { display: inline-flex; gap: 6px; flex-wrap: wrap; }
.cram-choices .chip { cursor: pointer; user-select: none; }
.cram-choices .chip.wrong { border-color: var(--danger); color: var(--danger); background: var(--danger-weak); }
.cram-choices .chip.right { border-color: var(--ok); color: var(--ok); background: var(--ok-weak); }
.cram-verdict { font-size: 12.5px; font-weight: 700; }
.cram-verdict.ok { color: var(--ok); }
.cram-verdict.bad { color: var(--danger); }
.cram-ans { background: var(--code-bg); padding: 1px 6px; border-radius: 4px; }
.cram-btns { display: flex; gap: 8px; margin-top: 12px; flex-wrap: wrap; }
.cram-msg { font-size: 12.5px; margin: 10px 0 0; }
.cram-msg.ok { color: var(--ok); }
.cram-msg.bad { color: var(--danger); }
.cram-hints { margin-top: 12px; display: flex; flex-direction: column; gap: 6px; }
.cram-hint { font-size: 13px; color: var(--warn); background: var(--warn-weak); border-radius: 8px; padding: 8px 12px; }
.cram-steps { margin: 14px 0 0; padding-left: 22px; display: flex; flex-direction: column; gap: 8px; font-size: 13.5px; line-height: 1.8; }
.cram-steps :deep(.katex) { font-size: 1.05em; }
.cram-term-dlg { max-width: 420px; }
.cram-term-text { font-size: 13.5px; line-height: 1.8; }
@media (max-width: 640px) { .cram-flabel { min-width: auto; } .cram-field input { min-width: 0; flex: 1; } }
</style>
