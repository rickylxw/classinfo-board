/* analyzeBoardFile.js — 共享课件统一分析流水线（全班只分析一次，省 token）
 *
 * 触发时机：
 *   1. 负责人 / 管理员审核通过共享附件投稿时自动触发（仅 .pptx / .pdf）
 *   2. 负责人 / 管理员在学习助手中对未分析的共享课件手动点击「AI 分析并共享」
 *
 * 流程：下载已上架共享附件 → 解析为幻灯片/页 → 生成思维导图（有 AI 配置则走 AI 整理，
 * 否则本地算法兜底）+ 提炼考点/题目 → PUT /api/board/file/study 广播全班。 */
import { fetchBoardFileBlob, saveBoardFileStudy } from '../api.js'
import { parsePptx } from './engine/pptx.js'
import { parsePdf } from './engine/pdfdoc.js'
import * as SummaryBuilder from './engine/summary.js'
import * as KnowledgeExtractor from './engine/knowledge.js'
import { chatCompletion } from './engine/ai.js'
import { study } from './store.js'

const AI_MAP_SYSTEM = [
  '你是课程笔记助手。用户给出课件逐页大纲，请提炼为一张清晰的思维导图。',
  '只输出一个 JSON 对象，格式：{"name":"课件主题","children":[{"name":"要点","children":[{"name":"子要点"}]}]}。',
  '要求：层级最多 4 层；每个节点不超过 16 个字；合并同义重复内容；覆盖全部一级主题；不要输出 JSON 以外的任何文字。',
].join('\n')

export const isAnalyzableFile = name => /\.(pptx|pdf)$/i.test(String(name || ''))

/** 对单个已上架共享附件执行解析 + AI 思维导图/考点/题目整理，并发布到共享板 */
export async function analyzeAndPublishBoardFile(key, fileId, fileName, { onProgress, useAI = true } = {}) {
  if (!isAnalyzableFile(fileName)) return null
  const prog = msg => { if (onProgress) onProgress(msg) }

  prog(`正在下载「${fileName}」…`)
  const blob = await fetchBoardFileBlob(key, fileId)
  const baseName = String(fileName).replace(/\.(pptx|pdf)$/i, '')

  prog(`正在解析「${fileName}」…`)
  // parsePdf / JSZip 均可直接消费 Blob（parsePdf 内部自取 arrayBuffer）；两者都返回 { title, slides }
  const result = /\.pdf$/i.test(fileName)
    ? await parsePdf(blob, { fallbackName: baseName, onProgress: (i, n) => prog(`正在解析第 ${i} / ${n} 页…`) })
    : await parsePptx(blob, { onProgress: (i, n) => prog(`正在解析第 ${i} / ${n} 页…`) })
  const slides = result.slides
  if (!slides || !slides.length) throw new Error('未能从文件中提取到任何页面内容')
  // 扫描版/图片型文件整本无文字层：解析器只会给出「无文本」占位页
  const textLen = slides.reduce((n, s) =>
    n + (s.items || []).reduce((m, it) => m + String(it.text || '').length, 0)
      + (/无文本/.test(s.title) ? 0 : String(s.title || '').length), 0)
  if (!textLen) throw new Error('该文件没有文字层（扫描版/图片型），暂无法自动提取')

  // 本地兜底：思维导图 + 考点 + 题目（标题优先用解析器识别的文档标题）
  // 签名与引擎严格一致：buildTree(slides, deckTitle, opts) / linkQuestions(questions, points)
  const deckTitle = result.title || baseName
  let tree = SummaryBuilder.buildTree(slides, deckTitle, {
    condense: true, includeNotes: false, fallbackName: baseName,
  })
  let points = KnowledgeExtractor.extractLocal(slides)
  let questions = KnowledgeExtractor.linkQuestions(KnowledgeExtractor.extractQuestions(slides), points)

  const aiCfg = study.settings.ai || {}
  const aiReady = useAI && !!(aiCfg.baseUrl && aiCfg.apiKey && aiCfg.model)
  if (!aiReady) prog('未配置 AI——使用本地规则整理（设置中填好接口与 Key 可启用 AI 整理）')
  if (aiReady) {
    // chatCompletion(url, apiKey, body)——url = baseUrl + /chat/completions，body 含 model/messages
    const url = String(aiCfg.baseUrl).replace(/\/+$/, '') + '/chat/completions'
    // 1. AI 整理思维导图
    try {
      prog(`AI 正在构建「${deckTitle}」思维导图…`)
      const content = await chatCompletion(url, aiCfg.apiKey, {
        model: aiCfg.model,
        temperature: 0.3,
        messages: [
          { role: 'system', content: AI_MAP_SYSTEM },
          { role: 'user', content: `课件标题：${deckTitle}\n\n${SummaryBuilder.outlineText(slides)}` },
        ],
      })
      const jsonStr = (String(content || '').match(/\{[\s\S]*\}/) || [])[0]
      if (jsonStr) {
        const normalized = SummaryBuilder.normalizeAITree(JSON.parse(jsonStr))
        if (normalized && normalized.children && normalized.children.length) tree = normalized
      }
    } catch (e) {
      console.warn('[study] AI 思维导图降级为本地树:', e.message)
    }
    // 2. AI 提炼考点 + 题目：aiExtractAll(slides, deckTitle, cfg)
    try {
      prog(`AI 正在提炼「${deckTitle}」考点与题目…`)
      const res = await KnowledgeExtractor.aiExtractAll(slides, deckTitle, aiCfg)
      if (res && Array.isArray(res.points) && res.points.length) points = res.points
      if (res && Array.isArray(res.questions) && res.questions.length) questions = res.questions
    } catch (e) {
      console.warn('[study] AI 考点提取降级为本地:', e.message)
    }
  }

  const payload = {
    status: 'ready',
    analyzedAt: Date.now(),
    engine: aiReady ? 'ai' : 'local',
    aiModel: aiReady ? String(aiCfg.model || '') : '',
    tree,
    points,
    questions,
    slideCount: slides.length,
    err: '',
  }
  prog(`正在发布「${baseName}」分析结果给全班…`)
  await saveBoardFileStudy(key, fileId, payload)
  return payload
}
