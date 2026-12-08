/* ch5.js — 第5章 极限定理：题型生成器 */
import { makeRnd } from '../rng.js'
import { Frac, phi, phiTableHtml } from '../mathutil.js'

/* ---------- 切比雪夫不等式 ---------- */
function cheb(rnd) {
  const mu = rnd.int(5, 20)
  const s2 = rnd.pick([1, 2, 4, 9])
  const k1 = rnd.pick([2, 3])
  const k2 = rnd.pick([2, 3])
  const low = new Frac(1).sub(new Frac(1, k1 * k1))
  const up = new Frac(1, k2 * k2)
  const html = `<p>随机变量 $X$ 满足 $E(X)=${mu}$，$D(X)=${s2}$。利用 [[t:chebyshev|切比雪夫不等式]]（只依赖期望与方差、与分布无关）估计：</p>
<ol><li>$P(|X-${mu}|<${k1}\\sigma)$ 的下界；</li>
<li>$P(|X-${mu}|\\geq ${k2}\\sigma)$ 的上界。</li></ol>
<p class="cram-note">$\\sigma^2=D(X)=${s2}$；下界 = $1-\\dfrac{1}{t^2}$，上界 = $\\dfrac{1}{t^2}$（$t$ 为以 $\\sigma$ 为单位的偏离倍数）。答案可填分数。</p>`
  const fields = [
    { key: 'p1', label: `P(|X−${mu}|<${k1}σ) 下界`, kind: 'num', value: low.num, tol: 1e-4, ph: '可填分数（如 3/4）' },
    { key: 'p2', label: `P(|X−${mu}|≥${k2}σ) 上界`, kind: 'num', value: up.num, tol: 1e-4, ph: '可填分数（如 1/9）' },
  ]
  const hints = [
    '切比雪夫：P(|X−μ|<ε) ≥ 1−σ²/ε²。把 ε 写成 t·σ 后 σ² 直接消掉。',
    '两个事件互为对立：下界 + 上界各自独立计算。',
  ]
  const steps = [
    `<p>（1）$\\varepsilon=${k1}\\sigma$，$P(|X-${mu}|<${k1}\\sigma)\\geq1-\\frac{\\sigma^2}{${k1}^2\\sigma^2}=1-\\frac{1}{${k1 * k1}}=${low}$。</p>`,
    `<p>（2）$P(|X-${mu}|\\geq${k2}\\sigma)\\leq\\frac{\\sigma^2}{${k2}^2\\sigma^2}=\\frac{1}{${k2 * k2}}=${up}$。</p>`,
    `<p>要点：σ² 具体是几根本不影响答案——切比雪夫只看"几个 σ"的倍数。</p>`,
  ]
  return { html, fields, hints, steps }
}

/* ---------- 中心极限定理近似 ---------- */
function clt(rnd) {
  const n = rnd.pick([100, 144, 196, 225])
  const p = rnd.pick([0.4, 0.5, 0.6])
  const q = 1 - p
  const np = n * p
  const varX = n * p * q
  const c1 = rnd.pick([1, 1.5, 2])
  let c2 = rnd.pick([1, 1.5, 2])
  if (c2 === c1) c2 = c1 === 2 ? 1 : 2
  const p1 = 2 * phi(c1) - 1
  const p2 = 2 * phi(c2) - 1
  const html = `<p>某事件每次发生率为 $${p}$，独立重复 $${n}$ 次，发生次数为 $X$。用[[t:clt|中心极限定理]]（$X\\approx N(np,\\;np(1-p))$）估计：</p>
<ol><li>$P(|X-${np}|<${c1}\\sqrt{${varX.toFixed(2)}})$；</li>
<li>$P(|X-${np}|<${c2}\\sqrt{${varX.toFixed(2)}})$。</li></ol>
${phiTableHtml([c1, c2])}
<p class="cram-note">答案保留四位小数。</p>`
  const fields = [
    { key: 'p1', label: `P(|X−${np}|<${c1}σ)`, kind: 'num', value: p1, tol: 1e-4, ph: '保留四位小数' },
    { key: 'p2', label: `P(|X−${np}|<${c2}σ)`, kind: 'num', value: p2, tol: 1e-4, ph: '保留四位小数' },
  ]
  const hints = [
    '标准化：Z=(X−np)/√(npq)≈N(0,1)，题目的偏差恰好是 c·σ，标准化后 |Z|<c。',
    'P(|Z|<c)=Φ(c)−Φ(−c)=2Φ(c)−1。',
  ]
  const steps = [
    `<p>二项 $B(${n},${p})$：$\\mu=np=${np}$，$\\sigma^2=np(1-p)=${varX.toFixed(2)}$。</p>`,
    `<p>（1）标准化后 $|Z|<${c1}$，$P=2\\Phi(${c1})-1\\approx${p1.toFixed(4)}$。</p>`,
    `<p>（2）$P=2\\Phi(${c2})-1\\approx${p2.toFixed(4)}$。</p>`,
    `<p>要点：看到"大 n 的和/次数"就上 CLT；对称区间 $|Z|<c$ 的答案是 $2\\Phi(c)-1$。</p>`,
  ]
  return { html, fields, hints, steps }
}

/* ---------- 概念判断 ---------- */
const TF_POOL = [
  { s: '切比雪夫不等式只用到期望和方差，对分布形状没有任何要求。', ok: true, why: '这正是它"粗糙但万能"的原因。' },
  { s: '频率依概率收敛到概率 p，是伯努利大数定律的结论。', ok: true, why: '频率稳定性的理论依据。' },
  { s: '依概率收敛就是数学分析里的一致收敛。', ok: false, why: '依概率收敛是对概率测度的收敛，与逐点/一致收敛不同。' },
  { s: '中心极限定理说明大量独立同分布变量之和近似正态。', ok: true, why: 'CLT 的标准表述。' },
  { s: '大数定律说明样本均值"等于"总体均值。', ok: false, why: '是依概率收敛（n→∞ 的极限行为），不是相等。' },
  { s: '用 CLT 估计二项概率时，n 越大近似越好。', ok: true, why: '正态近似的误差随 n 增大而减小。' },
  { s: '切比雪夫不等式给出的界往往比真实概率大很多（保守）。', ok: true, why: '它只依赖方差，精度有限，但不需要知道分布。' },
]
function tf(rnd) {
  const picks = rnd.shuffle(TF_POOL).slice(0, 5)
  const lis = picks.map((p, i) => `<li>${i + 1}. ${p.s}</li>`).join('')
  const fields = picks.map((p, i) =>
    ({ key: 'f' + (i + 1), label: `第 ${i + 1} 句`, kind: 'choice', value: p.ok ? '对' : '错', choices: ['对', '错'] }))
  return {
    html: `<p>判断下列 $5$ 个说法是否正确（对 / 错）：</p><ol>${lis}</ol>`,
    fields,
    hints: ['大数定律是"稳定到哪"，中心极限定理是"波动近似什么"。', '切比雪夫无需分布信息。'],
    steps: picks.map((p, i) => `<p><b>第 ${i + 1} 句（${p.ok ? '对' : '错'}）</b>：${p.why}</p>`),
  }
}

export const CH5_TYPES = [
  { id: 'c5-cheb', ch: 5, name: '切比雪夫不等式', desc: '给 E、D 估计 |X−μ| 事件的上下界。', exam: false, gen: cheb },
  { id: 'c5-clt', ch: 5, name: '中心极限定理近似', desc: '大 n 二项 → 正态近似，查 Φ 表。', exam: true, gen: clt },
  { id: 'c5-tf', ch: 5, name: '概念判断（5 题一组）', desc: '大数定律 / CLT / 切比雪夫辨析。', exam: false, gen: tf },
]

export function genCh5(typeId, seed) {
  const t = CH5_TYPES.find(x => x.id === typeId)
  return t.gen(makeRnd(seed))
}
