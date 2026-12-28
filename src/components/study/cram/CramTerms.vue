<!-- CramTerms.vue — 名词解释：按当前课程过滤 + 搜索 -->
<script setup>
import { ref, computed } from 'vue'
import { TERMS, TERM_COURSE_KEYS } from '../../../study/cram/terms.js'
import { cramActiveCourseKey, cramActiveCourseName } from '../../../study/cram/store.js'

const kw = ref('')

const list = computed(() => {
  const key = cramActiveCourseKey.value
  const keys = (key && TERM_COURSE_KEYS[key]) || []
  // 已匹配课程但该课程未整理名词 → 显示空态；未匹配课程 → 显示全部兜底
  const pool = key && !keys.length ? []
    : keys.length ? Object.entries(TERMS).filter(([k]) => keys.includes(k))
    : Object.entries(TERMS)
  const k = kw.value.trim().toLowerCase()
  if (!k) return pool
  return pool.filter(([, t]) => t.name.toLowerCase().includes(k) || t.text.toLowerCase().includes(k))
})
</script>

<template>
  <div class="cram-terms">
    <section class="card">
      <div class="card-head">
        <h3>📖 名词解释 <span class="muted">（当前题库 {{ list.length }}）</span></h3>
        <div class="ops">
          <input v-model="kw" placeholder="搜索名词或解释…" style="padding:6px 10px;border:1px solid var(--line);border-radius:8px;background:var(--card);color:var(--text);">
        </div>
      </div>
      <p class="muted" style="font-size:12px;margin:0 0 8px;">
        {{ cramActiveCourseKey ? `题库：${cramActiveCourseName}` : '未匹配课程——显示全部名词' }}
      </p>
      <div class="cram-terms-list">
        <div v-for="[key, t] in list" :key="key" class="cram-term-row">
          <span class="ctr-name">{{ t.name }}</span>
          <span class="ctr-text">{{ t.text }}</span>
        </div>
        <div v-if="!list.length" class="empty">
          {{ cramActiveCourseKey ? '当前课程的名词解释还没有整理——可先看代码库整理章节的考点' : '没有匹配的名词' }}
        </div>
      </div>
    </section>
  </div>
</template>

<style scoped>
.cram-terms-list { display: flex; flex-direction: column; }
.cram-term-row { padding: 10px 4px; border-bottom: 1px solid var(--line); display: flex; flex-direction: column; gap: 4px; }
.cram-term-row:last-child { border-bottom: none; }
.ctr-name { font-weight: 700; font-size: 13.5px; color: var(--accent); }
.ctr-text { font-size: 13px; line-height: 1.8; color: var(--text); }
</style>
