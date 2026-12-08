/* mathutil.js — 出题与判分用的纯数学工具。
 * 概率题的答案尽量走分数（Frac）精确运算，判分时再与小数输入比对，避免浮点误差。 */

/** 组合数 C(n,k)，非负整数运算 */
export function nCk(n, k) {
  if (k < 0 || k > n || n < 0) return 0
  k = Math.min(k, n - k)
  let r = 1
  for (let i = 1; i <= k; i++) r = r * (n - k + i) / i
  return Math.round(r)
}

export function gcd(a, b) {
  a = Math.abs(a); b = Math.abs(b)
  while (b) { [a, b] = [b, a % b] }
  return a || 1
}

/** 精确分数：构造时自动约分，add/sub/mul/div 返回新对象 */
export class Frac {
  constructor(n, d = 1) {
    if (d === 0) throw new Error('分母为 0')
    if (!Number.isFinite(n) || !Number.isFinite(d)) throw new Error('非有限分数')
    if (d < 0) { n = -n; d = -d }
    const g = gcd(Math.round(n), Math.round(d))
    this.n = Math.round(n) / g
    this.d = Math.round(d) / g
  }
  add(o) { return new Frac(this.n * o.d + o.n * this.d, this.d * o.d) }
  sub(o) { return new Frac(this.n * o.d - o.n * this.d, this.d * o.d) }
  mul(o) { return new Frac(this.n * o.n, this.d * o.d) }
  div(o) { return new Frac(this.n * o.d, this.d * o.n) }
  neg() { return new Frac(-this.n, this.d) }
  cmp(o) { return this.n * o.d - o.n * this.d }
  get num() { return this.n / this.d }
  /** 展示：分母 1 → 整数；否则 n/d */
  toString() { return this.d === 1 ? String(this.n) : `${this.n}/${this.d}` }
}

/** 误差函数（Abramowitz–Stegun 7.1.26，|err| < 1.5e-7） */
export function erf(x) {
  const s = x < 0 ? -1 : 1
  x = Math.abs(x)
  const a1 = 0.254829592, a2 = -0.284496736, a3 = 1.421413741,
    a4 = -1.453152027, a5 = 1.061405429, p = 0.3275911
  const t = 1 / (1 + p * x)
  const y = 1 - ((((a5 * t + a4) * t + a3) * t + a2) * t + a1) * t * Math.exp(-x * x)
  return s * y
}

/** 标准正态分布函数 Φ(z) */
export function phi(z) { return 0.5 * (1 + erf(z / Math.SQRT2)) }

export function round(x, d = 4) { const m = 10 ** d; return Math.round(x * m) / m }
export function fmt(x, d = 4) { return String(round(x, d)) }

/** 题面里给一段迷你 Φ(z) 表（只放本题要用的 z 值），模拟考场查表 */
export function phiTableHtml(zList) {
  const uniq = [...new Set(zList.map(z => round(z, 2)))].sort((a, b) => a - b)
  const cells = uniq.map(z =>
    `<th>$\\Phi(${z})$</th><td>${fmt(phi(z), 4)}</td>`).join('')
  return `<table class="cram-mtable"><tr>${cells}</tr></table>`
}
