import type { AttemptHighlight, Paragraph } from '../types'
import { tokenize, type Token } from './words'

export interface HighlightSpan {
  start: number
  end: number
  level: 1 | 2
}

export interface SentenceSegment {
  level: 0 | 1 | 2
  tokens: Token[]
}

/**
 * 1:1 字符归一化（长度严格不变，保证下标与原文一一对应），
 * 仅统一大小写、弯引号和破折号。
 */
function normalize1To1(text: string): string {
  return text
    .toLowerCase()
    .replace(/[’‘`´]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—−‐]/g, '-')
    .replace(/\u00a0/g, ' ')
}

function resolveHighlightPara(h: AttemptHighlight): number | null {
  if (typeof h.para === 'number' && Number.isFinite(h.para)) return h.para
  const raw = String(h.paragraph ?? '')
    .trim()
    .replace(/^(paragraph|para\.?)\s*/i, '')
    .toUpperCase()
  if (!raw) return null
  if (/^\d+$/.test(raw)) return Number(raw)
  if (raw.length === 1 && raw >= 'A' && raw <= 'Z') return raw.charCodeAt(0) - 64
  return null
}

function commonSuffixLen(a: string, b: string): number {
  let i = a.length - 1
  let j = b.length - 1
  let n = 0
  while (i >= 0 && j >= 0 && a[i] === b[j]) {
    n += 1
    i -= 1
    j -= 1
  }
  return n
}

function commonPrefixLen(a: string, b: string): number {
  const limit = Math.min(a.length, b.length)
  let n = 0
  while (n < limit && a[n] === b[n]) n += 1
  return n
}

function findBestMatch(
  normText: string,
  needle: string,
  before: string,
  after: string,
  charHint?: number | null,
): number {
  if (!needle) return -1
  const hits: number[] = []
  let from = 0
  while (from <= normText.length - needle.length) {
    const idx = normText.indexOf(needle, from)
    if (idx < 0) break
    hits.push(idx)
    from = idx + 1
  }
  if (!hits.length) return -1
  if (hits.length === 1) return hits[0]

  const normBefore = normalize1To1(before || '')
  const normAfter = normalize1To1(after || '')
  let bestIdx = hits[0]
  let bestScore = -Infinity

  for (const pos of hits) {
    const ctxBefore = normText.slice(Math.max(0, pos - normBefore.length), pos)
    const ctxAfter = normText.slice(
      pos + needle.length,
      Math.min(normText.length, pos + needle.length + normAfter.length),
    )
    let score =
      commonSuffixLen(ctxBefore, normBefore) * 4 + commonPrefixLen(ctxAfter, normAfter) * 4
    if (typeof charHint === 'number' && Number.isFinite(charHint)) {
      score -= Math.abs(pos - charHint) * 0.002
    }
    if (score > bestScore) {
      bestScore = score
      bestIdx = pos
    }
  }
  return bestIdx
}

/**
 * 将 attempt.highlights 中的原文划词（scope='article'）精准映射到每个句子内部的字符区间。
 */
export function buildSentenceHighlightMap(
  paragraphs: Paragraph[],
  highlights?: AttemptHighlight[] | null,
): Map<string, HighlightSpan[]> {
  const result = new Map<string, HighlightSpan[]>()
  if (!highlights?.length || !paragraphs.length) return result

  const byPara = new Map<number, AttemptHighlight[]>()
  const unlocated: AttemptHighlight[] = []
  for (const h of highlights) {
    if (!h || (h.scope && h.scope !== 'article')) continue
    if (!h.text || h.text.trim().length < 2) continue
    const paraNo = resolveHighlightPara(h)
    if (paraNo == null) {
      if (h.before || h.after) unlocated.push(h)
      continue
    }
    const list = byPara.get(paraNo)
    if (list) list.push(h)
    else byPara.set(paraNo, [h])
  }
  if (!byPara.size && !unlocated.length) return result

  for (const para of paragraphs) {
    const paraHls = byPara.get(para.no) ?? []
    if ((!paraHls.length && !unlocated.length) || !para.sentences.length) continue

    const ranges: { id: string; start: number; end: number }[] = []
    let joined = ''
    for (const s of para.sentences) {
      if (joined.length > 0) joined += ' '
      const start = joined.length
      joined += s.en
      ranges.push({ id: s.id, start, end: joined.length })
    }

    const normJoined = normalize1To1(joined)
    const levels = new Uint8Array(joined.length)

    const applyHighlight = (h: AttemptHighlight, requireContext: boolean) => {
      const needle = normalize1To1(h.text.trim())
      if (needle.length < 2) return
      const pos = findBestMatch(normJoined, needle, h.before ?? '', h.after ?? '', h.char)
      if (pos < 0) return
      if (requireContext) {
        const normBefore = normalize1To1(h.before ?? '')
        const normAfter = normalize1To1(h.after ?? '')
        const ctxBefore = normJoined.slice(Math.max(0, pos - normBefore.length), pos)
        const ctxAfter = normJoined.slice(
          pos + needle.length,
          Math.min(normJoined.length, pos + needle.length + normAfter.length),
        )
        const ctxMatch =
          commonSuffixLen(ctxBefore, normBefore) + commonPrefixLen(ctxAfter, normAfter)
        if (ctxMatch < 4) return
      }
      const lvl: 1 | 2 = h.level === 2 ? 2 : 1
      const end = Math.min(joined.length, pos + needle.length)
      for (let i = pos; i < end; i += 1) {
        if (lvl > levels[i]) levels[i] = lvl
      }
    }

    for (const h of paraHls) applyHighlight(h, false)
    for (const h of unlocated) applyHighlight(h, true)

    for (const r of ranges) {
      const spans: HighlightSpan[] = []
      let curStart = -1
      let curLvl: 0 | 1 | 2 = 0
      for (let i = r.start; i < r.end; i += 1) {
        const lvl = levels[i] as 0 | 1 | 2
        if (lvl !== curLvl) {
          if ((curLvl === 1 || curLvl === 2) && curStart >= 0) {
            spans.push({ start: curStart - r.start, end: i - r.start, level: curLvl })
          }
          curLvl = lvl
          curStart = lvl > 0 ? i : -1
        }
      }
      if ((curLvl === 1 || curLvl === 2) && curStart >= 0) {
        spans.push({ start: curStart - r.start, end: r.end - r.start, level: curLvl })
      }
      if (spans.length) result.set(r.id, spans)
    }
  }

  return result
}

/**
 * 将单句文本按划词区间切分为带层级的片段，每段内部仍保留完整的 tokenize 结果（兼容生词本下划线与点击查词）。
 */
export function segmentSentence(text: string, spans?: HighlightSpan[]): SentenceSegment[] {
  if (!spans?.length) {
    return [{ level: 0, tokens: tokenize(text) }]
  }
  const segments: SentenceSegment[] = []
  let cursor = 0
  for (const sp of spans) {
    const start = Math.max(cursor, Math.min(text.length, sp.start))
    const end = Math.max(start, Math.min(text.length, sp.end))
    if (start > cursor) {
      segments.push({ level: 0, tokens: tokenize(text.slice(cursor, start)) })
    }
    if (end > start) {
      segments.push({ level: sp.level, tokens: tokenize(text.slice(start, end)) })
    }
    cursor = end
  }
  if (cursor < text.length) {
    segments.push({ level: 0, tokens: tokenize(text.slice(cursor)) })
  }
  return segments
}
