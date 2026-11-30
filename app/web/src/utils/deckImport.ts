/**
 * 前端词书与剑雅原声听力包解析工具：
 * 1) 高频词书文本（CSV / TSV / TXT / {{挖空词}} 内联标记）
 * 2) 剑雅原声字幕（SRT / VTT / LRC / JSON 时间轴，支持双语字幕与说话人提取）
 */

import type { DeckItem } from '../types'

const CN_RE = /[\u4e00-\u9fa5]/
const WORD_RE = /[A-Za-z][A-Za-z'’-]*/g
const HEADER_RE =
  /^(单词|词汇|例句|句子|翻译|释义|词性|音标|编号|序号|word|sentence|example|translation|meaning|pos|phonetic|no)$/i
const MARK_RE = /\{\{([^}]+)\}\}|\[\[([^\]]+)\]\]/g
const STOP_WORDS = new Set(
  `a an the of to in on at for and or but is are was were be been being it its this that these those
  with by as from i you he she we they my your his her our their me him them us do does did have has had
  will would can could should may might must not no so if than then there here what which who when where
  how very too also just about into over after before more most some any all one two three`
    .trim()
    .split(/\s+/),
)

function parseCsvRows(raw: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let inQuote = false
  const s = raw.replace(/\r\n/g, '\n').replace(/\r/g, '\n')
  for (let i = 0; i < s.length; i += 1) {
    const c = s[i]
    if (inQuote) {
      if (c === '"') {
        if (i + 1 < s.length && s[i + 1] === '"') {
          cell += '"'
          i += 1
          continue
        }
        inQuote = false
        continue
      }
      cell += c
      continue
    }
    if (c === '"') {
      inQuote = true
      continue
    }
    if (c === ',' || c === '\t' || c === '|' || c === ';') {
      row.push(cell)
      cell = ''
      continue
    }
    if (c === '\n') {
      row.push(cell)
      rows.push(row)
      row = []
      cell = ''
      continue
    }
    cell += c
  }
  if (cell || row.length) {
    row.push(cell)
    rows.push(row)
  }
  return rows.map((r) => r.map((x) => x.trim()).filter(Boolean)).filter((r) => r.length > 0)
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function containsWord(text: string, word: string): boolean {
  if (!word) return false
  return new RegExp(`(?<![A-Za-z])${escapeRegExp(word)}(?![A-Za-z])`, 'i').test(text)
}

function pickKeyWord(sentence: string): string {
  const words = sentence.match(WORD_RE) ?? []
  const cands = words.filter((w) => w.length >= 4 && !STOP_WORDS.has(w.toLowerCase()))
  if (!cands.length) return words[0] ?? ''
  let best = cands[0]
  for (const w of cands) {
    if (w.length >= best.length) best = w
  }
  return best
}

function extractInlineMarks(raw: string): { text: string; answers: string[] } {
  const answers: string[] = []
  MARK_RE.lastIndex = 0
  let m = MARK_RE.exec(raw)
  while (m) {
    const w = (m[1] || m[2] || '').trim()
    if (w) answers.push(w)
    m = MARK_RE.exec(raw)
  }
  const text = raw
    .replace(MARK_RE, (_all, g1, g2) => String(g1 || g2 || '').trim())
    .replace(/\s+/g, ' ')
    .trim()
  return { text, answers }
}

/** 预览高频词书 / 挖空句子文本，返回规范化 DeckItem[] */
export function parseVocabDeckText(raw: string): DeckItem[] {
  const trimmed = raw.trim()
  if (!trimmed) return []

  // 也允许直接粘贴 JSON 数组
  if (trimmed.startsWith('[')) {
    try {
      const parsed = JSON.parse(trimmed)
      if (Array.isArray(parsed)) {
        return normalizeJsonDeckItems(parsed)
      }
    } catch {
      /* fallback to CSV/TXT */
    }
  }

  const rows = parseCsvRows(raw)
  const out: DeckItem[] = []
  let headerSkipped = false
  for (const fields of rows) {
    if (!headerSkipped && fields.length >= 2 && fields.every((c) => HEADER_RE.test(c))) {
      headerSkipped = true
      continue
    }
    let text = ''
    let answers: string[] = []
    const marked = fields.find((f) => {
      MARK_RE.lastIndex = 0
      return MARK_RE.test(f)
    })
    if (marked) {
      const ext = extractInlineMarks(marked)
      text = ext.text
      answers = ext.answers
    }
    if (!text) {
      const enSentences = fields.filter(
        (f) => !CN_RE.test(f) && ((f.match(WORD_RE) ?? []).length >= 4 || /[.?!]\s*$/.test(f)),
      )
      if (enSentences.length) {
        text = enSentences.reduce((a, b) => (b.length > a.length ? b : a))
      } else {
        const enAny = fields.filter((f) => !CN_RE.test(f))
        text = enAny.length ? enAny.reduce((a, b) => (b.length > a.length ? b : a)) : fields[0]
      }
    }
    text = text.replace(/\s+/g, ' ').trim()
    if (!text) continue

    const cnFields = fields.filter((f) => CN_RE.test(f) && f !== text).sort((a, b) => b.length - a.length)
    const translation = cnFields[0] ?? ''
    const meaning = cnFields.length > 1 ? cnFields[cnFields.length - 1] : ''

    if (!answers.length) {
      const pool = fields.filter((f) => f !== text && f !== translation && f !== meaning && !CN_RE.test(f))
      const hit = pool.find((c) => containsWord(text, c))
      const ans = hit || pickKeyWord(text)
      if (ans) answers = [ans]
    }
    if (!answers.some((a) => containsWord(text, a))) {
      const kw = pickKeyWord(text)
      answers = kw ? [kw] : []
    }
    const seen = new Set<string>()
    const uniq: string[] = []
    for (const a of answers) {
      const k = a.toLowerCase()
      if (!seen.has(k) && containsWord(text, a)) {
        seen.add(k)
        uniq.push(a)
      }
    }
    if (!uniq.length) continue
    out.push({
      word: uniq[0],
      sentence: text,
      translation,
      meaning,
      answers: uniq,
    })
  }
  return out
}

function parseTimestamp(ts: string): number {
  const clean = ts.trim().replace(',', '.')
  const parts = clean.split(':').map(Number)
  if (parts.some((n) => Number.isNaN(n))) return 0
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2]
  if (parts.length === 2) return parts[0] * 60 + parts[1]
  return parts[0] ?? 0
}

function splitSpeaker(line: string): { speaker: string; text: string } {
  const m = /^([A-Z][A-Za-z0-9 ._-]{0,18}):\s+(.+)$/.exec(line.trim())
  if (m) return { speaker: m[1].trim(), text: m[2].trim() }
  return { speaker: '', text: line.trim() }
}

function normalizeJsonDeckItems(arr: unknown[]): DeckItem[] {
  const out: DeckItem[] = []
  for (const raw of arr) {
    if (!raw || typeof raw !== 'object') continue
    const r = raw as Record<string, unknown>
    const rawSentence = String(r.sentence ?? r.en ?? r.text ?? '').trim()
    const ext = extractInlineMarks(rawSentence)
    const explicitAnswers = Array.isArray(r.answers)
      ? r.answers.map((a) => String(a).trim()).filter(Boolean)
      : []
    const answers = explicitAnswers.length ? explicitAnswers : ext.answers
    const word = String(r.word ?? answers[0] ?? '').trim()
    if (!ext.text && !word) continue

    const startRaw = r.audioStart ?? r.start
    const endRaw = r.audioEnd ?? r.end
    const audioStart = typeof startRaw === 'number' && Number.isFinite(startRaw) ? startRaw : undefined
    const audioEnd = typeof endRaw === 'number' && Number.isFinite(endRaw) ? endRaw : undefined

    out.push({
      word,
      sentence: ext.text,
      translation: String(r.translation ?? r.zh ?? '').trim(),
      meaning: String(r.meaning ?? r.gloss ?? '').trim(),
      audio: String(r.audio ?? '').trim() || undefined,
      audioStart,
      audioEnd,
      speaker: String(r.speaker ?? '').trim() || undefined,
      answers: answers.length ? answers : word ? [word] : [],
    })
  }
  return out
}

/**
 * 解析剑雅原声字幕（支持 SRT / VTT / LRC / JSON 时间轴）：
 * - 自动拆分说话人（如 "Woman: ..."）
 * - 自动识别双语字幕中的中文译文
 * - 支持 {{word}} 标空；不标空时由听写引擎自动挖空
 */
export function parseListeningTranscript(raw: string): DeckItem[] {
  const trimmed = raw.trim()
  if (!trimmed) return []

  // 1. JSON 数组
  if (trimmed.startsWith('[')) {
    try {
      const parsed = JSON.parse(trimmed)
      if (Array.isArray(parsed)) return normalizeJsonDeckItems(parsed)
    } catch {
      /* continue */
    }
  }

  const normalized = trimmed.replace(/\r\n/g, '\n').replace(/\r/g, '\n')

  // 2. SRT / WebVTT
  const timeRangeRe =
    /(\d{1,2}:\d{2}(?::\d{2})?[.,]\d{1,3})\s*-->\s*(\d{1,2}:\d{2}(?::\d{2})?[.,]\d{1,3})/
  if (timeRangeRe.test(normalized)) {
    const blocks = normalized.replace(/^WEBVTT[^\n]*\n+/i, '').split(/\n{2,}/)
    const out: DeckItem[] = []
    for (const block of blocks) {
      const lines = block
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean)
      const timeIdx = lines.findIndex((l) => timeRangeRe.test(l))
      if (timeIdx < 0) continue
      const m = timeRangeRe.exec(lines[timeIdx])
      if (!m) continue
      const audioStart = Number(parseTimestamp(m[1]).toFixed(2))
      const audioEnd = Number(parseTimestamp(m[2]).toFixed(2))
      const textLines = lines
        .slice(timeIdx + 1)
        .map((l) => l.replace(/<[^>]+>/g, '').trim())
        .filter(Boolean)
      if (!textLines.length) continue

      const enLines: string[] = []
      const zhLines: string[] = []
      for (const l of textLines) {
        const hasEn = /[A-Za-z]/.test(l)
        const hasCn = CN_RE.test(l)
        if (hasCn && !hasEn) zhLines.push(l)
        else enLines.push(l)
      }
      const rawEn = enLines.join(' ').replace(/\s+/g, ' ').trim()
      if (!rawEn) continue

      const { speaker, text: withoutSpeaker } = splitSpeaker(rawEn)
      const { text, answers } = extractInlineMarks(withoutSpeaker)
      if (!text) continue

      out.push({
        word: answers[0] ?? '',
        sentence: text,
        translation: zhLines.join(' '),
        speaker: speaker || undefined,
        audioStart,
        audioEnd: audioEnd > audioStart ? audioEnd : undefined,
        answers,
      })
    }
    return out
  }

  // 3. LRC 格式: [mm:ss.xx] sentence
  const lrcRe = /^\[(\d{1,2}:\d{2}(?:\.\d{1,3})?)\]\s*(.+)$/
  const lrcEntries: { start: number; raw: string }[] = []
  for (const line of normalized.split('\n')) {
    const m = lrcRe.exec(line.trim())
    if (m) {
      lrcEntries.push({ start: Number(parseTimestamp(m[1]).toFixed(2)), raw: m[2].trim() })
    }
  }
  if (lrcEntries.length) {
    const out: DeckItem[] = []
    for (let i = 0; i < lrcEntries.length; i += 1) {
      const cur = lrcEntries[i]
      const next = lrcEntries[i + 1]
      const { speaker, text: withoutSpeaker } = splitSpeaker(cur.raw)
      const { text, answers } = extractInlineMarks(withoutSpeaker)
      if (!text || !/[A-Za-z]/.test(text)) continue
      out.push({
        word: answers[0] ?? '',
        sentence: text,
        speaker: speaker || undefined,
        audioStart: cur.start,
        audioEnd: next && next.start > cur.start ? next.start : undefined,
        answers,
      })
    }
    return out
  }

  // 4. 回退：纯文本逐行作为句子
  return parseVocabDeckText(raw)
}
