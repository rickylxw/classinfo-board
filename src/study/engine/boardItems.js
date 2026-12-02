/* boardItems.js — 学习数据 ↔ 板子作业的对应关系（纯函数）
 *   buildItems(boardCourseId, courseName, points, questions)  考点清单 + 每道题 → 板子作业条目
 *   matchCourse(boardCourses, studyName)                       按课程名找到对应的板子课程
 *   boardKeyOf(course) / normName(s)                            与后端 courseKey 一致的课程标识 */

/** 课程名归一化（与板子后端 norm 一致：trim + 小写 + 去所有空白） */
export function normName(s) {
  return String(s || '').trim().toLowerCase().replace(/\s+/g, '')
}

/** 板子的课程标识 key = norm(name) + '|' + norm(teacher) */
export function boardKeyOf(course) {
  return normName(course && course.name) + '|' + normName(course && course.teacher)
}

/** 在板子课程列表里找对应课程（名称相等 > 名称包含），返回最佳候选或 null */
export function matchCourse(boardCourses, studyName) {
  const n = normName(studyName)
  if (!n) return null
  let best = null, bestScore = 0
  for (const c of boardCourses || []) {
    const bn = normName(c.name)
    if (!bn) continue
    const score = bn === n ? 3 : bn.includes(n) || n.includes(bn) ? 2 : 0
    if (score > bestScore) { best = c; bestScore = score }
  }
  return best
}

/**
 * 构造板子作业条目：考点清单 1 条 + 每道题 1 条。
 * id 使用确定性前缀 + 题目文本哈希：重复推送 = 更新同一批条目，不会产生重复作业。
 * points: [{ text, slide?, importance?, tags? }]   questions: [{ text, md?, solution?, knowledgePoints?|points?, deck?, slide?, type? }]
 */
export function buildItems(boardCourseId, courseName, points, questions) {
  const items = []
  const deckNames = [...new Set((questions || []).map(q => q.deck).filter(Boolean))]
  if (points && points.length) {
    const groups = [[3, '★★★ 高频必考'], [2, '★★ 重点掌握'], [1, '★ 了解即可']]
    let md = `## 📐 考点清单（来自学习助手）\n\n> 课程：${courseName} · 共 ${points.length} 个知识点\n`
    for (const [stars, label] of groups) {
      const list = points.filter(p => p.importance === stars)
      if (!list.length) continue
      md += `\n### ${label}\n`
      for (const p of list) {
        const meta = (p.tags || []).join(' / ')
        md += `- [P${p.slide ?? '?'}] ${p.text}${meta ? `（${meta}）` : ''}\n`
      }
    }
    items.push({
      id: 'clh-' + boardCourseId + '-kp',
      courseId: boardCourseId,
      title: '📐 考点清单' + (deckNames.length ? '｜' + deckNames.join('、').slice(0, 30) : ''),
      deadline: '', status: 'pending', requirement: md, createdAt: Date.now(),
    })
  }
  for (const q of questions || []) {
    const text = String(q.text || '').trim()
    if (!text) continue
    let h = 0
    for (const ch of text) h = (h * 31 + ch.codePointAt(0)) >>> 0
    let md = '## ✏️ 题目\n\n' + (q.md || text) + '\n'
    if (q.solution) md += '\n## 💡 解题方式\n\n' + q.solution + '\n'
    const kps = q.knowledgePoints || q.points || []
    if (kps.length) md += '\n📌 **关联知识点**：' + kps.join('、') + '\n'
    if (q.deck) md += '\n> 来源：' + q.deck + (q.slide != null ? ` · P${q.slide}` : '') + '\n'
    items.push({
      id: 'clh-' + boardCourseId + '-q-' + h.toString(36),
      courseId: boardCourseId,
      title: (q.type ? q.type + '｜' : '') + text.slice(0, 40) + (text.length > 40 ? '…' : ''),
      deadline: '', status: 'pending', requirement: md.slice(0, 19000), createdAt: Date.now(),
    })
  }
  return items
}

/**
 * 一键投稿：全部考点 + 题目合成一份共享板作业正文（Markdown，≤19000 字符）。
 * 与 buildItems 的展示格式一致，但聚合成单条投稿而非多条作业。
 */
export function buildBoardSubmitMarkdown(courseName, points, questions) {
  const pts = points || []
  const qs = (questions || []).filter(q => String(q.text || '').trim())
  let md = `## 📚 学习助手投稿（${courseName}）\n\n> 考点 ${pts.length} 个 · 题目 ${qs.length} 道 · 由课件分析生成\n`
  if (pts.length) {
    const groups = [[3, '★★★ 高频必考'], [2, '★★ 重点掌握'], [1, '★ 了解即可']]
    let done = 0
    for (const [stars, label] of groups) {
      const list = pts.filter(p => p.importance === stars)
      if (!list.length) continue
      md += `\n### ${label}\n`
      for (const p of list) {
        const meta = (p.tags || []).join(' / ')
        md += `- [P${p.slide ?? '?'}] ${p.text}${meta ? `（${meta}）` : ''}\n`
      }
      done += list.length
    }
    if (done < pts.length) {
      md += `\n### 其他\n`
      for (const p of pts) if (!p.importance) md += `- [P${p.slide ?? '?'}] ${p.text}\n`
    }
  }
  if (qs.length) {
    md += `\n## ✏️ 练习题\n`
    qs.forEach((q, i) => {
      const text = String(q.text || '').trim()
      md += `\n### ${i + 1}. ${q.type ? q.type + '｜' : ''}${text}\n`
      if (q.md) md += q.md + '\n'
      if (q.solution) md += '\n💡 **解题方式**：' + q.solution + '\n'
      const kps = q.knowledgePoints || q.points || []
      if (kps.length) md += '\n📌 **关联知识点**：' + kps.join('、') + '\n'
      if (q.deck) md += '\n> 来源：' + q.deck + (q.slide != null ? ` · P${q.slide}` : '') + '\n'
    })
  }
  if (md.length > 19000) md = md.slice(0, 18900) + '\n\n> （内容过长已截断）'
  return md
}
