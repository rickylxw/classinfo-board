<!-- CramTerms.vue — 名词解释：全量列表 + 过滤 -->
<script setup>
import { ref, computed } from 'vue'
import { TERMS } from '../../../study/cram/terms.js'

const kw = ref('')

const list = computed(() => {
  const k = kw.value.trim().toLowerCase()
  const entries = Object.entries(TERMS)
  if (!k) return entries
  return entries.filter(([, t]) => t.name.toLowerCase().includes(k) || t.text.toLowerCase().includes(k))
})
</script>

<template>
  <div class="cram-terms">
    <section class="card">
      <div class="card-head">
        <h3>📖 名词解释 <span class="muted">（{{ list.length }}）</span></h3>
        <div class="ops">
          <input v-model="kw" placeholder="搜索名词或解释…" style="padding:6px 10px;border:1px solid var(--line);border-radius:8px;background:var(--card);color:var(--text);">
        </div>
      </div>
      <div class="cram-terms-list">
        <div v-for="[key, t] in list" :key="key" class="cram-term-row">
          <span class="ctr-name">{{ t.name }}</span>
          <span class="ctr-text">{{ t.text }}</span>
        </div>
        <div v-if="!list.length" class="empty">没有匹配的名词</div>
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
