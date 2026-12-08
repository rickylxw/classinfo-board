/* rng.js — 种子随机数（mulberry32）：同一种子 ⟺ 同一道题与同一份答案。
 * 题号即种子，写进链接（?cram=题型:种子）就能精确复现给同学或老师。 */

/** mulberry32 种子随机：返回 [0,1) 的伪随机序列，seed 相同则序列完全一致 */
export function mulberry32(seed) {
  let a = (seed >>> 0) || 1
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** 出题用随机工具集：int 含两端，pick 取一个，shuffle 洗牌（不改原数组） */
export function makeRnd(seed) {
  const next = mulberry32(seed)
  return {
    next,
    prob: () => next(),
    int: (a, b) => a + Math.floor(next() * (b - a + 1)),
    pick: arr => arr[Math.floor(next() * arr.length)],
    shuffle(arr) {
      const out = arr.slice()
      for (let i = out.length - 1; i > 0; i--) {
        const j = Math.floor(next() * (i + 1))
        ;[out[i], out[j]] = [out[j], out[i]]
      }
      return out
    },
  }
}

/** 下一题的新种子（跨题用真随机，仅用于生成题号） */
export function newSeed() {
  return Math.floor(Math.random() * 2 ** 31)
}
