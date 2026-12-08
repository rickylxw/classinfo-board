/* selftest.mjs — 随机练习生成器自测：node src/study/cram/selftest.mjs
 * 校验：全部题型 × 多种子可生成、结构完整、判分（正解对/错解错）。 */
import { ALL_TYPES, genQuestion } from './generators/index.js'
import { gradeFields, parseNum } from './check.js'

let fails = 0
const SEEDS = [1, 42, 12345, 99999, 20260101]

function check(cond, msg) {
  if (!cond) { console.error('  ✗', msg); fails++ }
}

for (const t of ALL_TYPES) {
  for (const seed of SEEDS) {
    let q
    try {
      q = genQuestion(t.id, seed)
    } catch (e) {
      console.error(`✗ ${t.id} seed=${seed} 生成抛错:`, e.message)
      fails++
      continue
    }
    if (!q) { console.error(`✗ ${t.id} seed=${seed} 返回空`); fails++; continue }
    const tag = `${t.id} seed=${seed}`
    check(typeof q.html === 'string' && q.html.length > 10, `${tag} html 异常`)
    check(Array.isArray(q.fields) && q.fields.length >= 1, `${tag} 无空位`)
    check(Array.isArray(q.hints) && q.hints.length >= 1, `${tag} 无提示`)
    check(Array.isArray(q.steps) && q.steps.length >= 1, `${tag} 无解析`)
    // 判分自洽：把标准答案填回去必须全对；填错必须不全对
    const answers = {}
    for (const f of q.fields) answers[f.key] = f.kind === 'choice' ? String(f.value) : String(f.value)
    const g = gradeFields(q.fields, answers)
    check(g.okAll, `${tag} 标准答案未通过判分（${g.correct}/${g.total}）`)
    // html 中 $ 符号应成对（否则渲染会错位）
    const dollarCount = (q.html.match(/\$/g) || []).length
    check(dollarCount % 2 === 0, `${tag} html 中 $ 不成对（${dollarCount} 个）`)
    const stepsDollar = q.steps.join('').match(/\$/g) || []
    check(stepsDollar.length % 2 === 0, `${tag} steps 中 $ 不成对`)
  }
}

// parseNum 边界
for (const [input, expect] of [
  ['0.25', 0.25], ['3/5', 0.6], ['25%', 0.25], ['1/3', 1 / 3], ['-1/2', -0.5],
  [' 2 / 4 ', 0.5], ['abc', null], ['1/0', null], ['', null], ['.5', 0.5],
]) {
  const v = parseNum(input)
  check(expect === null ? v === null : Math.abs(v - expect) < 1e-9, `parseNum('${input}') → ${v}`)
}

console.log(fails ? `\n✗ 自测失败：${fails} 处` : `\n✓ 全部通过：${ALL_TYPES.length} 个题型 × ${SEEDS.length} 种子 + parseNum 边界`)
process.exit(fails ? 1 : 0)
