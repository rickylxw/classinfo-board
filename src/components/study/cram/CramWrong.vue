<!-- CramWrong.vue — 错题本：按当前课程过滤，按 题型:种子 记录，重做复现同一道题 -->
<script setup>
import { computed } from 'vue'
import { study } from '../../../study/store.js'
import { TYPE_INDEX } from '../../../study/cram/generators/index.js'
import { removeCramWrong, cramActiveCourseKey } from '../../../study/cram/store.js'

const emit = defineEmits(['redo'])

const items = computed(() =>
  Object.entries(study.cram.wrong || {})
    .map(([key, w]) => ({ key, ...w, name: TYPE_INDEX[w.typeId]?.name || w.typeId, courseKey: TYPE_INDEX[w.typeId]?.courseKey || null }))
    .filter(w => !cramActiveCourseKey.value || w.courseKey === cramActiveCourseKey.value)
    .sort((a, b) => b.at - a.at))

function fmtAns(v) { return typeof v === 'number' ? String(Math.round(v * 10000) / 10000) : String(v) }
</script>

<template>
  <div class="cram-wrong">
    <section class="card">
      <div class="card-head">
        <h3>❌ 错题本 <span class="muted">（当前课程 {{ items.length }}）</span></h3>
        <div class="ops">
          <button v-if="items.length" class="btn sm" @click="confirm('清空当前课程的全部错题记录？（不影响做题统计与其他课程）') && items.forEach(w => removeCramWrong(w.key))">清空</button>
        </div>
      </div>
      <p class="muted" style="font-size:12px;margin:0 0 10px;">
        错题按「题型 + 题号」记录、按当前课程过滤，重做会精确复现同一道题（含同一组参数）；全对后自动移出。
      </p>
      <div v-if="!items.length" class="empty">当前课程的错题本是空的——保持 👍</div>
      <div v-for="w in items" :key="w.key" class="cram-wrong-row">
        <div class="cw-main">
          <span class="cw-name">{{ w.name }}</span>
          <span class="muted" style="font-size:12px;">题号 {{ w.seed }} · {{ new Date(w.at).toLocaleString() }}</span>
          <span v-if="w.answers && Object.keys(w.answers).length" class="cw-ans muted" style="font-size:11.5px;">
            当时填了：{{ Object.entries(w.answers).map(([k, v]) => `${k}=${v}`).join('、') }}
          </span>
        </div>
        <div class="cw-ops">
          <button class="btn sm primary" @click="emit('redo', { typeId: w.typeId, seed: w.seed })">重做</button>
          <button class="btn sm" @click="removeCramWrong(w.key)">移除</button>
        </div>
      </div>
    </section>
  </div>
</template>

<style scoped>
.cram-wrong-row {
  display: flex; align-items: center; gap: 10px; flex-wrap: wrap;
  border: 1px solid var(--line); border-radius: var(--radius-sm);
  padding: 10px 14px; margin-bottom: 8px; background: var(--card);
}
.cw-main { display: flex; flex-direction: column; gap: 2px; flex: 1; min-width: 220px; }
.cw-name { font-weight: 700; font-size: 13.5px; }
.cw-ops { display: flex; gap: 6px; }
</style>
