/* ch2.js — 第2章 随机变量及其概率分布：题型生成器 */
import { makeRnd } from '../rng.js'
import { Frac, phi, phiTableHtml, fmt } from '../mathutil.js'

const num = (key, label, f, ph = '可填分数（如 3/10）或小数', tol = 1e-4) =>
  ({ key, label, kind: 'num', value: f.num, tol, ph })

/* ---------- 离散分布列：缺参数 + E + D ---------- */
function pmf(rnd) {
  const xs = rnd.pick([[0, 1, 2, 3], [-1, 0, 1, 2]])
  const miss = rnd.int(0, 3)
  const base = rnd.pick([[2, 3, 1, 1], [1, 2, 3, 1], [3, 1, 2, 1]])  // 权重 → /10
  const ps = base.map(w => new Frac(w, 10))
  const missTrue = new Frac(10 - base.reduce((s, w, i) => (i === miss ? s : s + w), 0), 10)
  const E = xs.reduce((acc, x, i) => acc.add(new Frac(x).mul(i === miss ? missTrue : ps[i])), new Frac(0))
  const E2 = xs.reduce((acc, x, i) => acc.add(new Frac(x * x).mul(i === miss ? missTrue : ps[i])), new Frac(0))
  const D = E2.sub(E.mul(E))
  const rows = xs.map((x, i) =>
    `<td>$${x}$</td><td>${i === miss ? '<b class="cram-blank">?</b>' : ps[i].toString()}</td>`).join('')
  const html = `<p>离散随机变量 $X$ 的[[t:pmf|分布列]]如下（其中一个概率缺失）：</p>
<table class="cram-mtable"><tr><th>$X$</th><th>$P$</th></tr><tr>${rows}</tr></table>
<p>求：缺失的概率、$E(X)$ 与 $D(X)$（$D(X)=E(X^2)-E^2(X)$）。</p>`
  const fields = [
    num('p1', '缺失的概率', missTrue),
    num('p2', 'E(X)', E),
    num('p3', 'D(X)', D),
  ]
  const hints = [
    '分布列的归一化条件：全部概率之和为 1，缺失值 = 1 − 其余之和。',
    'E(X)=Σxₖpₖ 逐项加权。',
    '方差别用定义式硬算：D=E(X²)−E²(X) 一步到位。',
  ]
  const steps = [
    `<p>归一化：缺失概率 $=1-(${ps.filter((_, i) => i !== miss).map(p => p.toString()).join('+')})=${missTrue}$。</p>`,
    `<p>$E(X)=${xs.map((x, i) => `${x}\\times${(i === miss ? missTrue : ps[i]).toString()}`).join('+')}=${E}=${E.num.toFixed(3)}$。</p>`,
    `<p>$E(X^2)=${xs.map((x, i) => `${x}^2\\times${(i === miss ? missTrue : ps[i]).toString()}`).join('+')}=${E2}$。</p>`,
    `<p>$D(X)=E(X^2)-E^2(X)=${E2}-${E.mul(E)}=${D}$≈${D.num.toFixed(4)}。</p>`,
  ]
  return { html, fields, hints, steps }
}

/* ---------- 二项分布 ---------- */
function binom(rnd) {
  const n = rnd.int(8, 12)
  const p = rnd.pick([0.2, 0.25, 0.3, 0.4, 0.5])
  const q = 1 - p
  const k = rnd.int(2, Math.min(5, n - 1))
  let pdf = 0
  let cn = 1
  for (let i = 1; i <= k; i++) cn = cn * (n - k + i) / i
  pdf = cn * Math.pow(p, k) * Math.pow(q, n - k)
  const pAtLeast = 1 - Math.pow(q, n)
  const html = `<p>某射手每次命中率为 $${p}$，独立射击 $${n}$ 次。设命中次数为 $X$（$X\\sim B(${n},${p})$，[[t:binomial|二项分布]]）。求：</p>
<ol><li>$P(X=${k})$（保留四位小数）；</li><li>$P(X\\geq 1)$（保留四位小数）。</li></ol>`
  const fields = [
    { key: 'p1', label: `P(X=${k})`, kind: 'num', value: pdf, tol: 5e-5, ph: '保留四位小数' },
    { key: 'p2', label: 'P(X≥1)', kind: 'num', value: pAtLeast, tol: 5e-5, ph: '保留四位小数' },
  ]
  const hints = [
    `P(X=k)=C(${n},${k})·p^${k}·(1−p)^${n - k}，先把 C 算出来。`,
    '「至少命中一次」= 1 − 全不中 = 1 − (1−p)ⁿ。',
  ]
  const steps = [
    `<p>（1）$P(X=${k})=C(${n},${k})\\times ${p}^{${k}}\\times ${q}^{${n - k}}\\approx${pdf.toFixed(4)}$。</p>`,
    `<p>（2）$P(X\\geq1)=1-(1-${p})^{${n}}\\approx${pAtLeast.toFixed(4)}$。</p>`,
    `<p>要点：n 重[[t:bernoulli|伯努利试验]]计数用二项公式；「至少一次」永远转对立。</p>`,
  ]
  return { html, fields, hints, steps }
}

/* ---------- 泊松分布 ---------- */
function poisson(rnd) {
  const lam = rnd.pick([1, 1.5, 2, 2.5, 3])
  const eL = Math.exp(-lam)
  const p1 = lam * eL
  const pGe2 = 1 - eL * (1 + lam)
  const html = `<p>某网站单位时间内的点击次数 $X\\sim P(\\lambda)$（[[t:poisson|泊松分布]]），$\\lambda=${lam}$，且已知 $e^{-${lam}}\\approx${eL.toFixed(4)}$。求：</p>
<ol><li>$P(X=1)$；</li><li>$P(X\\geq 2)$（均用题面给的近似值计算，保留三位小数）。</li></ol>`
  const fields = [
    { key: 'p1', label: 'P(X=1)', kind: 'num', value: p1, tol: 1e-3, ph: '保留三位小数' },
    { key: 'p2', label: 'P(X≥2)', kind: 'num', value: pGe2, tol: 1e-3, ph: '保留三位小数' },
  ]
  const hints = [
    'P(X=k)=λᵏe^{−λ}/k!：k=1 时就是 λ·e^{−λ}。',
    'P(X≥2)=1−P(X=0)−P(X=1)=1−e^{−λ}(1+λ)。',
  ]
  const steps = [
    `<p>（1）$P(X=1)=\\lambda e^{-\\lambda}=${lam}\\times${eL.toFixed(4)}\\approx${p1.toFixed(3)}$。</p>`,
    `<p>（2）$P(X\\geq2)=1-e^{-\\lambda}(1+\\lambda)=1-${eL.toFixed(4)}\\times${1 + lam}\\approx${pGe2.toFixed(3)}$。</p>`,
    `<p>要点：泊松分布任意前几项的概率都能由 $e^{-\\lambda}$ 逐项推出，考试常给 $e^{-\\lambda}$ 数值。</p>`,
  ]
  return { html, fields, hints, steps }
}

/* ---------- 正态标准化 ---------- */
function normal(rnd) {
  const mu = rnd.int(-2, 3)
  const sigma = rnd.pick([2, 3, 4])
  const z1 = rnd.pick([-2, -1.5, -1, -0.5, 0.5, 1, 1.5, 2])
  const x1 = mu + z1 * sigma
  const z2 = rnd.pick([-1.5, -1, -0.5])
  const z3 = rnd.pick([1, 1.5, 2])
  const p1 = phi(z1)
  const p2 = phi(z3) - phi(z2)
  const html = `<p>设 $X\\sim N(${mu},\\;${sigma}^2)$（[[t:normal-dist|正态分布]]）。利用 [[t:standardization|标准化]] $Z=\\dfrac{X-\\mu}{\\sigma}\\sim N(0,1)$，查下面的小表求：</p>
<ol><li>$P(X\\leq ${x1})$；</li><li>$P(${mu + z2 * sigma}<X\\leq ${mu + z3 * sigma})$。</li></ol>
${phiTableHtml([z1, z2, z3])}
<p class="cram-note">答案保留四位小数；Φ(−z)=1−Φ(z)。</p>`
  const fields = [
    { key: 'p1', label: `P(X≤${x1})`, kind: 'num', value: p1, tol: 1e-4, ph: '保留四位小数' },
    { key: 'p2', label: '区间概率', kind: 'num', value: p2, tol: 1e-4, ph: '保留四位小数' },
  ]
  const hints = [
    `标准化：P(X≤${x1})=Φ(((${x1}−${mu})/${sigma})=Φ(${z1})。`,
    '负 z 值用对称性 Φ(−z)=1−Φ(z) 转正。',
    '区间概率 = Φ(右端点) − Φ(左端点)（标准化后）。',
  ]
  const steps = [
    `<p>（1）$P(X\\leq${x1})=\\Phi\\!\\left(\\frac{${x1}-(${mu})}{${sigma}}\\right)=\\Phi(${z1})\\approx${p1.toFixed(4)}$。</p>`,
    `<p>（2）$P=\\Phi(${z3})-\\Phi(${z2})=\\Phi(${z3})-(1-\\Phi(${-z2}))\\approx${p2.toFixed(4)}$。</p>`,
    `<p>要点：一切正态概率 = 标准化后查表再相减；负值靠对称性。</p>`,
  ]
  return { html, fields, hints, steps }
}

/* ---------- 连续型：密度求参数 / 区间概率 / 期望 ---------- */
function cont(rnd) {
  const a = rnd.pick([2, 3])
  const power = rnd.pick([1, 2])
  const den = Math.pow(a, power + 1)
  const c = new Frac(power + 1, den)                       // ∫₀ᵃ c x^p = 1 → c=(p+1)/a^{p+1}
  // P(X>a/2) = ∫_{a/2}^{a} c x^p dx = (a^{p+1} − (a/2)^{p+1}) / a^{p+1}
  const num2 = den - Math.pow(a / 2, power + 1)
  const pUp = new Frac(Math.round(num2 * 1000), Math.round(den * 1000))
  // E(X) = c·a^{p+2}/(p+2) = (p+1)a/(p+2)
  const E = new Frac((power + 1) * a, power + 2)
  const html = `<p>连续型随机变量 $X$ 的[[t:pdf|密度函数]]为 $f(x)=c\\,x^{${power === 1 ? '' : power}}$（$0\\leq x\\leq ${a}$），其他处为 $0$。求：</p>
<ol><li>常数 $c$；</li><li>$P(X>\\tfrac{${a}}{2})$；</li><li>$E(X)$。</li></ol>`
  const fields = [
    num('p1', 'c', c),
    num('p2', `P(X>${a}/2)`, pUp),
    num('p3', 'E(X)', E),
  ]
  const hints = [
    '密度归一化：∫₀ᵃ c·x^p dx = 1，解出 c。',
    '区间概率直接积分；也可以先写分布函数 F(x)。',
    'E(X)=∫x·f(x)dx，代入 f 后是幂函数积分。',
  ]
  const steps = [
    `<p>（1）$\\int_0^{${a}}c\\,x^{${power}}dx=c\\cdot\\frac{${a}^{${power + 1}}}{${power + 1}}=1\\;\\Rightarrow\\;c=\\frac{${power + 1}}{${den}}=${c}$。</p>`,
    `<p>（2）$P(X>\\tfrac{${a}}{2})=\\int_{${a}/2}^{${a}}c\\,x^{${power}}dx=\\frac{${a}^{${power + 1}}-(${a}/2)^{${power + 1}}}{${a}^{${power + 1}}}=${pUp}$≈${pUp.num.toFixed(4)}。</p>`,
    `<p>（3）$E(X)=\\int_0^{${a}}x\\cdot c\\,x^{${power}}dx=c\\cdot\\frac{${a}^{${power + 2}}}{${power + 2}}=${E}$=${E.num.toFixed(3)}。</p>`,
    `<p>要点：连续型的三件套（归一化→区间概率→期望）全是幂函数积分，先立 c 再谈其他。</p>`,
  ]
  return { html, fields, hints, steps }
}

/* ---------- 概念判断 ---------- */
const TF_POOL = [
  { s: '连续型随机变量取任一指定值的概率为 0。', ok: true, why: 'P(X=a)=∫ₐᵃ f dx=0；故连续型用 P(a<X≤b) 描述。' },
  { s: '分布函数 F(x)=P(X<x)。', ok: false, why: '定义是 F(x)=P(X≤x)，右连续。' },
  { s: 'F(x) 单调不减，且 F(+∞)=1。', ok: true, why: '分布函数三条基本性质之一。' },
  { s: '二项分布 B(n,p) 当 n 很大、p 很小时可用泊松分布近似（λ=np）。', ok: true, why: '泊松定理。' },
  { s: '泊松分布的期望与方差不相等。', ok: false, why: 'P(λ) 的 E=D=λ。' },
  { s: '指数分布具有无记忆性。', ok: true, why: 'P(X>s+t|X>s)=P(X>t)。' },
  { s: '均匀分布 U(a,b) 的密度在 [a,b] 外也为正。', ok: false, why: '区间外密度为 0。' },
  { s: 'X~N(μ,σ²) 时 P(X=μ)=1/2。', ok: false, why: '连续型单点概率为 0；只是密度在 μ 处最大。' },
  { s: 'Φ(−z)=1−Φ(z)。', ok: true, why: '标准正态密度关于 0 对称。' },
  { s: '任给函数 f≥0 都可以作为某个随机变量的密度。', ok: false, why: '还须全轴积分等于 1。' },
]
function tf(rnd) {
  const picks = rnd.shuffle(TF_POOL).slice(0, 5)
  const lis = picks.map((p, i) => `<li>${i + 1}. ${p.s}</li>`).join('')
  const fields = picks.map((p, i) =>
    ({ key: 'f' + (i + 1), label: `第 ${i + 1} 句`, kind: 'choice', value: p.ok ? '对' : '错', choices: ['对', '错'] }))
  return {
    html: `<p>判断下列 $5$ 个说法是否正确（对 / 错）：</p><ol>${lis}</ol>`,
    fields,
    hints: ['分布函数是 P(X≤x) 且右连续。', '连续型单点概率恒为 0。', '泊松分布 E=D=λ。'],
    steps: picks.map((p, i) => `<p><b>第 ${i + 1} 句（${p.ok ? '对' : '错'}）</b>：${p.why}</p>`),
  }
}

export const CH2_TYPES = [
  { id: 'c2-pmf', ch: 2, name: '分布列 · 缺参数 + E + D', desc: '补全分布列，算期望方差。', exam: false, gen: pmf },
  { id: 'c2-binom', ch: 2, name: '二项分布', desc: 'n 重伯努利：指定次命中概率 + 至少一次。', exam: true, gen: binom },
  { id: 'c2-poisson', ch: 2, name: '泊松分布', desc: '给 e^{-λ} 求 P(X=1) 与 P(X≥2)。', exam: false, gen: poisson },
  { id: 'c2-normal', ch: 2, name: '正态标准化查表', desc: 'N(μ,σ²) → N(0,1)，查 Φ 表算两点概率。', exam: true, gen: normal },
  { id: 'c2-cont', ch: 2, name: '连续型密度三件套', desc: '求 c、区间概率与期望（幂函数密度）。', exam: false, gen: cont },
  { id: 'c2-tf', ch: 2, name: '概念判断（5 题一组）', desc: '分布函数 / 常见分布性质辨析。', exam: false, gen: tf },
]

export function genCh2(typeId, seed) {
  const t = CH2_TYPES.find(x => x.id === typeId)
  return t.gen(makeRnd(seed))
}
