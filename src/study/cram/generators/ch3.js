/* ch3.js — 第3章 随机向量及其概率分布：题型生成器 */
import { makeRnd } from '../rng.js'
import { Frac } from '../mathutil.js'

const num = (key, label, f, ph = '可填分数（如 3/10）或小数', tol = 1e-4) =>
  ({ key, label, kind: 'num', value: f.num, tol, ph })
const tableHtml = cells =>
  `<table class="cram-mtable"><tr><th></th><th>$Y=0$</th><th>$Y=1$</th></tr>` +
  `<tr><th>$X=0$</th>${cells[0].map(c => `<td>${c}</td>`).join('')}</tr>` +
  `<tr><th>$X=1$</th>${cells[1].map(c => `<td>${c}</td>`).join('')}</tr></table>`

/* ---------- 联合分布列：缺格 + 边缘 + 条件 + 独立性 ---------- */
function joint(rnd) {
  const independent = rnd.prob() < 0.4
  let cells // Frac 2×2
  if (independent) {
    const n1 = rnd.pick([2, 3, 4, 5, 6])
    const n2 = rnd.pick([2, 3, 4, 5, 6])
    cells = [
      [new Frac(n1 * n2, 100), new Frac(n1 * (10 - n2), 100)],
      [new Frac((10 - n1) * n2, 100), new Frac((10 - n1) * (10 - n2), 100)],
    ]
  } else {
    for (;;) {
      const a = rnd.int(1, 4) / 10
      const b = rnd.int(1, 3) / 10
      const c = rnd.int(1, 3) / 10
      const d = 1 - a - b - c
      if (d > 0.05 && Math.abs(a - (a + b) * (a + c)) > 0.01) {
        const F = x => new Frac(Math.round(x * 100), 100)
        cells = [[F(a), F(b)], [F(c), F(d)]]
        break
      }
    }
  }
  const missR = rnd.int(0, 1)
  const missC = rnd.int(0, 1)
  const missVal = cells[missR][missC]
  const disp = cells.map((row, r) => row.map((f, c) =>
    (r === missR && c === missC) ? '<b class="cram-blank">?</b>' : f.toString()))
  const pX0 = cells[0][0].add(cells[0][1])
  const cond = pX0.num === 0 ? new Frac(0) : cells[0][1].div(pX0)
  // 独立性：全表处处 pᵢⱼ = pᵢ.·p.ⱼ 才算独立
  const isInd = cells.every((row, r) => row.every((f, c) => {
    const pXr = cells[r][0].add(cells[r][1])
    const pYc = cells[0][c].add(cells[1][c])
    return Math.abs(f.num - pXr.num * pYc.num) < 1e-9
  }))
  const html = `<p>二维离散随机向量 $(X,Y)$ 的[[t:joint-distribution|联合分布列]]如下（一格缺失）：</p>
${tableHtml(disp)}
<p>求：</p><ol>
<li>缺失的概率；</li>
<li>边缘概率 $P(X=0)$；</li>
<li>条件概率 $P(Y=1\\mid X=0)$（[[t:conditional-distribution|条件分布]]）；</li>
<li>$X$ 与 $Y$ 是否相互独立（对 / 错 = 是 / 否）。</li></ol>`
  const fields = [
    num('p1', '缺失格', missVal),
    num('p2', 'P(X=0)', pX0),
    num('p3', 'P(Y=1 | X=0)', cond),
    { key: 'p4', label: 'X 与 Y 相互独立？', kind: 'choice', value: isInd ? '对' : '错', choices: ['对', '错'] },
  ]
  const hints = [
    '归一化：四个格加起来是 1，缺失格 = 1 − 其余三格。',
    '边缘分布 = 该行（列）求和。',
    '条件概率 = 联合格 ÷ 该行边缘（除以 P(X=0)）。',
    '独立性要求所有格都满足 pᵢⱼ=pᵢ.·p.ⱼ；验证一格反例即可判"否"。',
  ]
  const steps = [
    `<p>（1）缺失格 $=1-(${cells.flat().filter((f, idx) => idx !== missR * 2 + missC).map(f => f.toString()).join('+')})=${missVal}$。</p>`,
    `<p>（2）$P(X=0)=${cells[0][0]}+${cells[0][1]}=${pX0}$。</p>`,
    `<p>（3）$P(Y=1\\mid X=0)=\\frac{${cells[0][1]}}{${pX0}}=${cond}$≈${cond.num.toFixed(4)}。</p>`,
    `<p>（4）$X,Y$ ${isInd ? '相互独立：抽查各格均满足' : '不独立：例如'} $p_{00}=${cells[0][0]}$ 而 $P(X=0)P(Y=0)=${pX0}\\times${cells[0][0].add(cells[1][0])}=${pX0.mul(cells[0][0].add(cells[1][0]))}$${isInd ? '' : '，两者不等'}。</p>`,
  ]
  return { html, fields, hints, steps }
}

/* ---------- 离散卷积 Z=X+Y ---------- */
function conv(rnd) {
  const px = rnd.pick([[new Frac(1, 3), new Frac(2, 3)], [new Frac(1, 2), new Frac(1, 2)]])
  const xs = [1, 2]
  const ys = [0, 1, 2]
  const py = rnd.pick([
    [new Frac(1, 4), new Frac(1, 2), new Frac(1, 4)],
    [new Frac(1, 5), new Frac(2, 5), new Frac(2, 5)],
  ])
  const zProbs = {}   // z → Frac
  xs.forEach((x, i) => ys.forEach((y, j) => {
    const z = x + y
    zProbs[z] = (zProbs[z] || new Frac(0)).add(px[i].mul(py[j]))
  }))
  const zs = Object.keys(zProbs).map(Number).sort((a, b) => a - b)
  const ask = rnd.pick(zs.slice(1, -1).length ? zs.slice(1, -1) : zs)
  const ask2 = rnd.pick(zs.filter(z => z !== ask))
  const html = `<p>$X$ 与 $Y$ [[t:independence|相互独立]]，分布列为：
$P(X=1)=${px[0]},\\;P(X=2)=${px[1]}$；$P(Y=0)=${py[0]},\\;P(Y=1)=${py[1]},\\;P(Y=2)=${py[2]}$。</p>
<p>设 $Z=X+Y$，用 [[t:convolution|卷积]] 求分布列，并给出：</p>
<ol><li>$P(Z=${ask})$；</li><li>$P(Z=${ask2})$。</li></ol>`
  const fields = [
    num('p1', `P(Z=${ask})`, zProbs[ask]),
    num('p2', `P(Z=${ask2})`, zProbs[ask2]),
  ]
  const hints = [
    'Z 的每个取值把所有 (x,y) 满足 x+y=z 的组合概率相加。',
    '独立时 P(Z=k)=Σ P(X=i)·P(Y=k−i)。',
    '最后用归一化自查：各 P(Z) 加起来应是 1。',
  ]
  const steps = [
    `<p>$Z$ 的可能取值：${zs.map(z => `$${z}$`).join('、')}。</p>`,
    ...zs.map(z => {
      const terms = []
      xs.forEach((x, i) => ys.forEach((y, j) => {
        if (x + y === z) terms.push(`${px[i]}\\times${py[j]}`)
      }))
      return `<p>$P(Z=${z})=${terms.join('+')}=${zProbs[z]}$${z === ask || z === ask2 ? '　←本题所求' : ''}</p>`
    }),
    `<p>自查：${zs.map(z => zProbs[z].toString()).join('+')}=1 ✓</p>`,
  ]
  return { html, fields, hints, steps }
}

/* ---------- 二维均匀分布 ---------- */
function unif(rnd) {
  const a = rnd.pick([2, 3, 4])
  const b = rnd.pick([2, 3, 4])
  const c = rnd.int(1, Math.min(a, b))   // 三角形截断，保证 c ≤ min(a,b)
  const c2 = rnd.int(1, c)
  const p1 = new Frac(c * c, 2 * a * b)
  const p2 = new Frac(1).sub(new Frac(c2 * c2, 2 * a * b))
  const html = `<p>$(X,Y)$ 在矩形区域 $D=\\{(x,y):0\\leq x\\leq ${a},\\;0\\leq y\\leq ${b}\\}$ 上服从[[t:joint-distribution|二维均匀分布]]。求：</p>
<ol><li>$P(X+Y\\leq ${c})$；</li><li>$P(X+Y> ${c2})$。</li></ol>
<p class="cram-note">二维均匀分布的概率 = 区域面积 ÷ 总面积。</p>`
  const fields = [
    num('p1', `P(X+Y≤${c})`, p1),
    num('p2', `P(X+Y>${c2})`, p2),
  ]
  const hints = [
    'x+y≤c 在矩形内是一个直角三角形（两条直角边都是 c）。',
    '总面积 = a×b。',
    '第 2 问 = 1 − 对应三角形面积比。',
  ]
  const steps = [
    `<p>总面积 $=${a}\\times${b}=${a * b}$。</p>`,
    `<p>（1）$\\{x+y\\leq ${c}\\}$ 在 $D$ 内的三角形面积 $=\\frac{1}{2}\\times${c}\\times${c}=\\frac{${c * c}}{2}$，故 $P=\\frac{${c * c}/2}{${a * b}}=${p1}$≈${p1.num.toFixed(4)}。</p>`,
    `<p>（2）$P=1-\\frac{${c2 * c2}/2}{${a * b}}=${p2}$≈${p2.num.toFixed(4)}。</p>`,
    `<p>要点：均匀分布把概率题变成面积题，画图即解。</p>`,
  ]
  return { html, fields, hints, steps }
}

/* ---------- 概念判断 ---------- */
const TF_POOL = [
  { s: '联合分布列的四个概率之和为 1。', ok: true, why: '归一化条件 ΣΣpᵢⱼ=1。' },
  { s: '知道全部边缘分布就能唯一确定联合分布。', ok: false, why: '边缘只含各自信息，联合还含相关结构。' },
  { s: '连续型联合密度 f(x,y) 满足全平面二重积分 = 1。', ok: true, why: '归一化。' },
  { s: '若 X 与 Y 独立，则 P(X=x,Y=y)=P(X=x)P(Y=y) 对一切取值成立。', ok: true, why: '独立性定义。' },
  { s: 'X 与 Y 独立时 E(XY)=E(X)E(Y)。', ok: true, why: '独立性质（第 4 章会再用到）。' },
  { s: '两个边缘都是正态分布，联合分布一定是二维正态。', ok: false, why: '经典反例存在；边缘不能决定联合。' },
  { s: '独立正态变量之和仍服从正态分布。', ok: true, why: '正态分布的可加性（卷积结果）。' },
  { s: '条件分布 P(X=xᵢ|Y=yⱼ)=pᵢⱼ/p.ⱼ 只在 p.ⱼ>0 时有意义。', ok: true, why: '条件概率定义要求分母为正。' },
]
function tf(rnd) {
  const picks = rnd.shuffle(TF_POOL).slice(0, 5)
  const lis = picks.map((p, i) => `<li>${i + 1}. ${p.s}</li>`).join('')
  const fields = picks.map((p, i) =>
    ({ key: 'f' + (i + 1), label: `第 ${i + 1} 句`, kind: 'choice', value: p.ok ? '对' : '错', choices: ['对', '错'] }))
  return {
    html: `<p>判断下列 $5$ 个说法是否正确（对 / 错）：</p><ol>${lis}</ol>`,
    fields,
    hints: ['边缘 ≠ 联合。', '独立性 = 联合恰等于边缘乘积（处处）。', '独立正态可加。'],
    steps: picks.map((p, i) => `<p><b>第 ${i + 1} 句（${p.ok ? '对' : '错'}）</b>：${p.why}</p>`),
  }
}

export const CH3_TYPES = [
  { id: 'c3-joint', ch: 3, name: '联合分布列 · 四连问', desc: '缺格 / 边缘 / 条件 / 独立性判断。', exam: true, gen: joint },
  { id: 'c3-conv', ch: 3, name: '离散卷积 Z=X+Y', desc: '独立和的分布列（逐格相加）。', exam: false, gen: conv },
  { id: 'c3-unif', ch: 3, name: '二维均匀 · 面积比', desc: '矩形上 x+y≤c 的三角形截断。', exam: false, gen: unif },
  { id: 'c3-tf', ch: 3, name: '概念判断（5 题一组）', desc: '联合 / 边缘 / 独立性概念辨析。', exam: false, gen: tf },
]

export function genCh3(typeId, seed) {
  const t = CH3_TYPES.find(x => x.id === typeId)
  return t.gen(makeRnd(seed))
}
