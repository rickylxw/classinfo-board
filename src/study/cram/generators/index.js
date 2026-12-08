/* index.js — 题型注册表 + 模拟卷组卷。 */
import { makeRnd, mulberry32 } from '../rng.js'
import { CH1_TYPES } from './ch1.js'
import { CH2_TYPES } from './ch2.js'
import { CH3_TYPES } from './ch3.js'
import { CH4_TYPES } from './ch4.js'
import { CH5_TYPES } from './ch5.js'
import { CH6_TYPES } from './ch6.js'
import { CH7_TYPES } from './ch7.js'
import { CH8_TYPES } from './ch8.js'

export const CHAPTERS = [
  { ch: 1, name: '第1章 随机事件及其概率' },
  { ch: 2, name: '第2章 随机变量及其概率分布' },
  { ch: 3, name: '第3章 随机向量及其概率分布' },
  { ch: 4, name: '第4章 随机变量的数字特征' },
  { ch: 5, name: '第5章 极限定理' },
  { ch: 6, name: '第6章 抽样分布' },
  { ch: 7, name: '第7章 参数估计' },
  { ch: 8, name: '第8章 假设检验' },
]

export const ALL_TYPES = [
  ...CH1_TYPES, ...CH2_TYPES, ...CH3_TYPES,
  ...CH4_TYPES, ...CH5_TYPES, ...CH6_TYPES,
  ...CH7_TYPES, ...CH8_TYPES,
]

export const TYPE_INDEX = Object.fromEntries(ALL_TYPES.map(t => [t.id, t]))

/** 按题型 id + 种子生成题目（纯函数，同 id+seed 恒同题） */
export function genQuestion(typeId, seed) {
  const t = TYPE_INDEX[typeId]
  if (!t) return null
  return t.gen(makeRnd(seed))
}

/* 模拟卷槽位：概念判断开场 + 每章一道计算大题（与考试题型分布对齐） */
export const EXAM_SLOTS = [
  'c1-tf', 'c1-ball', 'c2-binom', 'c2-normal', 'c3-joint',
  'c4-ed', 'c5-clt', 'c6-stat', 'c7-ci', 'c8-utest',
]

/** 由卷号种子组卷：槽位种子由卷号确定性派生，同卷号恒同卷 */
export function buildExam(examSeed) {
  return EXAM_SLOTS.map((typeId, i) => {
    const seed = Math.floor(mulberry32((examSeed + i * 0x9E3779B9) >>> 0)() * 2 ** 31)
    return { typeId, seed, q: genQuestion(typeId, seed) }
  })
}
