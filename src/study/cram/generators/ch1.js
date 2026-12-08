/* ch1.js — 第1章 随机事件及其概率：题型生成器。
 * 约定：gen(rnd) 纯函数 → { html, fields, hints, steps, answerText }
 *   field = { key, label, kind:'num'|'choice'|'text', value, tol?, ph?, choices? }
 * 数值答案尽量走 Frac 精确分数，展示时再转小数。 */
import { makeRnd } from '../rng.js'
import { Frac, nCk } from '../mathutil.js'

const num = (key, label, f, ph = '可填分数（如 3/10）或小数', tol = 1e-4) =>
  ({ key, label, kind: 'num', value: f.num, tol, ph })

/* ---------- 古典概型 · 摸球（不放回，超几何） ---------- */
function ball(rnd) {
  const a = rnd.int(3, 6)                      // 黑球数
  const b = rnd.int(3, 6)                      // 白球数
  const n = 3
  const k = rnd.pick([1, 2])                   // 恰好 k 个黑球
  const total = nCk(a + b, n)
  const good = nCk(a, k) * nCk(b, n - k)
  const pExact = new Frac(good, total)
  const pMin = new Frac(total - nCk(b, n), total)  // 至少 1 黑 = 1 - 全白
  const html = `<p>袋中有 <b>$${a}$</b> 个黑球、<b>$${b}$</b> 个白球，从中<b>一次任取 $${n}$ 个</b>（不放回）。求：</p>
<ol><li>恰好取到 $${k}$ 个黑球的概率；</li>
<li>至少取到 1 个黑球的概率。</li></ol>
<p class="cram-note">提示语境：一次任取属 [[t:classical|古典概型]] 的组合模型。</p>`
  const fields = [
    num('p1', `恰好 ${k} 个黑球`, pExact),
    num('p2', '至少 1 个黑球', pMin),
  ]
  const hints = [
    '一次任取 3 个是无顺序的组合问题：样本点总数是 C(总数, 3)。',
    `分子用乘法原理：黑球选法 × 白球选法 = C(${a},${k})×C(${b},${n - k})。`,
    '「至少 1 个」走对立事件：1 −（3 个全是白球）。',
  ]
  const steps = [
    `<p>样本空间：从 $${a + b} = ${a}+${b}$ 个球中任取 $${n}$ 个，总数 $C(${a + b},${n})=${total}$。</p>`,
    `<p>（1）恰好 $${k}$ 个黑球：分子 $C(${a},${k})\\cdot C(${b},${n - k})=${good}$，故 $P_1=\\frac{${good}}{${total}}=${pExact}$ ≈ ${pExact.num.toFixed(4)}。</p>`,
    `<p>（2）至少 1 个黑球 = 对立事件「全白」的反面：$P_2=1-\\frac{C(${b},3)}{C(${a + b},3)}=${pMin}$ ≈ ${pMin.num.toFixed(4)}。</p>`,
    `<p>要点：「任取」默认不放回，等价于组合模型；「至少一个」永远优先转成 $1-P(\\overline{A})$。</p>`,
  ]
  return { html, fields, hints, steps }
}

/* ---------- 全概率 + 贝叶斯（两台机床） ---------- */
function bayes(rnd) {
  const p1 = rnd.pick([50, 60, 70])            // 甲产量占比 %
  const d1 = rnd.pick([2, 3, 4, 5])            // 甲次品率 %
  let d2 = rnd.pick([1, 2, 3, 4, 5])
  if (d2 === d1) d2 = d1 === 5 ? 1 : d1 + 1
  const F = x => new Frac(x, 100)
  const pDefect = F(p1).mul(F(d1)).add(F(100 - p1).mul(F(d2)))
  const pA1 = pDefect.num === 0 ? 0 : F(p1).mul(F(d1)).div(pDefect).num
  const html = `<p>甲、乙两台机床生产同一产品，产量分别占 <b>$${p1}\\%$</b> 与 <b>$${100 - p1}\\%$</b>；甲的次品率为 $${d1}\\%$，乙的次品率为 $${d2}\\%$。从全部产品中随机取一件，求：</p>
<ol><li>它是次品的概率（[[t:total-probability|全概率公式]]）；</li>
<li>已知它是次品，求它来自甲机床的概率（[[t:bayes|贝叶斯公式]]）。</li></ol>`
  const fields = [
    { key: 'p1', label: 'P(次品)', kind: 'num', value: pDefect.num, tol: 5e-5, ph: '小数，如 0.023' },
    { key: 'p2', label: 'P(甲 | 次品)', kind: 'num', value: pA1, tol: 5e-4, ph: '小数，保留三位' },
  ]
  const hints = [
    '完备划分：{来自甲, 来自乙}。结果=每条通道概率×通道内次品率，求和。',
    'P(次品) = P(甲)·P(次品|甲) + P(乙)·P(次品|乙)。',
    '贝叶斯 = 「走甲通道的贡献」÷「总概率」，分母就是第 1 问的答案。',
  ]
  const steps = [
    `<p>设 $A_1$=来自甲，$A_2$=来自乙，$B$=取到次品。$\\{A_1,A_2\\}$ 是 [[t:partition|完备划分]]。</p>`,
    `<p>全概率：$P(B)=P(A_1)P(B|A_1)+P(A_2)P(B|A_2)=${p1}\\%\\times${d1}\\%+${100 - p1}\\%\\times${d2}\\%$</p>`,
    `<p>$\\quad\\;\\;=${(F(p1).mul(F(d1))).num.toFixed(4)}+${(F(100 - p1).mul(F(d2))).num.toFixed(4)}=${pDefect.num.toFixed(4)}$。</p>`,
    `<p>贝叶斯：$P(A_1|B)=\\dfrac{P(A_1)P(B|A_1)}{P(B)}=\\dfrac{${(F(p1).mul(F(d1))).num.toFixed(4)}}{${pDefect.num.toFixed(4)}}\\approx${pA1.toFixed(3)}$。</p>`,
    `<p>要点：第 2 问的分母永远等于第 1 问——这是考试最常见的一组两连问。</p>`,
  ]
  return { html, fields, hints, steps }
}

/* ---------- 独立性：射击 / 串并联系统 ---------- */
function indep(rnd) {
  if (rnd.prob() < 0.5) {
    const pa = rnd.pick([0.4, 0.5, 0.6, 0.7])
    let pb = rnd.pick([0.4, 0.5, 0.6])
    if (pb === pa) pb = pa === 0.4 ? 0.5 : pa - 0.1
    const atLeast = 1 - (1 - pa) * (1 - pb)
    const exactly = pa * (1 - pb) + (1 - pa) * pb
    const html = `<p>甲、乙两人<b>独立</b>射击同一目标，命中率分别为 $${pa}$ 与 $${pb}$，各射一次。求：</p>
<ol><li>至少一人命中的概率；</li><li>恰好一人命中的概率。</li></ol>
<p class="cram-note">回顾 [[t:independence|独立性]]：P(AB)=P(A)P(B)。</p>`
    const fields = [
      { key: 'p1', label: '至少一人命中', kind: 'num', value: atLeast, tol: 1e-9, ph: '小数（本题答案可精确）' },
      { key: 'p2', label: '恰好一人命中', kind: 'num', value: exactly, tol: 1e-9, ph: '小数（本题答案可精确）' },
    ]
    const hints = [
      '「至少一人」→ 对立事件：两人都不中 = (1−p甲)(1−p乙)。',
      '「恰好一人」= 甲中乙不中 + 甲不乙中，两项互斥直接相加。',
    ]
    const steps = [
      `<p>（1）$P=1-(1-${pa})(1-${pb})=1-${((1 - pa) * (1 - pb)).toFixed(2)}=${atLeast.toFixed(2)}$。</p>`,
      `<p>（2）$P=${pa}\\times${(1 - pb).toFixed(2)}+${(1 - pa).toFixed(2)}\\times${pb}=${exactly.toFixed(2)}$。</p>`,
      `<p>要点：「至少」走 $1-\\prod(1-p_i)$；「恰好一个」用对称拆项。</p>`,
    ]
    return { html, fields, hints, steps }
  }
  const n = rnd.int(3, 4)
  const r = rnd.pick([0.7, 0.8, 0.9])
  const series = Math.pow(r, n)
  const parallel = 1 - Math.pow(1 - r, n)
  const html = `<p>系统由 <b>$${n}$</b> 个[[t:independence|独立]]元件组成，每个元件的可靠度均为 $${r}$。分别求这 $${n}$ 个元件</p>
<ol><li>串联时系统的可靠度；</li><li>并联时系统的可靠度。</li></ol>`
  const fields = [
    { key: 'p1', label: '串联可靠度', kind: 'num', value: series, tol: 5e-5, ph: '小数，保留四位' },
    { key: 'p2', label: '并联可靠度', kind: 'num', value: parallel, tol: 5e-5, ph: '小数，保留四位' },
  ]
  const hints = [
    '串联全通才通：连乘 rⁿ。',
    '并联「至少一个正常」→ 对立事件：全坏 (1−r)ⁿ，再 1 减。',
  ]
  const steps = [
    `<p>串联：$P=r^{${n}}=${r}^{${n}}=${series.toFixed(4)}$。</p>`,
    `<p>并联：$P=1-(1-${r})^{${n}}=${parallel.toFixed(4)}$。</p>`,
    `<p>要点：串联拖后腿（越小越糟），并联救全场（越大越稳）——这就是「至少一个」公式的工程意义。</p>`,
  ]
  return { html, fields, hints, steps }
}

/* ---------- 概率性质计算 ---------- */
function prop(rnd) {
  const pa = rnd.pick([0.3, 0.4, 0.5, 0.6])
  const pb = rnd.pick([0.35, 0.45, 0.5, 0.55, 0.6])
  const pab = rnd.pick([0.1, 0.15, 0.2, 0.25])
  const pu = pa + pb - pab                      // ≤ 1 因 pab ≥ pa+pb−1 由 pa,pb ≤ 0.6+0.6−0.1=1.1 需检查
  if (pu > 1) return prop(rnd)                  // 极端组合重抽（概率极低）
  const html = `<p>已知 $P(A)=${pa}$，$P(B)=${pb}$，$P(A\\cup B)=${pu}$。求：</p>
<ol><li>$P(AB)$；</li><li>$P(A\\bar{B})$（只 A 发生）；</li><li>$P(\\bar{A}\\bar{B})$（都不发生）。</li></ol>
<p class="cram-note">工具：[[t:demorgan|德摩根公式]] + 加法公式 + 对立公式。</p>`
  const fields = [
    { key: 'p1', label: 'P(AB)', kind: 'num', value: pab, tol: 1e-9, ph: '小数' },
    { key: 'p2', label: 'P(A·B̄)', kind: 'num', value: pa - pab, tol: 1e-9, ph: '小数' },
    { key: 'p3', label: 'P(Ā·B̄)', kind: 'num', value: 1 - pu, tol: 1e-9, ph: '小数' },
  ]
  const hints = [
    '加法公式反着用：P(AB)=P(A)+P(B)−P(A∪B)。',
    '「只 A 发生」= P(A) − P(AB)（把 AB 从 A 里挖掉）。',
    '「都不发生」= 1 − P(A∪B)。',
  ]
  const steps = [
    `<p>（1）$P(AB)=P(A)+P(B)-P(A\\cup B)=${pa}+${pb}-${pu}=${pab}$。</p>`,
    `<p>（2）$A=(AB)\\cup(A\\bar{B})$ 两块互斥，所以 $P(A\\bar{B})=P(A)-P(AB)=${pa}-${pab}=${pa - pab}$。</p>`,
    `<p>（3）$\\bar{A}\\bar{B}=\\overline{A\\cup B}$，故 $P=1-${pu}=${1 - pu}$。</p>`,
    `<p>要点：这三个转化是本章计算题的地基，考试以填空/选择直接考查。</p>`,
  ]
  return { html, fields, hints, steps }
}

/* ---------- 概念判断（5 题一组） ---------- */
const TF_POOL = [
  { s: '若 AB=∅，则 A 与 B 一定对立。', ok: false, why: '还须 A∪B=Ω；互斥的两事件可能同时不发生。' },
  { s: '相互对立的事件一定互不相容。', ok: true, why: '对立 = AB=∅ 且 A∪B=Ω，第一条就是互斥。' },
  { s: '若 P(A)=0，则 A 是不可能事件。', ok: false, why: '几何概型中"取到某个定点"概率为 0 却可能发生。' },
  { s: '若 A⊂B，则 P(A)≤P(B)。', ok: true, why: 'P(B)=P(A)+P(B−A)≥P(A)（减法公式）。' },
  { s: '对任意 A、B 恒有 P(A∪B)=P(A)+P(B)。', ok: false, why: '一般须减去重叠 P(AB)；只有互斥时才成立。' },
  { s: 'P(Ā·B̄)=1−P(A∪B)。', ok: true, why: '德摩根：ĀB̄ 是 A∪B 的对立事件。' },
  { s: 'P(A)、P(B)>0 且 A、B 独立，则 A 与 B 可能互斥。', ok: false, why: '独立时 P(AB)=P(A)P(B)>0，必不互斥。' },
  { s: '全概率公式要求诸原因事件两两互斥且并成 Ω。', ok: true, why: '这就是完备事件组（划分）。' },
  { s: '贝叶斯公式里的 P(Aᵢ) 称为先验概率，P(Aᵢ|B) 称为后验概率。', ok: true, why: '试验前的认知 vs 看到结果后更新的认知。' },
  { s: '不放回摸球时，第 k 次摸到黑球的概率随 k 增大而减小。', ok: false, why: '抽签公平性：恒为 a/(a+b)，与次序无关。' },
  { s: '若 A 与 B 互斥，则 P(A∪B)=P(A)+P(B)。', ok: true, why: '互斥时加法公式的重叠项 P(AB)=0。' },
  { s: 'P(A|B)=P(A)（P(B)>0）等价于 A 与 B 相互独立。', ok: true, why: '这正是独立性的条件概率刻画。' },
  { s: '"三个事件两两独立"就能推出"三事件相互独立"。', ok: false, why: '还差一条 P(ABC)=P(A)P(B)P(C)。' },
  { s: 'n 个独立事件"至少一个发生"的概率等于各事件概率之和。', ok: false, why: '那是互斥的情形；独立用 1−∏(1−P(Aᵢ))。' },
]
function tf(rnd) {
  const picks = rnd.shuffle(TF_POOL).slice(0, 5)
  const lis = picks.map((p, i) => `<li>${i + 1}. ${p.s}</li>`).join('')
  const html = `<p>判断下列 $5$ 个说法是否正确（对 / 错）：</p><ol>${lis}</ol>`
  const fields = picks.map((p, i) =>
    ({ key: 'f' + (i + 1), label: `第 ${i + 1} 句`, kind: 'choice', value: p.ok ? '对' : '错', choices: ['对', '错'] }))
  const hints = [
    '互斥只管"不能同时"，对立还要求"必有一个发生"。',
    '概率为 0 / 1 的事件不一定是不可能 / 必然事件。',
    '独立（正概率）⇒ 必不互斥。',
  ]
  const steps = picks.map((p, i) =>
    `<p><b>第 ${i + 1} 句（${p.ok ? '对' : '错'}）</b>：${p.why}</p>`)
  return { html, fields, hints, steps }
}

export const CH1_TYPES = [
  { id: 'c1-ball', ch: 1, name: '古典概型 · 摸球', desc: '不放回摸球：恰有 k 个与至少一个（超几何 + 对立事件）。', exam: true, gen: ball },
  { id: 'c1-bayes', ch: 1, name: '全概率 + 贝叶斯', desc: '两台机床次品：由因求果，再由果溯因，两连问。', exam: true, gen: bayes },
  { id: 'c1-indep', ch: 1, name: '独立性 · 射击与系统', desc: '至少 / 恰好一人命中；串并联系统可靠度。', exam: true, gen: indep },
  { id: 'c1-prop', ch: 1, name: '概率性质计算', desc: '给三个概率求 P(AB)、只 A 发生、都不发生。', exam: true, gen: prop },
  { id: 'c1-tf', ch: 1, name: '概念判断（5 题一组）', desc: '互斥/对立/独立/全概率/抽签公平性概念辨析。', exam: false, gen: tf },
]

/* 供注册表直接 makeRnd 的便捷包装 */
export function genCh1(typeId, seed) {
  const t = CH1_TYPES.find(x => x.id === typeId)
  return t.gen(makeRnd(seed))
}
