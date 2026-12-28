/* terms.js — 名词解释库（随机练习与静态导图共用）。
 * 题面里用 [[t:key|显示文字]] 标记，点击弹出解释；CramTerms 页全量列出。 */

export const TERMS = {
  /* ---------- 第 1 章 随机事件 ---------- */
  'sample-space': { name: '样本空间', text: '随机试验所有可能结果组成的集合，记作 Ω；其中的元素称为样本点（基本事件）。' },
  'classical': { name: '古典概型', text: '样本空间只含有限个样本点、且每个基本事件等可能发生的概率模型；P(A)=A 包含的样本点数 / 样本点总数。' },
  'mutually-exclusive': { name: '互不相容（互斥）', text: 'AB=∅，即 A 与 B 不能同时发生。互斥只要求交集为空，不一定并成全集。' },
  'complementary': { name: '对立事件', text: '满足 A∪B=Ω 且 AB=∅ 的一对事件，记 B=Ā。对立必互斥，互斥未必对立。' },
  'demorgan': { name: '德摩根公式', text: 'A∪B 的对立 = ĀB̄；AB 的对立 = Ā∪B̄。口诀：长杠变短杠，杠换号。' },
  'conditional-probability': { name: '条件概率', text: 'P(B)>0 时，P(A|B)=P(AB)/P(B)。引入"B 已发生"的信息后，样本空间缩小为 B 再算 A 的占比。' },
  'multiplication-formula': { name: '乘法公式', text: 'P(AB)=P(A)P(B|A)=P(B)P(A|B)；推广为链式 P(A₁…Aₙ)=P(A₁)P(A₂|A₁)…P(Aₙ|A₁…Aₙ₋₁)。' },
  'total-probability': { name: '全概率公式', text: 'A₁,…,Aₙ 是样本空间的完备划分（互斥且并为 Ω）时，P(B)=ΣP(Aᵢ)P(B|Aᵢ)。由因求果：把各"通道"的贡献加起来。' },
  'bayes': { name: '贝叶斯公式', text: 'P(Aⱼ|B)=P(Aⱼ)P(B|Aⱼ)/ΣP(Aᵢ)P(B|Aᵢ)。由果溯因：结果 B 发生后，反推它是第 j 个原因的概率。' },
  'prior-posterior': { name: '先验 / 后验概率', text: 'P(Aᵢ) 是试验前对原因的认知（先验）；看到结果 B 后更新为 P(Aᵢ|B)（后验）。贝叶斯公式就是从先验到后验的桥梁。' },
  'independence': { name: '独立性', text: 'P(AB)=P(A)P(B) 时称 A、B 相互独立。P(B)>0 时等价于 P(A|B)=P(A)：B 发生与否不影响 A 的概率。' },
  'partition': { name: '完备事件组（划分）', text: 'A₁,…,Aₙ 两两互斥且 ΣAᵢ=Ω：每次试验恰有一个发生。全概率与贝叶斯公式的使用前提。' },

  /* ---------- 第 2 章 随机变量 ---------- */
  'random-variable': { name: '随机变量', text: '把随机试验的每个样本点映射成一个实数 X(ω)，用数字来描述随机结果。' },
  'distribution-function': { name: '分布函数', text: 'F(x)=P(X≤x)，右连续、单调不减、F(-∞)=0、F(+∞)=1。离散与连续型统一用它描述。' },
  'pmf': { name: '分布列', text: '离散型随机变量取每个值 xₖ 的概率 pₖ=P(X=xₖ)，满足 pₖ≥0 且 Σpₖ=1。' },
  'pdf': { name: '密度函数', text: '连续型 X 的分布函数可写成 F(x)=∫f(t)dt：f(x)≥0、∫f=1；P(a<X≤b)=∫ₐᵇ f(x)dx。单点概率为 0。' },
  'bernoulli': { name: '伯努利试验', text: '一次试验只有"成功（p）/失败（1-p）"两种结果；独立重复 n 次即 n 重伯努利试验。' },
  'binomial': { name: '二项分布 B(n,p)', text: 'n 重伯努利试验中成功次数的分布：P(X=k)=C(n,k)pᵏ(1-p)ⁿ⁻ᵏ，k=0,…,n。' },
  'poisson': { name: '泊松分布 P(λ)', text: '单位时间（面积）内随机事件发生次数的分布：P(X=k)=λᵏe^{-λ}/k!，E=D=λ。二项分布 n 大 p 时的近似。' },
  'hypergeometric': { name: '超几何分布', text: 'N 件含 M 件次品，任取 n 件中次品数 X 的分布：P(X=k)=C(M,k)C(N-M,n-k)/C(N,n)。不放回抽样。' },
  'geometric-dist': { name: '几何分布', text: '首次成功所需试验次数：P(X=k)=(1-p)^{k-1}p，k=1,2,…。具有无记忆性。' },
  'uniform-dist': { name: '均匀分布 U(a,b)', text: '[a,b] 上密度恒为 1/(b-a)；区间内任意等长子区间概率相等。E=(a+b)/2，D=(b-a)²/12。' },
  'exponential-dist': { name: '指数分布 E(θ)', text: '密度 f(x)=θe^{-θx}（x≥0），寿命/等待时间常用。E=1/θ，D=1/θ²，无记忆性。' },
  'normal-dist': { name: '正态分布 N(μ,σ²)', text: '密度峰在 μ、对称钟形；σ 决定胖瘦。X~N(μ,σ²) 时 Z=(X-μ)/σ~N(0,1)，查 Φ 表算概率。' },
  'standardization': { name: '标准化', text: 'Z=(X-μ)/σ 把一般正态化成标准正态，再查 Φ 表：P(a<X≤b)=Φ((b-μ)/σ)-Φ((a-μ)/σ)。' },

  /* ---------- 第 3 章 随机向量 ---------- */
  'joint-distribution': { name: '联合分布', text: '(X,Y) 同时取值的概率规律：离散型用联合分布列 pᵢⱼ=P(X=xᵢ,Y=yⱼ)，连续型用联合密度 f(x,y)（全平面积分=1）。' },
  'marginal-distribution': { name: '边缘分布', text: '把另一维全加掉/积掉得到的单维分布：pᵢ.=Σⱼpᵢⱼ；f_X(x)=∫f(x,y)dy。' },
  'conditional-distribution': { name: '条件分布', text: '固定 Y=yⱼ 时 X 的分布：P(X=xᵢ|Y=yⱼ)=pᵢⱼ/p.ⱼ。离散型条件分布列、连续型条件密度。' },
  'convolution': { name: '卷积公式', text: 'X,Y 独立时 Z=X+Y 的密度 f_Z(z)=∫f_X(x)f_Y(z-x)dx；离散型则是 p_Z(k)=Σp_X(i)p_Y(k-i)。' },

  /* ---------- 第 4 章 数字特征 ---------- */
  'expectation': { name: '数学期望', text: '加权平均：离散 E(X)=Σxₖpₖ；连续 E(X)=∫xf(x)dx。线性性：E(aX+b)=aE(X)+b，与独立性无关。' },
  'variance': { name: '方差', text: 'D(X)=E[(X-E(X))²]=E(X²)-E²(X)，刻画波动大小。D(aX+b)=a²D(X)；独立时 D(X±Y)=D(X)+D(Y)。' },
  'covariance': { name: '协方差', text: 'Cov(X,Y)=E[(X-E(X))(Y-E(Y))]=E(XY)-E(X)E(Y)。为正同向变化，为负反向，为 0 不线性相关。' },
  'correlation-coefficient': { name: '相关系数', text: 'ρ=Cov(X,Y)/(√D(X)√D(Y))，无量纲且 |ρ|≤1；|ρ|=1 当且仅当 X,Y 以概率 1 线性相关。ρ=0 称不相关（独立 ⇒ 不相关，反之不然）。' },

  /* ---------- 第 5 章 极限定理 ---------- */
  'chebyshev': { name: '切比雪夫不等式', text: '任意 X 有期望 μ 方差 σ²：P(|X-μ|≥ε)≤σ²/ε²，与分布形状无关的概率估计。' },
  'law-of-large-numbers': { name: '大数定律', text: '大量重复下频率/样本均值依概率稳定到真值：n→∞ 时频率 →p、X̄→μ。频率稳定性的理论依据。' },
  'clt': { name: '中心极限定理', text: '独立同分布、方差有限的 n 个变量之和（均值）近似正态：ΣXᵢ≈N(nμ,nσ²)。n 足够大时用 Φ 表近似计算。' },

  /* ---------- 第 6 章 抽样分布 ---------- */
  'population-sample': { name: '总体与样本', text: '总体是研究对象全体（常以分布刻画）；样本 X₁,…,Xₙ 独立同总体分布（简单随机样本）。' },
  'sample-variance': { name: '样本均值与样本方差', text: 'X̄=(1/n)ΣXᵢ；S²=(1/(n-1))Σ(Xᵢ-X̄)²。正态总体下 X̄~N(μ,σ²/n)，(n-1)S²/σ²~χ²(n-1)。' },
  'chi2': { name: 'χ² 分布', text: 'n 个独立标准正态的平方和 ~χ²(n)。可加性：χ²(m)+χ²(n)=χ²(m+n)；E=n，D=2n。' },
  't-dist': { name: 't 分布', text: 'T=Z/√(χ²(n)/n)~t(n)，Z~N(0,1)。n 大时接近 N(0,1)；σ 未知时对均值推断用它。' },
  'f-dist': { name: 'F 分布', text: 'F=(χ²(m)/m)/(χ²(n)/n)~F(m,n)；1/F(m,n)~F(n,m)。方差比推断用它。' },
  'quantile': { name: '分位数', text: '上侧 α 分位数 x_α 满足 P(X>x_α)=α。查表时注意自由度与 α 的位置（χ²、t、F 各有各的表）。' },

  /* ---------- 第 7 章 参数估计 ---------- */
  'point-estimation': { name: '点估计', text: '用样本构造统计量 θ̂ 去估计未知参数 θ。两大方法：矩估计与最大似然估计。' },
  'moment-estimation': { name: '矩估计', text: '令样本矩等于总体矩解出参数：如 E(X)=μ(θ)=X̄ 解出 θ̂。思想简单、不依赖分布假设的细节。' },
  'mle': { name: '最大似然估计', text: '让"已发生的样本出现概率最大"：写出似然函数 L(θ)=∏f(xᵢ;θ)，最大化得 θ̂。常取 lnL 求导。' },
  'unbiased': { name: '无偏性 / 有效性', text: 'E(θ̂)=θ 称无偏；无偏估计中方差更小者更有效。S²（除以 n-1）是方差的无偏估计。' },
  'confidence-interval': { name: '置信区间', text: '由样本算出的随机区间以置信度 1-α 盖住真参数。σ 已知用 Z=(X̄-μ)/(σ/√n)，σ 未知用 t=(X̄-μ)/(S/√n)。' },

  /* ---------- 第 8 章 假设检验 ---------- */
  'hypothesis-test': { name: '假设检验', text: '先立原假设 H₀，再看样本是否给出足够强的反对证据：小概率事件在一次试验中发生了就拒绝 H₀。' },
  'significance-level': { name: '显著性水平 α', text: '允许"错杀" H₀ 的概率上限，常取 0.05 或 0.01；它就是犯第一类错误的最大概率。' },
  'type1-2-error': { name: '第一 / 二类错误', text: '第一类：H₀ 真却拒绝（弃真，概率=α）；第二类：H₀ 假却不拒绝（取伪，概率=β）。样本量增大两者同时变小。' },
  'rejection-region': { name: '拒绝域', text: '使检验统计量落入就拒绝 H₀ 的样本取值区域，由 H₁ 的方向与 α 定：双侧 |z|>z_{α/2}，右侧 z>z_α，左侧 z<-z_α。' },
  'p-value': { name: 'P 值', text: '在 H₀ 成立时，出现比观测更极端结果的概率。P<α 就拒绝 H₀：数据对 H₀ 的反对足够强。' },
}

export const TERM_KEYS = Object.keys(TERMS)

/** 名词的题库归属：当前全部属概率统计题库；新增其他课程的名词时在此登记 */
export const TERM_COURSE_KEYS = { probstat: TERM_KEYS }
