/* ch6.js — 第6章 抽样分布：题型生成器 */
import { makeRnd } from '../rng.js'
import { Frac } from '../mathutil.js'

/* ---------- 样本均值与样本方差 ---------- */
function stat(rnd) {
  const base = rnd.int(4, 12)
  const offs = rnd.pick([
    { d: [-2, -1, 0, 1, 2], s2: new Frac(5, 2) },
    { d: [-3, -1, 0, 1, 3], s2: new Frac(5) },
    { d: [-2, 0, 0, 1, 3], s2: new Frac(7, 2) },
    { d: [-4, -2, 0, 2, 4], s2: new Frac(10) },
  ])
  const data = rnd.shuffle(offs.d).map(o => o + base)
  const html = `<p>从总体中抽得样本值为：<b>$${data.join(',\\;')}$</b>。求样本均值 $\\bar{X}$ 与样本方差 $S^2=\\dfrac{1}{n-1}\\sum_{i=1}^{n}(X_i-\\bar{X})^2$（[[t:sample-variance|注意除以 $n-1$]]）。</p>`
  const fields = [
    { key: 'p1', label: 'X̄', kind: 'num', value: base, tol: 1e-9, ph: '可填分数或小数' },
    { key: 'p2', label: 'S²', kind: 'num', value: offs.s2.num, tol: 1e-4, ph: '可填分数或小数' },
  ]
  const hints = [
    '样本均值就是算术平均。',
    '逐项减去 X̄ 后平方求和，再除以 n−1=4。',
    '千万别除以 n——除以 n−1 的 S² 才是 σ² 的无偏估计。',
  ]
  const steps = [
    `<p>$\\bar{X}=\\frac{${data.join('+')}}{5}=\\frac{${data.reduce((s, x) => s + x, 0)}}{5}=${base}$。</p>`,
    `<p>偏差：$${data.map(x => `(${x - base})`).join(',\\;')}$，平方和 $=${offs.d.reduce((s, o) => s + o * o, 0)}$。</p>`,
    `<p>$S^2=\\frac{${offs.d.reduce((s, o) => s + o * o, 0)}}{4}=${offs.s2}=${offs.s2.num.toFixed(2)}$。</p>`,
    `<p>要点：$\\sum(X_i-\\bar{X})=0$ 可用作中途自查。</p>`,
  ]
  return { html, fields, hints, steps }
}

/* ---------- 三大分布：统计量构造 ---------- */
function dist(rnd) {
  const n = rnd.pick([8, 10, 12, 16])
  const html = `<p>设 $X_1,\\dots,X_n$ 是来自 $N(\\mu,\\sigma^2)$ 的样本（$n=${n}$），$\\bar{X}$ 为样本均值，$S^2$ 为样本方差。选择每个统计量服从的分布（[[t:chi2|χ²]] / [[t:t-dist|t]] / [[t:f-dist|F]] / 正态）：</p>
<ol><li>$\\bar{X}$ 服从的分布是？</li>
<li>$\\dfrac{(n-1)S^2}{\\sigma^2}$ 服从的分布是？</li>
<li>$\\dfrac{\\sqrt{n}(\\bar{X}-\\mu)}{S}$ 服从的分布是？（它叫什么分布、自由度几）</li></ol>
<p class="cram-note">选项含义：A=N(μ, σ²/n)　B=χ²(n)　C=χ²(n−1)　D=t(n−1)　E=F(n−1, n)　F=N(0,1)</p>`
  const fields = [
    { key: 'p1', label: 'X̄ 的分布（选 A–F）', kind: 'choice', value: 'A', choices: ['A', 'B', 'C', 'D', 'E', 'F'] },
    { key: 'p2', label: '(n−1)S²/σ² 的分布', kind: 'choice', value: 'C', choices: ['A', 'B', 'C', 'D', 'E', 'F'] },
    { key: 'p3', label: '√n(X̄−μ)/S 的分布', kind: 'choice', value: 'D', choices: ['A', 'B', 'C', 'D', 'E', 'F'] },
    { key: 'p4', label: '第 3 问分布的自由度', kind: 'num', value: n - 1, tol: 1e-9, ph: '整数' },
  ]
  const hints = [
    '样本均值的分布：均值不变、方差除以 n。',
    '样本方差"标准化"后是 n−1 个自由度的 χ²（损失 1 个自由度给 X̄）。',
    'σ 未知用 S 替代 → 正态除以 χ² 的平方根 → t 分布。',
  ]
  const steps = [
    `<p>（1）$\\bar{X}\\sim N(\\mu,\\sigma^2/n)$，选 A。</p>`,
    `<p>（2）$\\frac{(n-1)S^2}{\\sigma^2}\\sim\\chi^2(n-1)$，选 C——减掉的 1 个自由度来自用 $\\bar{X}$ 估计 $\\mu$。</p>`,
    `<p>（3）$\\frac{\\sqrt{n}(\\bar{X}-\\mu)}{S}\\sim t(n-1)$，选 D；分子标准正态、分母是 χ²(n−1) 除自由度再开方，正是 [[t:t-dist|t 分布]] 的构造。</p>`,
    `<p>要点：这条 t 统计量是第 7 章置信区间与第 8 章 t 检验的发动机，必须条件反射。</p>`,
  ]
  return { html, fields, hints, steps }
}

/* ---------- 分位数查表 ---------- */
const T_TABLE = {  // 上侧 α 分位数
  0.05: { 8: 1.860, 9: 1.833, 10: 1.812, 12: 1.782, 15: 1.753 },
  0.025: { 8: 2.306, 9: 2.262, 10: 2.228, 12: 2.179, 15: 2.131 },
}
const CHI_TABLE = {
  0.05: { 8: 15.507, 9: 16.919, 10: 18.307, 12: 21.026, 15: 24.996 },
  0.975: { 8: 2.180, 9: 2.700, 10: 3.247, 12: 4.404, 15: 6.262 },
}
function quant(rnd) {
  const isT = rnd.prob() < 0.5
  const table = isT ? T_TABLE : CHI_TABLE
  const alpha = rnd.pick(Object.keys(table))
  const col = table[alpha]
  const dfs = Object.keys(col).map(Number)
  const df = rnd.pick(dfs)
  const value = col[df]
  const name = isT ? `t_{${alpha}}(${df})` : `\\chi^2_{${alpha}}(${df})`
  const showDfs = dfs.slice(0, 4).includes(df) ? dfs.slice(0, 4) : [...dfs.slice(0, 3), df]
  const rows = showDfs.map(d => `<tr><td>$${d}$</td><td>${col[d]}</td></tr>`).join('')
  const html = `<p>查下面的[[t:quantile|上侧分位数表]]（节选），写出 $${name}$ 的值：</p>
<table class="cram-mtable"><tr><th>自由度 $n$</th><th>上侧 $\\alpha=${alpha}$</th></tr>${rows}</table>
<p class="cram-note">上侧分位数：$P(T> t_\\alpha)=\\alpha$。答案保留三位小数（照抄表值）。</p>`
  const fields = [
    { key: 'p1', label: `分位数值`, kind: 'num', value, tol: 5e-4, ph: '保留三位小数' },
  ]
  const hints = [
    '行 = 自由度，列 = 上侧概率 α，交点就是分位数。',
    '看清是 t 表还是 χ² 表——两个表的数值差异很大。',
  ]
  const steps = [
    `<p>$P(T>${name.replace(/\\,/g, '')})=${alpha}$，在表中定位自由度 $${df}$ 与 $\\alpha=${alpha}$ 一列，交点为 $${value}$。</p>`,
    `<p>要点：先确认分布名和自由度，再确认 α 是上侧概率——考场上查错行的成本极高。</p>`,
  ]
  return { html, fields, hints, steps }
}

/* ---------- 概念判断 ---------- */
const TF_POOL = [
  { s: '统计量是样本的函数，且不能含有未知参数。', ok: true, why: '统计量的定义。' },
  { s: '样本方差 S² 是除以 n 算的。', ok: false, why: '本课程约定 S² 除以 n−1，才是 σ² 的无偏估计。' },
  { s: 'χ² 分布具有可加性：独立 χ²(m)+χ²(n) ~ χ²(m+n)。', ok: true, why: '标准正态平方和直接合并。' },
  { s: '正态总体下 X̄ 与 S² 相互独立。', ok: true, why: '重要的抽样定理结论，t 统计量的前提。' },
  { s: 'F 分布的两个自由度可以随便交换顺序。', ok: false, why: 'F(m,n) 与 F(n,m) 是不同分布（互为倒数关系）。' },
  { s: 'n 越大，t 分布越接近标准正态分布。', ok: true, why: 't(n→∞) → N(0,1)。' },
  { s: '上侧 α 分位数满足 P(X > x_α) = α。', ok: true, why: '查表口径。' },
]
function tf(rnd) {
  const picks = rnd.shuffle(TF_POOL).slice(0, 5)
  const lis = picks.map((p, i) => `<li>${i + 1}. ${p.s}</li>`).join('')
  const fields = picks.map((p, i) =>
    ({ key: 'f' + (i + 1), label: `第 ${i + 1} 句`, kind: 'choice', value: p.ok ? '对' : '错', choices: ['对', '错'] }))
  return {
    html: `<p>判断下列 $5$ 个说法是否正确（对 / 错）：</p><ol>${lis}</ol>`,
    fields,
    hints: ['S² 除以 n−1。', 'X̄ 与 S² 独立（正态总体）。', 'F 分布自由度有序。'],
    steps: picks.map((p, i) => `<p><b>第 ${i + 1} 句（${p.ok ? '对' : '错'}）</b>：${p.why}</p>`),
  }
}

export const CH6_TYPES = [
  { id: 'c6-stat', ch: 6, name: '样本均值与样本方差', desc: '手算 X̄ 与 S²（除以 n−1）。', exam: true, gen: stat },
  { id: 'c6-dist', ch: 6, name: '三大分布构造', desc: 'X̄ / S² 标准化 / t 统计量服从什么分布。', exam: false, gen: dist },
  { id: 'c6-quant', ch: 6, name: '分位数查表', desc: 't / χ² 上侧分位数定位（节选表）。', exam: false, gen: quant },
  { id: 'c6-tf', ch: 6, name: '概念判断（5 题一组）', desc: '统计量与三大分布性质辨析。', exam: false, gen: tf },
]

export function genCh6(typeId, seed) {
  const t = CH6_TYPES.find(x => x.id === typeId)
  return t.gen(makeRnd(seed))
}
