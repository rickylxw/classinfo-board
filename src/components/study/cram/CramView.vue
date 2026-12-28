<!-- CramView.vue — 随机练习根视图：题型 / 模拟卷 / 错题本 / 名词解释 / 刷题页（题库跟随当前课程） -->
<script setup>
import { ref, computed, onMounted } from 'vue'
import { newSeed } from '../../../study/cram/rng.js'
import { TYPE_INDEX, EXAM_SLOTS } from '../../../study/cram/generators/index.js'
import { cramWrongCount, consumeCramDeepLink, cramActiveCourseKey } from '../../../study/cram/store.js'
import CramHome from './CramHome.vue'
import CramPractice from './CramPractice.vue'
import CramExam from './CramExam.vue'
import CramWrong from './CramWrong.vue'
import CramTerms from './CramTerms.vue'

const mode = ref('home')            // home | practice | exam | wrong | terms
const practiceTarget = ref({ typeId: 'c1-ball', seed: newSeed() })

/** 当前课程是否有可用的模拟卷槽位（没有则隐藏模拟卷入口） */
const examAvailable = computed(() => {
  const key = cramActiveCourseKey.value
  if (!key) return false
  return EXAM_SLOTS.some(id => TYPE_INDEX[id]?.courseKey === key)
})

function startPractice(typeId, seed = null) {
  if (!TYPE_INDEX[typeId]) return
  practiceTarget.value = { typeId, seed: seed || newSeed() }
  mode.value = 'practice'
}

onMounted(() => {
  const dl = consumeCramDeepLink()
  if (dl && TYPE_INDEX[dl.typeId]) {
    practiceTarget.value = { typeId: dl.typeId, seed: dl.seed }
    mode.value = 'practice'
  }
})
</script>

<template>
  <div class="cram-root">
    <div v-if="mode !== 'practice'" class="chips-row cram-tabs">
      <span class="chip" :class="{ on: mode === 'home' }" @click="mode = 'home'">📚 题型练习</span>
      <span v-if="examAvailable" class="chip" :class="{ on: mode === 'exam' }" @click="mode = 'exam'">📝 模拟卷</span>
      <span class="chip" :class="{ on: mode === 'wrong' }" @click="mode = 'wrong'">❌ 错题本<span v-if="cramWrongCount" class="tab-badge">{{ cramWrongCount }}</span></span>
      <span class="chip" :class="{ on: mode === 'terms' }" @click="mode = 'terms'">📖 名词解释</span>
    </div>

    <CramHome v-if="mode === 'home'" @start="id => startPractice(id)" />
    <CramPractice
      v-else-if="mode === 'practice'"
      :key="practiceTarget.typeId + ':' + practiceTarget.seed"
      :target="practiceTarget"
      @back="mode = 'home'" />
    <CramExam v-else-if="mode === 'exam'" @redo="t => startPractice(t.typeId, t.seed)" />
    <CramWrong v-else-if="mode === 'wrong'" @redo="t => startPractice(t.typeId, t.seed)" />
    <CramTerms v-else-if="mode === 'terms'" />
  </div>
</template>

<style scoped>
.cram-root { display: flex; flex-direction: column; gap: 12px; }
.cram-tabs { margin-bottom: 2px; }
</style>
