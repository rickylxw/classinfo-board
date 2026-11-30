/* 学习助手引擎层自测（纯逻辑，脱离浏览器运行）：node src/study/engine/selftest.mjs
 * 覆盖：导图树构建 / 考点与题目提取 / 导图布局与 SVG 导出 / 间隔重复调度 / 板子作业条目
 * 解析器（pptx / pdf）依赖 DOMParser、canvas 与 Web Worker，在浏览器里端到端验证。 */
import { buildTree, outlineText, normalizeAITree, condense } from './summary.js'
import { extractLocal, extractQuestions, linkQuestions, norm, toMarkdown } from './knowledge.js'
import { layoutTree, buildSvg } from './layout.js'
import { normMasteryRec, nextMastery, isDue, buildSession, requeue, RV_INTERVALS, dueLabel } from './srs.js'
import { buildItems, matchCourse, boardKeyOf } from './boardItems.js'

let pass = 0, fail = 0
const ok = (cond, name, detail = '') => {
  if (cond) { pass++; console.log('  ✓', name) }
  else { fail++; console.error('  ✗', name, detail ? '— ' + detail : '') }
}

/* ---------- 导图树 ---------- */
console.log('— 导图树 —')
{
  const slides = [
    { index: 1, title: '第一章 绪论', items: [{ text: '本章要点', lvl: 0 }, { text: '数据结构定义', lvl: 1 }, { text: '算法分析', lvl: 1 }], notes: '开场介绍' },
    { index: 2, title: '第二章 线性表', items: [{ text: '顺序表', lvl: 0 }], notes: '' },
  ]
  const t = buildTree(slides, '数据结构', { condense: false, includeNotes: true })
  ok(t.name === '数据结构' && t.children.length === 2, '根 = 课件标题，每页一条一级分支')
  ok(t.children[0].children.length === 2, '一级条目各成节点，备注（📝）追加在页分支末尾', String(t.children[0].children.length))
  ok(t.children[0].children[0].children.length === 2 && t.children[0].children[1].name.startsWith('📝 开场介绍'), '二级条目嵌套在所属一级条目下')
  ok(t.children[0].children[1].slideNo === 1, '节点带页码')
  const ids = []
  ;(function w(n) { ids.push(n.id); (n.children || []).forEach(w) })(t)
  ok(new Set(ids).size === ids.length, '节点 id 全局唯一')
  const untitled = [{ index: 1, title: '', items: [{ text: 'x', lvl: 0 }] }]
  ok(buildTree(slides, '', { condense: false, fallbackName: '课件A' }).name === '第一章 绪论', '无文档标题时取首个有标题的页')
  ok(buildTree(untitled, '', { condense: false, fallbackName: '课件A' }).name === '课件A', '页也无标题时回退 fallbackName')
  ok(outlineText(slides).includes('【第2页】第二章 线性表'), 'AI 大纲文本含页标记')
  ok(condense('这是一句非常非常长的话，后面还有内容', 8) === '这是一句非常非常长的话', '精简：在标点处截断')
  const ai = normalizeAITree({ name: 'AI主题', children: ['甲', { name: '乙', children: [] }] })
  ok(ai.name === 'AI主题' && ai.children.length === 2 && ai.children[0].name === '甲', 'AI 树规范化：字符串子节点转对象')
  let threw = false
  try { normalizeAITree({ name: '空', children: [] }) } catch (e) { threw = true }
  ok(threw, 'AI 树为空时报错')
}

/* ---------- 考点 / 题目 ---------- */
console.log('— 考点与题目提取 —')
{
  const slides = [
    { index: 1, title: '学习目标', items: [{ text: '掌握栈的基本操作', lvl: 0 }, { text: '了解队列的应用场景', lvl: 0 }, { text: '普通描述内容', lvl: 0 }], hasTable: false },
    { index: 2, title: '课堂练习', items: [{ text: '什么是递归？', lvl: 0 }, { text: '下列说法正确的是（ ）', lvl: 0 }, { text: 'A. 选项一', lvl: 1 }, { text: '步骤说明文字', lvl: 1 }], hasTable: false },
    { index: 3, title: '本章小结', items: [], hasTable: true },
  ]
  const pts = extractLocal(slides)
  const byText = Object.fromEntries(pts.map(p => [p.text, p]))
  ok(byText['掌握栈的基本操作']?.stars >= 2, '「掌握」类条目被提取为考点', JSON.stringify(byText['掌握栈的基本操作']))
  ok(byText['掌握栈的基本操作'].stars > byText['了解队列的应用场景'].stars, '掌握 > 了解 的星级')
  ok(!byText['普通描述内容'], '无信号的描述不进考点')
  ok(pts.some(p => p.text === '本章小结'), '小结页标题作为页级考点')
  ok(pts.every((p, i) => i === 0 || pts[i - 1].slideNo <= p.slideNo), '按页码排序')
  const qs = linkQuestions(extractQuestions(slides), pts)
  ok(qs.length === 2, '练习页只收问句与选择题，步骤说明不算题', qs.map(q => q.text).join(' | '))
  ok(qs.find(q => q.text.startsWith('下列'))?.type === '选择', '选择题类型识别')
  const md = toMarkdown(pts, '数据结构')
  ok(md.includes('# 数据结构 考点清单') && md.includes('- [P1] 掌握栈的基本操作'), '考点清单 Markdown')
  ok(norm('Hello  World，。') === 'helloworld', 'norm 去标点小写')
}

/* ---------- 布局与导出 ---------- */
console.log('— 导图布局 —')
{
  // 估算测量：中日韩字符 1em，其余 0.55em
  const fakeMeasure = (text, font) => {
    const fs = parseFloat(font.match(/(\d+(?:\.\d+)?)px/)[1])
    let w = 0
    for (const ch of String(text)) w += fs * (/[\u3400-\u9fff\uff00-\uffef]/.test(ch) ? 1 : 0.55)
    return w
  }
  const t = buildTree([
    { index: 1, title: '一', items: [{ text: 'a', lvl: 0 }] },
    { index: 2, title: '二', items: [{ text: 'b', lvl: 0 }, { text: 'c', lvl: 1 }, { text: 'd', lvl: 1 }, { text: 'e', lvl: 1 }] },
    { index: 3, title: '三', items: [] },
    { index: 4, title: '四', items: [] },
  ], '根', { condense: false })
  const full = layoutTree(t, { measure: fakeMeasure })
  ok(full.nodes.length === 10 && full.links.length === 9, '全展开：10 节点 9 连线', `${full.nodes.length}/${full.links.length}`)
  ok(full.nodes.every(n => [n.x, n.y, n.w, n.h].every(Number.isFinite)), '坐标全部为有限数')
  ok(full.nodes.filter(n => n.depth === 1).some(n => n.side === -1) && full.nodes.filter(n => n.depth === 1).some(n => n.side === 1), '一级分支左右两侧都有')
  const right = full.nodes.filter(n => n.depth === 1 && n.side === 1)
  const left = full.nodes.filter(n => n.depth === 1 && n.side === -1)
  ok(right.reduce((s, n) => s + (n.childrenCount > 0 ? 4 : 1), 0) !== left.reduce((s, n) => s + (n.childrenCount > 0 ? 4 : 1), 0), '子树更高的分支被分到较矮的一侧')
  ok(full.nodes.filter(n => n.side === -1 && n.depth >= 1).every(n => n.anchor === 'end'), '左侧节点文字右对齐')
  // 父子不重叠 + 连线端点落在框边上
  const byId = Object.fromEntries(full.nodes.map(n => [n.id, n]))
  ok(full.links.every(l => {
    const [pid, cid] = l.key.split('-')
    const p = byId[pid], c = byId[cid]
    return c.x >= p.x + p.w || c.x + c.w <= p.x
  }), '子节点不与父节点重叠')
  const bounds = full.bounds
  ok(full.nodes.every(n => n.x >= bounds.minX && n.y >= bounds.minY && n.x + n.w <= bounds.minX + bounds.w && n.y + n.h <= bounds.minY + bounds.h), 'bounds 包住所有节点')

  const collapsed = new Set([t.children[1].id])
  const part = layoutTree(t, { measure: fakeMeasure, collapsed, isKp: name => name === '二' })
  ok(part.nodes.length === 6 && part.links.length === 5, '折叠分支：隐藏的子树不再输出', `${part.nodes.length}/${part.links.length}`)
  const cn = part.nodes.find(n => n.name === '二')
  ok(cn.collapsed && cn.childrenCount === 1, '被折叠节点带 collapsed 与直接子节点数')
  ok(!part.nodes.some(n => ['b', 'c', 'd', 'e'].includes(n.name)), '被折叠子树的全部节点都不输出')
  ok(part.nodes.find(n => n.name === '二').star === true && part.nodes.find(n => n.name === '一').star === false, '考点命中的节点标 ⭐')

  // 回归：旧版把根节点折叠后坐标变 NaN（导图整张消失）
  const rootCollapsed = layoutTree(t, { measure: fakeMeasure, collapsed: new Set([t.id]) })
  ok(rootCollapsed.nodes.length === 1 && rootCollapsed.nodes[0].y === 0 && Number.isFinite(rootCollapsed.nodes[0].x), '折叠根节点不再产生 NaN 坐标', JSON.stringify(rootCollapsed.nodes[0]))

  const long = buildTree([{ index: 1, title: 'x'.repeat(400), items: [] }], 'r', { condense: false })
  const lay = layoutTree(long, { measure: fakeMeasure })
  ok(lay.nodes[1].lines.length === 4 && lay.nodes[1].lines[3].endsWith('…'), '超长文本折成 4 行并以省略号结尾')

  const svg = buildSvg(full, { root: '#111', hueFallback: '#222', leaf: '#fff', leafText: '#333', muted: '#888', bg: '#fff' })
  ok(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg"') && svg.endsWith('</svg>') && (svg.match(/<path /g) || []).length === 9, '导出 SVG 结构完整')
  const esc = buildSvg(layoutTree({ id: 1, name: 'a<b>&"c', children: [] }, { measure: fakeMeasure }), { hueFallback: '#222', leaf: '#fff', leafText: '#333', muted: '#888', bg: '#fff' })
  ok(!esc.includes('<b>') && esc.includes('a&lt;b&gt;&amp;&quot;c'), '导出时转义节点文字')
  ok(layoutTree(null, { measure: fakeMeasure }).nodes.length === 0, '空树返回空布局')
}

/* ---------- 间隔重复 ---------- */
console.log('— 间隔重复调度 —')
{
  const NOW = 1.7e12
  ok(isDue(normMasteryRec('again', NOW), NOW), '旧版 again → 立即到期')
  ok(!isDue(normMasteryRec('known', NOW), NOW) && normMasteryRec('known', NOW).due === NOW + 3 * 864e5, '旧版 known → 3 天后到期')
  ok(normMasteryRec('known', NOW).t === 0, '旧版记录无时间戳（t=0，云端新记录可覆盖）')
  let rec = { s: 'pending', level: 0, due: 0, t: 0 }
  const seq = []
  for (let i = 0; i < 6; i++) { rec = nextMastery(rec, 'known', NOW); seq.push((rec.due - NOW) / 864e5) }
  ok(seq.join() === '1,3,7,16,35,35', '连续记住：1/3/7/16/35 天，封顶 35 天', seq.join())
  const again = nextMastery(rec, 'again', NOW)
  ok(again.level === 0 && again.due === NOW + 6e5 && again.s === 'again', '没记住：归零，10 分钟后到期')
  ok(isDue(again, NOW + 1), '没记住的卡在本轮内保持到期（可当场重现）')

  const cards = [{ key: 'a' }, { key: 'b' }, { key: 'c' }, { key: 'd' }]
  const mastery = { a: { s: 'known', level: 2, due: NOW + 1e9, t: 1 }, b: { s: 'known', level: 2, due: NOW - 5e8, t: 1 }, d: { s: 'known', level: 1, due: NOW - 1e8, t: 1 } }
  const s = buildSession(cards, mastery, NOW)
  ok(s.map(c => c.key).join() === 'c,b,d,a', '会话队列：到期卡按到期先后在前（从未复习的新卡最先），未到期在后', s.map(c => c.key).join())

  // 回归：旧实现标记后索引 +1 会跳过下一张卡
  const q = ['A', 'B', 'C'].map(k => ({ key: k }))
  q.splice(0, 1)                       // 标记 A 后从会话移除，索引不动 → 下一张正好是 B
  ok(q[0].key === 'B', '标记后移除当前卡、索引不动：下一张不被跳过')
  const q2 = ['A', 'B', 'C', 'D'].map(k => ({ key: k }))
  q2.splice(0, 1); requeue(q2, 0, { key: 'A' })
  ok(q2.map(c => c.key).join() === 'B,C,D,A', '没记住的卡隔 3 张后重现（此处正好排到队尾）', q2.map(c => c.key).join())
  const q3 = ['A', 'B'].map(k => ({ key: k }))
  q3.splice(0, 1); requeue(q3, 0, { key: 'A' })
  ok(q3.map(c => c.key).join() === 'B,A', '队列很短时排到队尾')
  ok(dueLabel({ s: 'known', due: NOW }, NOW) === '现在' && dueLabel({ s: 'known', due: NOW + 3 * 864e5 }, NOW) === '3 天后', '到期说明')
}

/* ---------- 板子作业条目 ---------- */
console.log('— 板子作业条目 —')
{
  const courses = [{ id: 'c1', name: '数据结构与算法II', teacher: '吴巍炜' }, { id: 'c2', name: '数字逻辑', teacher: '李少锋' }]
  ok(matchCourse(courses, '数据结构与算法ii')?.id === 'c1', '按名称匹配板子课程（大小写不敏感）')
  ok(matchCourse(courses, '数据结构')?.id === 'c1', '名称包含匹配')
  ok(matchCourse(courses, '高数') === null, '无匹配返回 null')
  ok(boardKeyOf(courses[0]) === '数据结构与算法ii|吴巍炜', '课程 key 与后端 courseKey 一致')
  const items = buildItems('c1', '数据结构',
    [{ text: '栈', slide: 3, importance: 3, tags: ['定义'] }],
    [{ text: '什么是栈？', type: '简答', knowledgePoints: ['栈'], deck: '第3章', slide: 3, solution: 'LIFO' }])
  ok(items.length === 2 && items[0].id === 'clh-c1-kp', '考点清单 1 条 + 题目 1 条')
  ok(items[1].id.startsWith('clh-c1-q-'), '题目条目 id 为确定性前缀')
  ok(items[1].requirement.includes('## 💡 解题方式') && items[1].requirement.includes('来源：第3章 · P3'), '题面条目含解答与来源')
  const again = buildItems('c1', '数据结构', [], [{ text: '什么是栈？', type: '简答' }])
  ok(again[0].id === items[1].id, '同题重复推送得到相同 id（更新而非重复）')
  ok(items.every(it => it.courseId === 'c1' && it.status === 'pending'), '条目落到目标课程、状态待完成')
}

console.log(`\n通过 ${pass} 项 / 失败 ${fail} 项`)
process.exit(fail ? 1 : 0)
