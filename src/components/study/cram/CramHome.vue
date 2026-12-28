<!-- CramHome.vue — 题型卡片首页：按当前课程过滤题库，按章分组的卡片 + 做题进度 -->
<script setup>
import { computed } from 'vue'
import { CHAPTERS, ALL_TYPES } from '../../../study/cram/generators/index.js'
import { study } from '../../../study/store.js'
import { cramTypeStats, cramActiveCourseKey, cramActiveCourseName } from '../../../study/cram/store.js'

const emit = defineEmits(['start'])

const groups = computed(() => {
  const key = cramActiveCourseKey.value
  if (!key) return []
  return CHAPTERS.filter(c => c.courseKey === key).map(c => ({
    ...c,
    types: ALL_TYPES.filter(t => t.ch === c.ch && t.courseKey === key),
  }))
})

function wrongCount(typeId) {
  return Object.values(study.cram.wrong || {}).filter(w => w.typeId === typeId).length
}
function statLine(typeId) {
  const s = cramTypeStats.value[typeId]
  if (!s) return '还没做过'
  return `做过 ${s.n} 次 · 对 ${s.r} · 错 ${s.w}`
}
</script>

<template>
  <div class="cram-home">
    <p class="muted cram-intro">
      当前题库：<b class="cram-bank">{{ cramActiveCourseName || '（未匹配课程）' }}</b>——题目由参数随机生成、答案程序计算，每道题有唯一题号（种子），题目里的
      <span class="cram-term demo">蓝色名词</span>点开有解释。做完点「下一题」无限刷。
    </p>

    <div v-if="!cramActiveCourseKey || !groups.length" class="empty">
      当前课程暂无随机练习题型库<br>
      <span class="muted" style="font-size:12px;">课程里的「题目本」（代码库整理章节）可直接对题练习；题型生成器后续按需补充</span>
    </div>

    <template v-else>
      <section v-for="g in groups" :key="g.ch" class="cram-chapter">
        <h3 class="cram-chapter-title">{{ g.name }}</h3>
        <div class="cram-grid">
          <button v-for="t in g.types" :key="t.id" class="cram-card" @click="emit('start', t.id)">
            <span class="cc-name">
              {{ t.name }}
              <span v-if="wrongCount(t.id)" class="tab-badge">{{ wrongCount(t.id) }}</span>
            </span>
            <span class="cc-desc">{{ t.desc }}</span>
            <span class="cc-stat" :class="{ has: cramTypeStats[t.id] }">{{ statLine(t.id) }}</span>
          </button>
        </div>
      </section>

      <p class="muted cram-foot">
        练习记录与错题本随板子账号云同步（clh-data 载荷），换设备登录即取回；切到其他课程时题库自动跟随切换。
      </p>
    </template>
  </div>
</template>

<style scoped>
.cram-intro { font-size: 12.5px; margin: 0; }
.cram-bank { color: var(--accent); }
.cram-chapter { margin-bottom: 6px; }
.cram-chapter-title { font-size: 14px; margin: 10px 0 8px; color: var(--text); }
.cram-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(240px, 1fr)); gap: 10px; }
.cram-card {
  text-align: left; background: var(--card); border: 1px solid var(--line); border-radius: var(--radius-sm);
  padding: 12px 14px; cursor: pointer; display: flex; flex-direction: column; gap: 6px;
  transition: border-color .15s, box-shadow .15s, transform .15s; color: var(--text);
}
.cram-card:hover { border-color: var(--accent-line); box-shadow: var(--shadow); transform: translateY(-1px); }
.cc-name { font-weight: 700; font-size: 13.5px; display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.cc-desc { font-size: 12px; color: var(--muted); line-height: 1.5; }
.cc-stat { font-size: 11.5px; color: var(--faint); }
.cc-stat.has { color: var(--accent); }
.cram-foot { font-size: 11.5px; margin: 4px 0 0; }
.cram-term.demo { color: var(--info); border-bottom: 1px dashed var(--info); cursor: help; }
@media (max-width: 640px) { .cram-grid { grid-template-columns: 1fr 1fr; } }
</style>
