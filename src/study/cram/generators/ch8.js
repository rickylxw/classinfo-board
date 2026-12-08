/* ch8.js — 第8章 假设检验：题型生成器 */
import { makeRnd } from '../rng.js'

const U_PRESETS = [  // σ, n, |z|（δ = z·σ/√n 恰为好数）
  { s: 1, n: 25, z: 2.0 }, { s: 1, n: 25, z: 1.2 }, { s: 2, n: 16, z: 1.6 },
  { s: 2, n: 16, z: 2.4 }, { s: 1, n: 36, z: 1.8 }, { s: 2, n: 36, z: 1.5 },
  { s: 1, n: 49, z: 2.1 }, { s: 2, n: 25, z: 1.75 },
]
const T_PRESETS = [  // s, n, |t|（t₀.₀₂₅(n−1)：9→2.306, 16→2.120, 25→2.060）
  { s: 1, n: 16, t: 1.8, tCrit: 2.120 }, { s: 2, n: 25, t: 2.0, tCrit: 2.060 },
  { s: 2, n: 9, t: 2.25, tCrit: 2.306 }, { s: 1, n: 9, t: 2.5, tCrit: 2.306 },
  { s: 2, n: 16, t: 1.5, tCrit: 2.120 }, { s: 1, n: 25, t: 2.2, tCrit: 2.060 },
]

/* ---------- u 检验（σ 已知） ---------- */
function utest(rnd) {
  const pr = rnd.pick(U_PRESETS)
  const mu0 = rnd.int(20, 60)
  const delta = pr.z * pr.s / Math.sqrt(pr.n)
  const xbar = mu0 + delta
  const reject = pr.z > 1.96
  const html = `<p>总体 $X\\sim N(\\mu,\\sigma^2)$，$\\sigma=${pr.s}$ <b>已知</b>。检验 $H_0:\\mu=${mu0}$ 对 $H_1:\\mu\\neq ${mu0}$（双侧），显著性水平 $\\alpha=0.05$，已知 $z_{0.025}=1.96$。</p>
<p>样本量 $n=${pr.n}$，样本均值 $\\bar{x}=${xbar.toFixed(2)}$。</p>
<ol><li>计算 $u$ 检验统计量 $Z=\\dfrac{\\bar{x}-\\mu_0}{\\sigma/\\sqrt{n}}$ 的值（保留两位小数）；</li>
<li>是否拒绝 $H_0$？</li></ol>
<p class="cram-note">拒绝域：$|Z|>1.96$。</p>`
  const fields = [
    { key: 'p1', label: '统计量 |Z|', kind: 'num', value: pr.z, tol: 5e-3, ph: '保留两位小数' },
    { key: 'p2', label: '结论', kind: 'choice', value: reject ? '拒绝 H₀' : '不拒绝 H₀', choices: ['拒绝 H₀', '不拒绝 H₀'] },
  ]
  const hints = [
    'σ 已知 → 用 Z 统计量：偏差 ÷ 标准误差 σ/√n。',
    '算出 |Z| 后与临界值 1.96 比。',
    '双侧检验：|Z| 超界才拒绝。',
  ]
  const steps = [
    `<p>标准误差 $\\frac{\\sigma}{\\sqrt{n}}=\\frac{${pr.s}}{\\sqrt{${pr.n}}}=${(pr.s / Math.sqrt(pr.n)).toFixed(3)}$。</p>`,
    `<p>$Z=\\frac{${xbar.toFixed(2)}-${mu0}}{${(pr.s / Math.sqrt(pr.n)).toFixed(3)}}=\\frac{${delta.toFixed(2)}}{${(pr.s / Math.sqrt(pr.n)).toFixed(3)}}=${pr.z.toFixed(2)}$。</p>`,
    `<p>因为 $|Z|=${pr.z.toFixed(2)}$ ${reject ? '> 1.96，落入拒绝域，故拒绝 H₀' : '≤ 1.96，未落入拒绝域，故不拒绝 H₀'}。</p>`,
    `<p>要点：σ 已知走 [[t:hypothesis-test|u 检验]]（Z），σ 未知换 t——先看 σ 再动笔。</p>`,
  ]
  return { html, fields, hints, steps }
}

/* ---------- t 检验（σ 未知） ---------- */
function ttest(rnd) {
  const pr = rnd.pick(T_PRESETS)
  const mu0 = rnd.int(20, 60)
  const delta = pr.t * pr.s / Math.sqrt(pr.n)
  const xbar = mu0 + delta
  const reject = pr.t > pr.tCrit
  const html = `<p>总体 $X\\sim N(\\mu,\\sigma^2)$，$\\sigma$ <b>未知</b>。检验 $H_0:\\mu=${mu0}$ 对 $H_1:\\mu\\neq ${mu0}$，$\\alpha=0.05$。</p>
<p>样本量 $n=${pr.n}$，$\\bar{x}=${xbar.toFixed(2)}$，样本标准差 $s=${pr.s}$；临界值 $t_{0.025}(${pr.n - 1})=${pr.tCrit}$。</p>
<ol><li>计算 $t$ 统计量 $T=\\dfrac{\\bar{x}-\\mu_0}{s/\\sqrt{n}}$ 的值（保留两位小数）；</li>
<li>是否拒绝 $H_0$？</li></ol>
<p class="cram-note">拒绝域：$|T|>t_{0.025}(n-1)$。</p>`
  const fields = [
    { key: 'p1', label: '统计量 |T|', kind: 'num', value: pr.t, tol: 5e-3, ph: '保留两位小数' },
    { key: 'p2', label: '结论', kind: 'choice', value: reject ? '拒绝 H₀' : '不拒绝 H₀', choices: ['拒绝 H₀', '不拒绝 H₀'] },
  ]
  const hints = [
    'σ 未知 → 用 S 替代，统计量服从 t(n−1)。',
    '自由度 n−1 对应的临界值题目已给。',
    '|T| 超临界值才拒绝。',
  ]
  const steps = [
    `<p>$T=\\frac{${xbar.toFixed(2)}-${mu0}}{${pr.s}/\\sqrt{${pr.n}}}=\\frac{${delta.toFixed(2)}}{${(pr.s / Math.sqrt(pr.n)).toFixed(3)}}=${pr.t.toFixed(2)}$。</p>`,
    `<p>因为 $|T|=${pr.t.toFixed(2)}$ ${reject ? `> ${pr.tCrit}，落入拒绝域，故拒绝 H₀` : `≤ ${pr.tCrit}，未落入拒绝域，故不拒绝 H₀`}。</p>`,
    `<p>要点：[[t:type1-2-error|"不拒绝"≠"接受"]]——只是证据不足。</p>`,
  ]
  return { html, fields, hints, steps }
}

/* ---------- 概念判断 ---------- */
const TF_POOL = [
  { s: '假设检验使用的是"概率意义下的反证法"。', ok: true, why: 'H₀ 下小概率事件发生 → 有理由拒绝 H₀。' },
  { s: '第一类错误是"取伪"。', ok: false, why: '第一类是弃真（H₀ 真却拒绝）；取伪是第二类。' },
  { s: 'α 就是犯第一类错误的最大概率。', ok: true, why: '显著性水平的定义。' },
  { s: '增大样本量可以同时减小 α 和 β。', ok: true, why: '两类错误随 n 增大同时下降。' },
  { s: 'σ 未知检验均值时使用 u 检验。', ok: false, why: 'σ 未知用 t 检验；σ 已知才是 u（Z）检验。' },
  { s: 'P 值 < α 等价于统计量落入拒绝域。', ok: true, why: '两种等价的判断口径。' },
  { s: '"不拒绝 H₀"等于"证明了 H₀ 成立"。', ok: false, why: '只是样本证据不足，不是证明。' },
]
function tf(rnd) {
  const picks = rnd.shuffle(TF_POOL).slice(0, 5)
  const lis = picks.map((p, i) => `<li>${i + 1}. ${p.s}</li>`).join('')
  const fields = picks.map((p, i) =>
    ({ key: 'f' + (i + 1), label: `第 ${i + 1} 句`, kind: 'choice', value: p.ok ? '对' : '错', choices: ['对', '错'] }))
  return {
    html: `<p>判断下列 $5$ 个说法是否正确（对 / 错）：</p><ol>${lis}</ol>`,
    fields,
    hints: ['弃真 = 第一类 = α。', 'σ 已知 u 检验、σ 未知 t 检验。', '不拒绝 ≠ 接受。'],
    steps: picks.map((p, i) => `<p><b>第 ${i + 1} 句（${p.ok ? '对' : '错'}）</b>：${p.why}</p>`),
  }
}

export const CH8_TYPES = [
  { id: 'c8-utest', ch: 8, name: 'u 检验（σ 已知）', desc: '算 Z 统计量 + 双侧结论。', exam: true, gen: utest },
  { id: 'c8-ttest', ch: 8, name: 't 检验（σ 未知）', desc: '算 T 统计量 + 查临界值下结论。', exam: true, gen: ttest },
  { id: 'c8-tf', ch: 8, name: '概念判断（5 题一组）', desc: '两类错误 / 检验逻辑辨析。', exam: false, gen: tf },
]

export function genCh8(typeId, seed) {
  const t = CH8_TYPES.find(x => x.id === typeId)
  return t.gen(makeRnd(seed))
}
