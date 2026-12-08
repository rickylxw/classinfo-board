/* ch4.js — 第4章 随机变量的数字特征：题型生成器 */
import { makeRnd } from '../rng.js'
import { Frac } from '../mathutil.js'

const num = (key, label, f, ph = '可填分数（如 3/10）或小数', tol = 1e-4) =>
  ({ key, label, kind: 'num', value: f.num, tol, ph })

/* ---------- E / E(X²) / D 三连算 ---------- */
function ed(rnd) {
  const xs = rnd.pick([[-2, -1, 0, 1], [0, 1, 2, 3], [-1, 1, 2, 3]])
  const ws = rnd.pick([[1, 2, 3, 4], [2, 2, 3, 3], [1, 3, 2, 4]])
  const ps = ws.map(w => new Frac(w, 10))
  const E = xs.reduce((acc, x, i) => acc.add(new Frac(x).mul(ps[i])), new Frac(0))
  const E2 = xs.reduce((acc, x, i) => acc.add(new Frac(x * x).mul(ps[i])), new Frac(0))
  const D = E2.sub(E.mul(E))
  const rows = xs.map((x, i) => `<td>$${x}$</td><td>${ps[i].toString()}</td>`).join('')
  const html = `<p>离散随机变量 $X$ 的分布列如下：</p>
<table class="cram-mtable"><tr><th>$X$</th><th>$P$</th></tr><tr>${rows}</tr></table>
<p>求 $E(X)$、$E(X^2)$ 与 $D(X)$。</p>`
  const fields = [num('p1', 'E(X)', E), num('p2', 'E(X²)', E2), num('p3', 'D(X)', D)]
  const hints = [
    'E(X)=Σxₖpₖ。',
    'E(X²) 不是 E(X) 的平方：逐项加 x²·p。',
    'D(X)=E(X²)−E²(X)。',
  ]
  const steps = [
    `<p>$E(X)=${xs.map((x, i) => `${x}\\times${ps[i]}`).join('+')}=${E}=${E.num.toFixed(2)}$。</p>`,
    `<p>$E(X^2)=${xs.map((x, i) => `${x}^2\\times${ps[i]}`).join('+')}=${E2}$。</p>`,
    `<p>$D(X)=${E2}-(${E})^2=${D}$≈${D.num.toFixed(4)}。</p>`,
    `<p>自查：分布列之和 =${ps.map(p => p.toString()).join('+')}=1 ✓</p>`,
  ]
  return { html, fields, hints, steps }
}

/* ---------- 期望方差的线性性质 ---------- */
function linear(rnd) {
  const e1 = rnd.int(2, 5)
  const d1 = rnd.int(1, 4)
  const e2 = rnd.int(2, 6)
  const d2 = rnd.int(1, 4)
  const a = rnd.pick([2, 3])
  const b = rnd.pick([-2, -1, 1, 2])
  const html = `<p>已知 $E(X)=${e1}$，$D(X)=${d1}$；$Y$ 与 $X$ [[t:independence|相互独立]]，$E(Y)=${e2}$，$D(Y)=${d2}$。利用期望与方差的[[t:expectation|线性性质]]求：</p>
<ol><li>$E(${a}X${b >= 0 ? '+' : ''}${b})$；</li><li>$D(${a}X${b >= 0 ? '+' : ''}${b})$；</li><li>$E(X+Y)$；</li><li>$D(X+Y)$。</li></ol>`
  const fields = [
    { key: 'p1', label: `E(${a}X${b >= 0 ? '+' : ''}${b})`, kind: 'num', value: a * e1 + b, tol: 1e-9, ph: '整数或小数' },
    { key: 'p2', label: `D(${a}X${b >= 0 ? '+' : ''}${b})`, kind: 'num', value: a * a * d1, tol: 1e-9, ph: '整数或小数' },
    { key: 'p3', label: 'E(X+Y)', kind: 'num', value: e1 + e2, tol: 1e-9, ph: '整数或小数' },
    { key: 'p4', label: 'D(X+Y)', kind: 'num', value: d1 + d2, tol: 1e-9, ph: '整数或小数' },
  ]
  const hints = [
    'E(aX+b)=aE(X)+b——常数直接加减。',
    'D(aX+b)=a²D(X)——常数 b 不影响波动，a 要平方。',
    '独立（或不独立也一样）时 E(X+Y)=EX+EY。',
    'D(X+Y)=DX+DY 的前提是独立——题目已给。',
  ]
  const steps = [
    `<p>（1）$E(${a}X${b >= 0 ? '+' : ''}${b})=${a}\\times${e1}${b >= 0 ? '+' : ''}${b}=${a * e1 + b}$。</p>`,
    `<p>（2）$D(${a}X${b >= 0 ? '+' : ''}${b})=${a}^2\\times${d1}=${a * a * d1}$（注意 $b$ 消失、$a$ 平方）。</p>`,
    `<p>（3）$E(X+Y)=${e1}+${e2}=${e1 + e2}$。</p>`,
    `<p>（4）$D(X+Y)=D(X)+D(Y)=${d1}+${d2}=${d1 + d2}$（独立性是使用条件）。</p>`,
    `<p>要点：方差没有"减"的问题——$D(X-Y)=DX+DY$ 也成立（独立时），符号在协方差项里抵消。</p>`,
  ]
  return { html, fields, hints, steps }
}

/* ---------- 协方差与相关系数 ---------- */
function cov(rnd) {
  const ex = rnd.pick([1, 2])
  const ey = rnd.pick([2, 3])
  const dx = rnd.pick([1, 4])       // σx = 1 或 2
  const dy = rnd.pick([4, 9])       // σy = 2 或 3
  const covTarget = rnd.pick([1, 2, -1, -2, 3, -3])
  const exy = ex * ey + covTarget
  const sx = Math.sqrt(dx)
  const sy = Math.sqrt(dy)
  const rho = new Frac(covTarget, sx * sy)
  const html = `<p>已知 $E(X)=${ex}$，$E(Y)=${ey}$，$D(X)=${dx}$，$D(Y)=${dy}$，$E(XY)=${exy}$。求：</p>
<ol><li>[[t:covariance|协方差]] $\\mathrm{Cov}(X,Y)$；</li>
<li>[[t:correlation-coefficient|相关系数]] $\\rho_{XY}$（保留四位小数）。</li></ol>`
  const fields = [
    { key: 'p1', label: 'Cov(X,Y)', kind: 'num', value: covTarget, tol: 1e-9, ph: '整数或小数' },
    { key: 'p2', label: 'ρ(X,Y)', kind: 'num', value: rho.num, tol: 1e-4, ph: '保留四位小数' },
  ]
  const hints = [
    'Cov(X,Y)=E(XY)−E(X)E(Y)。',
    'ρ = Cov ÷ (√D(X)·√D(Y))。',
    '自查：|ρ| ≤ 1。',
  ]
  const steps = [
    `<p>（1）$\\mathrm{Cov}(X,Y)=${exy}-${ex}\\times${ey}=${covTarget}$。</p>`,
    `<p>（2）$\\sigma_X=\\sqrt{${dx}}=${sx}$，$\\sigma_Y=\\sqrt{${dy}}=${sy}$，$\\rho=\\frac{${covTarget}}{${sx}\\times${sy}}=${rho}$≈${rho.num.toFixed(4)}。</p>`,
    `<p>要点：协方差带量纲，相关系数把它标准化到 $[-1,1]$。</p>`,
  ]
  return { html, fields, hints, steps }
}

/* ---------- 常见分布 E·D 速查 ---------- */
function known(rnd) {
  const items = [
    { d: 'X~B(10,\\;0.3)', e: 3, v: 2.1, why: 'B(n,p)：E=np=3，D=np(1−p)=10×0.3×0.7=2.1' },
    { d: 'X~P(2)', e: 2, v: 2, why: 'P(λ)：E=D=λ=2' },
    { d: 'X~U(1,\\;5)', e: new Frac(3), v: new Frac(4, 3), why: 'U(a,b)：E=(a+b)/2=3，D=(b−a)²/12=16/12=4/3' },
    { d: 'X~E(2)\\;(f(x)=2e^{-2x})', e: new Frac(1, 2), v: new Frac(1, 4), why: 'E(θ)：E=1/θ=1/2，D=1/θ²=1/4' },
    { d: 'X~N(-1,\\;4)', e: -1, v: 4, why: 'N(μ,σ²)：E=μ=−1，D=σ²=4' },
    { d: 'X~N(3,\\;0.25)', e: 3, v: new Frac(1, 4), why: '注意第二个参数是方差 σ²=0.25' },
  ]
  const it = rnd.pick(items)
  const fe = typeof it.e === 'number' ? { num: it.e, toString: () => String(it.e) } : it.e
  const fv = typeof it.v === 'number' ? { num: it.v, toString: () => String(it.v) } : it.v
  const html = `<p>直接写出下列分布的期望与方差（[[t:expectation|常见分布 E·D 速查]]）：</p>
<p>$${it.d}$</p>`
  const fields = [
    { key: 'p1', label: 'E(X)', kind: 'num', value: fe.num, tol: 1e-4, ph: '可填分数或小数' },
    { key: 'p2', label: 'D(X)', kind: 'num', value: fv.num, tol: 1e-4, ph: '可填分数或小数' },
  ]
  const hints = ['先把分布的参数名对上号：B 的 n、p；N 的第二个参数是方差不是标准差。', 'U(a,b)：E=(a+b)/2，D=(b−a)²/12。', '指数 E(θ)：E=1/θ，D=1/θ²。']
  const steps = [`<p>${it.why}</p>`, `<p>这张表建议背熟——填空题最爱直接考。</p>`]
  return { html, fields, hints, steps }
}

/* ---------- 概念判断 ---------- */
const TF_POOL = [
  { s: '对任意随机变量都有 D(X)≥0。', ok: true, why: '方差是平方的期望，非负。' },
  { s: 'E(aX+b)=aE(X)+b 对任意常数成立，不需要独立性。', ok: true, why: '期望的线性性。' },
  { s: 'D(aX+b)=aD(X)+b。', ok: false, why: '正确的是 a²D(X)，且常数 b 被吸收。' },
  { s: 'E(XY)=E(X)E(Y) 成立的前提是 X 与 Y 独立。', ok: true, why: '一般情形不成立（不相关只是 E(XY)=EX·EY 这一条）。' },
  { s: 'X 与 Y 独立时 D(X−Y)=D(X)−D(Y)。', ok: false, why: '是 D(X)+D(Y)；波动只会叠加，不会抵消。' },
  { s: 'ρ=0 说明 X 与 Y 相互独立。', ok: false, why: '不相关 ⇏ 独立（如 Y=X² 的例子）。' },
  { s: '|ρ|=1 时 X 与 Y 之间以概率 1 存在线性关系。', ok: true, why: '相关系数的极端取值定理。' },
  { s: 'Cov(X,X)=D(X)。', ok: true, why: '代入定义即得。' },
]
function tf(rnd) {
  const picks = rnd.shuffle(TF_POOL).slice(0, 5)
  const lis = picks.map((p, i) => `<li>${i + 1}. ${p.s}</li>`).join('')
  const fields = picks.map((p, i) =>
    ({ key: 'f' + (i + 1), label: `第 ${i + 1} 句`, kind: 'choice', value: p.ok ? '对' : '错', choices: ['对', '错'] }))
  return {
    html: `<p>判断下列 $5$ 个说法是否正确（对 / 错）：</p><ol>${lis}</ol>`,
    fields,
    hints: ['线性性 E(aX+b) 无条件成立，方差 D(aX+b)=a²D(X)。', '独立 ⇒ 不相关，反之不然。', 'D(X−Y)=DX+DY（独立时）。'],
    steps: picks.map((p, i) => `<p><b>第 ${i + 1} 句（${p.ok ? '对' : '错'}）</b>：${p.why}</p>`),
  }
}

export const CH4_TYPES = [
  { id: 'c4-ed', ch: 4, name: 'E · E(X²) · D 三连算', desc: '离散表加权平均 + 公式法算方差。', exam: true, gen: ed },
  { id: 'c4-linear', ch: 4, name: '线性性质四连', desc: 'E/D 的 aX+b 与独立和的性质。', exam: false, gen: linear },
  { id: 'c4-cov', ch: 4, name: '协方差与相关系数', desc: 'Cov 定义式 + ρ 标准化。', exam: false, gen: cov },
  { id: 'c4-known', ch: 4, name: '常见分布 E·D 速查', desc: '二项/泊松/均匀/指数/正态对照表。', exam: false, gen: known },
  { id: 'c4-tf', ch: 4, name: '概念判断（5 题一组）', desc: '期望方差协方差性质辨析。', exam: false, gen: tf },
]

export function genCh4(typeId, seed) {
  const t = CH4_TYPES.find(x => x.id === typeId)
  return t.gen(makeRnd(seed))
}
