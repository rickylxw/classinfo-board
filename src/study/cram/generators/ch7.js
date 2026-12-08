/* ch7.js — 第7章 参数估计：题型生成器 */
import { makeRnd } from '../rng.js'
import { Frac } from '../mathutil.js'

const num = (key, label, f, ph = '可填分数或小数', tol = 1e-4) =>
  ({ key, label, kind: 'num', value: typeof f === 'number' ? f : f.num, tol, ph })

/* ---------- 矩估计 ---------- */
function mome(rnd) {
  const kind = rnd.pick(['poisson', 'unif', 'exp'])
  if (kind === 'poisson') {
    const data = Array.from({ length: 4 }, () => rnd.int(0, 6))
    const mean = new Frac(data.reduce((s, x) => s + x, 0), 4)
    const html = `<p>设 $X\\sim P(\\lambda)$（[[t:poisson|泊松分布]]），$\\lambda$ 未知。观测得样本值：<b>$${data.join(',\\;')}$</b>。用[[t:moment-estimation|矩估计]]求 $\\lambda$ 的估计量 $\\hat\\lambda$。</p>`
    const fields = [num('p1', 'λ̂', mean)]
    const hints = ['泊松分布 E(X)=λ；矩估计令总体一阶原点矩 = 样本均值。', 'λ̂ = x̄。']
    const steps = [
      `<p>总体矩：$E(X)=\\lambda$。令它等于样本一阶矩：$\\lambda=\\bar{x}$。</p>`,
      `<p>$\\hat\\lambda=\\bar{x}=\\frac{${data.join('+')}}{4}=\\frac{${data.reduce((s, x) => s + x, 0)}}{4}=${mean}=${mean.num.toFixed(2)}$。</p>`,
      `<p>要点：矩估计三步——写出 E(X;θ) → 令 = x̄ → 解出 θ̂。</p>`,
    ]
    return { html, fields, hints, steps }
  }
  if (kind === 'unif') {
    const data = Array.from({ length: 4 }, () => (rnd.int(10, 40) / 10))
    const mean = data.reduce((s, x) => s + x, 0) / 4
    const theta = 2 * mean
    const html = `<p>设 $X\\sim U(0,\\theta)$（[[t:uniform-dist|均匀分布]]），$\\theta$ 未知。样本值：<b>$${data.join(',\\;')}$</b>。用矩估计求 $\\theta$ 的估计 $\\hat\\theta$。</p>`
    const fields = [{ key: 'p1', label: 'θ̂', kind: 'num', value: theta, tol: 5e-4, ph: '保留三位小数' }]
    const hints = ['U(0,θ) 的期望是 θ/2。', '令 θ/2 = x̄，解出 θ̂ = 2x̄。']
    const steps = [
      `<p>总体矩：$E(X)=\\theta/2$。令 $\\theta/2=\\bar{x}$：</p>`,
      `<p>$\\bar{x}=\\frac{${data.join('+')}}{4}=${mean.toFixed(2)}$，$\\hat\\theta=2\\times${mean.toFixed(2)}=${theta.toFixed(2)}$。</p>`,
      `<p>对比：这个分布的 MLE 是最大观测值（第 7 章另一题型）——两种方法答案不同，都是无偏性讨论的好素材。</p>`,
    ]
    return { html, fields, hints, steps }
  }
  const data = Array.from({ length: 4 }, () => (rnd.int(5, 40) / 10))
  const mean = data.reduce((s, x) => s + x, 0) / 4
  const lam = 1 / mean
  const html = `<p>设 $X$ 服从[[t:exponential-dist|指数分布]]，密度 $f(x;\\lambda)=\\lambda e^{-\\lambda x}$（$x\\geq0$），$\\lambda$ 未知。样本值：<b>$${data.join(',\\;')}$</b>。用矩估计求 $\\hat\\lambda$。</p>`
  const fields = [{ key: 'p1', label: 'λ̂', kind: 'num', value: lam, tol: 5e-4, ph: '保留三位小数' }]
  const hints = ['指数分布 E(X)=1/λ。', '令 1/λ = x̄ → λ̂ = 1/x̄。']
  const steps = [
    `<p>总体矩：$E(X)=1/\\lambda$。令 $1/\\lambda=\\bar{x}$：</p>`,
    `<p>$\\bar{x}=\\frac{${data.join('+')}}{4}=${mean.toFixed(2)}$，$\\hat\\lambda=1/${mean.toFixed(2)}\\approx${lam.toFixed(3)}$。</p>`,
    `<p>要点：参数出现在分母（1/λ）时，矩估计就是取个倒数。</p>`,
  ]
  return { html, fields, hints, steps }
}

/* ---------- 最大似然估计 ---------- */
function mle(rnd) {
  const kind = rnd.pick(['unif', 'poisson'])
  if (kind === 'unif') {
    const data = Array.from({ length: 4 }, () => (rnd.int(10, 45) / 10))
    const mx = Math.max(...data)
    const html = `<p>设 $X\\sim U(0,\\theta)$，$\\theta$ 未知。样本值：<b>$${data.join(',\\;')}$</b>。用[[t:mle|最大似然估计]]求 $\\hat\\theta$。</p>`
    const fields = [{ key: 'p1', label: 'θ̂', kind: 'num', value: mx, tol: 5e-4, ph: '保留一位小数' }]
    const hints = [
      '写出 L(θ)=∏ 1/θ · 1[所有 xᵢ≤θ]。',
      'θ 越小 L 越大，但 θ 不能小于任何一个观测值。',
    ]
    const steps = [
      `<p>似然函数 $L(\\theta)=\\frac{1}{\\theta^n}$（要求 $\\theta\\geq\\max x_i$）：$\\theta$ 越小 $L$ 越大。</p>`,
      `<p>故 $\\hat\\theta=\\max_i x_i=\\max(${data.join(', ')})=${mx}$（对边界型参数，导数法失效，直接取边界）。</p>`,
      `<p>要点：均匀分布是"lnL 求导失效"的经典考点——最大似然=最大观测。</p>`,
    ]
    return { html, fields, hints, steps }
  }
  const data = Array.from({ length: 4 }, () => rnd.int(0, 6))
  const mean = new Frac(data.reduce((s, x) => s + x, 0), 4)
  const html = `<p>设 $X\\sim P(\\lambda)$，样本值：<b>$${data.join(',\\;')}$</b>。用最大似然估计求 $\\hat\\lambda$。</p>`
  const fields = [num('p1', 'λ̂', mean)]
  const hints = ['lnL = (Σxᵢ)lnλ − nλ − Σln(xᵢ!)，对 λ 求导。', '驻点 lnλ = x̄/n？ 注意 n 个观测均值就是 x̄。']
  const steps = [
    `<p>$\\ln L=\\left(\\sum x_i\\right)\\ln\\lambda-n\\lambda-\\sum\\ln(x_i!)$。</p>`,
    `<p>令 $\\frac{d\\ln L}{d\\lambda}=\\frac{\\sum x_i}{\\lambda}-n=0\\Rightarrow\\hat\\lambda=\\bar{x}$。</p>`,
    `<p>$\\hat\\lambda=\\frac{${data.join('+')}}{4}=${mean}=${mean.num.toFixed(2)}$——与矩估计一致。</p>`,
    `<p>要点：泊松 / 指数 / 正态的 MLE 都能用求导得到；均匀分布是例外。</p>`,
  ]
  return { html, fields, hints, steps }
}

/* ---------- 置信区间（σ 已知） ---------- */
function ci(rnd) {
  const n = rnd.pick([16, 25, 36])
  const sigma = rnd.pick([1, 2])
  const xbar = rnd.int(40, 60)
  const margin = 1.96 * sigma / Math.sqrt(n)
  const lo = xbar - margin
  const hi = xbar + margin
  const html = `<p>总体 $X\\sim N(\\mu,\\sigma^2)$，$\\sigma=${sigma}$ <b>已知</b>；样本量 $n=${n}$，样本均值 $\\bar{x}=${xbar}$。求 $\\mu$ 的置信度 $95\\%$ 的[[t:confidence-interval|置信区间]]。</p>
<p class="cram-note">$\\sigma$ 已知用 $Z$ 区间：$\\bar{x}\\pm z_{0.025}\\cdot\\dfrac{\\sigma}{\\sqrt{n}}$，其中 $z_{0.025}=1.96$。区间端点保留三位小数。</p>`
  const fields = [
    { key: 'p1', label: '区间下限', kind: 'num', value: lo, tol: 5e-4, ph: '保留三位小数' },
    { key: 'p2', label: '区间上限', kind: 'num', value: hi, tol: 5e-4, ph: '保留三位小数' },
  ]
  const hints = [
    '先算标准误差 σ/√n。',
    '误差幅度 = 1.96 × σ/√n。',
    '区间 = x̄ ± 误差幅度（下限减、上限加）。',
  ]
  const steps = [
    `<p>标准误差 $\\frac{\\sigma}{\\sqrt{n}}=\\frac{${sigma}}{\\sqrt{${n}}}=${(sigma / Math.sqrt(n)).toFixed(4)}$。</p>`,
    `<p>误差幅度 $=1.96\\times${(sigma / Math.sqrt(n)).toFixed(4)}=${margin.toFixed(4)}$。</p>`,
    `<p>区间 $=(${xbar})\\pm${margin.toFixed(4)}=(${lo.toFixed(3)},\\;${hi.toFixed(3)})$。</p>`,
    `<p>要点：σ 未知时才换 t 区间（$t_{0.025}(n-1)$ 替换 1.96）——这是两种区间混用的最高频错法。</p>`,
  ]
  return { html, fields, hints, steps }
}

/* ---------- 概念判断 ---------- */
const TF_POOL = [
  { s: '矩估计一定等于最大似然估计。', ok: false, why: 'U(0,θ)：矩估计 2x̄ vs MLE 最大观测——常不一致。' },
  { s: '无偏估计的含义是 E(θ̂)=θ。', ok: true, why: '估计量的期望恰好等于真值。' },
  { s: '两个无偏估计中，方差小者更有效。', ok: true, why: '有效性的定义。' },
  { s: '样本方差 S²（除以 n−1）是 σ² 的无偏估计。', ok: true, why: 'E(S²)=σ²。' },
  { s: '置信度越高（1−α 越大），同等条件下置信区间越短。', ok: false, why: '恰恰相反：更可靠要靠更宽的区间来换。' },
  { s: '置信区间是随机区间，样本不同区间就不同。', ok: true, why: '随机的是区间；θ 是固定但未知的。' },
  { s: 'σ 未知时估计 μ 应使用 t 分布而不是标准正态。', ok: true, why: '用 S 替代 σ 后统计量服从 t(n−1)。' },
]
function tf(rnd) {
  const picks = rnd.shuffle(TF_POOL).slice(0, 5)
  const lis = picks.map((p, i) => `<li>${i + 1}. ${p.s}</li>`).join('')
  const fields = picks.map((p, i) =>
    ({ key: 'f' + (i + 1), label: `第 ${i + 1} 句`, kind: 'choice', value: p.ok ? '对' : '错', choices: ['对', '错'] }))
  return {
    html: `<p>判断下列 $5$ 个说法是否正确（对 / 错）：</p><ol>${lis}</ol>`,
    fields,
    hints: ['矩估计 ≠ MLE（均匀分布反例）。', '无偏=期望对，有效=方差小。', '置信度与区间长度是一对权衡。'],
    steps: picks.map((p, i) => `<p><b>第 ${i + 1} 句（${p.ok ? '对' : '错'}）</b>：${p.why}</p>`),
  }
}

export const CH7_TYPES = [
  { id: 'c7-mome', ch: 7, name: '矩估计', desc: '泊松 / 均匀 / 指数三种分布的矩估计。', exam: false, gen: mome },
  { id: 'c7-mle', ch: 7, name: '最大似然估计', desc: '均匀（边界型）与泊松（求导型）。', exam: false, gen: mle },
  { id: 'c7-ci', ch: 7, name: '置信区间（σ 已知）', desc: 'Z 区间：x̄ ± 1.96·σ/√n。', exam: true, gen: ci },
  { id: 'c7-tf', ch: 7, name: '概念判断（5 题一组）', desc: '点估计标准与区间估计概念。', exam: false, gen: tf },
]

export function genCh7(typeId, seed) {
  const t = CH7_TYPES.find(x => x.id === typeId)
  return t.gen(makeRnd(seed))
}
