/* index.js — 代码库静态学习内容注册表。
 * 课程名命中（归一化后包含任一关键词）即注入对应章节内容；
 * 想给新课程补内容：新建一个数据文件并加进 REGISTRY。 */
import { probstatChapters } from './probstat.js'
import { dlcoChapters } from './dlco.js'

const REGISTRY = [
  {
    keys: ['概率论', '概率统计', '概率论与数理统计', '随机数学', '数理统计'],
    chapters: probstatChapters,
  },
  {
    keys: ['数字逻辑', '计组', '计算机组成'],
    chapters: dlcoChapters,
  },
]

const norm = s => String(s || '').trim().toLowerCase().replace(/\s+/g, '')

let idSeq = 1
function assignIds(node) {
  if (!node || typeof node !== 'object') return node
  node.id = idSeq++
  for (const ch of node.children || []) assignIds(ch)
  return node
}

/** 按课程名取静态章节（含树 id 补齐）；未命中返回 [] */
export function staticChaptersFor(courseName) {
  const n = norm(courseName)
  if (!n) return []
  for (const entry of REGISTRY) {
    for (const key of entry.keys) {
      const k = norm(key)
      if (k && (n.includes(k) || k.includes(n))) {
        idSeq = 1
        return entry.chapters.map(ch => ({
          ...ch,
          tree: ch.tree ? assignIds(JSON.parse(JSON.stringify(ch.tree))) : null,
        }))
      }
    }
  }
  return []
}
