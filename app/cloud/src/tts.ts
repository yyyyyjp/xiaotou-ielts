/**
 * Cloudflare Worker 侧语音合成（MiMo-V2.5-TTS + R2 懒缓存）、原声音频上传与 Range 播放、
 * 以及高频词书 / 剑雅原声听力包（deck）文本解析。
 *
 * 缓存 Key 与本地 FastAPI tts_service.py 保持完全一致：
 *   sha256("v2|mimo|" + voice + "|" + normRate + "|" + cleanedText).slice(0, 24) + ".mp3"
 */

export interface TtsEnv {
  BUCKET: R2Bucket
  MIMO_API_KEY?: string
  MIMO_BASE_URL?: string
}

export interface VoiceProfile {
  id: string
  label: string
  lang: string
  accent: string
  mimoModel: string
  mimoVoice: string
  sentencePrompt: string
  wordPrompt: string
}

export const DEFAULT_VOICE = 'ielts-uk-f'
export const DEFAULT_RATE = '+0%'
const TTS_MAX_CHARS = 600
const AUDIO_UPLOAD_MAX_BYTES = 50 * 1024 * 1024

export const IELTS_VOICES: VoiceProfile[] = [
  {
    id: 'ielts-uk-f',
    label: '英音女声 · 雅思讲座',
    lang: 'en-GB',
    accent: 'UK',
    mimoModel: 'mimo-v2.5-tts',
    mimoVoice: 'Chloe',
    sentencePrompt:
      'Speak in natural standard British English (RP accent) like a female IELTS Listening speaker. ' +
      'Use natural connected speech, weak forms, authentic sentence stress, and brief pauses at punctuation. ' +
      'Steady moderate exam pace, warm and clear, never robotic. ' +
      'Read the assistant text verbatim without adding, changing, or omitting any word.',
    wordPrompt:
      'Pronounce this English word or short phrase clearly in standard British English (RP accent) ' +
      'like an Oxford dictionary narrator. Natural, crisp, no extra words.',
  },
  {
    id: 'ielts-uk-m',
    label: '英音男声 · 雅思对话',
    lang: 'en-GB',
    accent: 'UK',
    mimoModel: 'mimo-v2.5-tts',
    mimoVoice: 'Dean',
    sentencePrompt:
      'Speak in natural standard British English (RP accent) like a male IELTS Listening speaker. ' +
      'Conversational yet clear articulation, natural linking and rhythm, brief natural pauses at clauses. ' +
      'Read the assistant text verbatim without adding, changing, or omitting any word.',
    wordPrompt:
      'Pronounce this English word or short phrase clearly in standard British English (RP accent) ' +
      'with a steady male voice. Natural, crisp, no extra words.',
  },
  {
    id: 'ielts-au-f',
    label: '澳音女声 · 雅思场景',
    lang: 'en-AU',
    accent: 'AU',
    mimoModel: 'mimo-v2.5-tts-voicedesign',
    mimoVoice: '',
    sentencePrompt:
      'A friendly Australian female speaker in her late 20s recording an IELTS Listening exam track. ' +
      'Authentic mild Australian English accent, natural connected speech, relaxed yet clear conversational pacing. ' +
      'Read the assistant text verbatim without adding, changing, or omitting any word.',
    wordPrompt:
      'A friendly Australian female speaker pronouncing this single English word or short phrase clearly ' +
      'in natural Australian English. Crisp, no extra words.',
  },
  {
    id: 'ielts-us-m',
    label: '北美男声 · 雅思学术',
    lang: 'en-US',
    accent: 'US',
    mimoModel: 'mimo-v2.5-tts',
    mimoVoice: 'Milo',
    sentencePrompt:
      'Speak in natural North American English like a university tutor in an IELTS Listening Part 3 discussion. ' +
      'Natural connected speech, smooth phrasing, authentic intonation and steady pacing. ' +
      'Read the assistant text verbatim without adding, changing, or omitting any word.',
    wordPrompt:
      'Pronounce this English word or short phrase clearly in natural North American English. ' +
      'Crisp, no extra words.',
  },
]

const VOICE_MAP = new Map<string, VoiceProfile>(IELTS_VOICES.map((v) => [v.id, v]))

// 兼容旧版 Edge 音色 ID，云端自动映射到最相近的 MiMo 雅思音色
const LEGACY_MAP: Record<string, string> = {
  'en-GB-SoniaNeural': 'ielts-uk-f',
  'en-GB-LibbyNeural': 'ielts-uk-f',
  'en-GB-MaisieNeural': 'ielts-uk-f',
  'en-GB-RyanNeural': 'ielts-uk-m',
  'en-GB-ThomasNeural': 'ielts-uk-m',
  'en-AU-NatashaNeural': 'ielts-au-f',
  'en-AU-WilliamNeural': 'ielts-uk-m',
}

const MIME_BY_EXT: Record<string, string> = {
  '.mp3': 'audio/mpeg',
  '.m4a': 'audio/mp4',
  '.mp4': 'audio/mp4',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.webm': 'audio/webm',
}

const EXT_BY_MIME: Record<string, string> = {
  'audio/mpeg': '.mp3',
  'audio/mp3': '.mp3',
  'audio/mp4': '.m4a',
  'audio/x-m4a': '.m4a',
  'audio/wav': '.wav',
  'audio/x-wav': '.wav',
  'audio/ogg': '.ogg',
  'audio/webm': '.webm',
}

export function listVoicesPayload(env: TtsEnv) {
  const mimoEnabled = Boolean((env.MIMO_API_KEY ?? '').trim())
  return {
    default: DEFAULT_VOICE,
    rate: DEFAULT_RATE,
    provider: mimoEnabled ? 'mimo' : 'browser',
    mimoEnabled,
    items: IELTS_VOICES.map(({ id, label, lang, accent }) => ({ id, label, lang, accent })),
  }
}

export function resolveVoiceProfile(rawVoice: string): VoiceProfile {
  const trimmed = (rawVoice || DEFAULT_VOICE).trim()
  const mappedId = LEGACY_MAP[trimmed] ?? trimmed
  return VOICE_MAP.get(mappedId) ?? IELTS_VOICES[0]
}

export function cleanTtsText(text: string): string {
  return (text || '')
    .trim()
    .replace(/\{\{([^}]*)\}\}/g, '$1')
    .replace(/\u2014/g, ' — ')
    .replace(/\u2013/g, ' - ')
    .replace(/\s+/g, ' ')
    .trim()
}

function isShortWord(text: string): boolean {
  const words = text.match(/[A-Za-z0-9'’-]+/g) ?? []
  return words.length <= 3 && !/[.!?,;:]/.test(text)
}

function normalizeRate(rate: string): string {
  const r = (rate || DEFAULT_RATE).trim()
  return r === '0%' ? '+0%' : r
}

async function sha256Hex(input: string | ArrayBuffer): Promise<string> {
  const data = typeof input === 'string' ? new TextEncoder().encode(input) : input
  const hash = await crypto.subtle.digest('SHA-256', data)
  const bytes = new Uint8Array(hash)
  let hex = ''
  for (let i = 0; i < bytes.length; i += 1) {
    hex += bytes[i].toString(16).padStart(2, '0')
  }
  return hex
}

function decodeBase64(b64: string): ArrayBuffer {
  const bin = atob(b64)
  const buf = new ArrayBuffer(bin.length)
  const out = new Uint8Array(buf)
  for (let i = 0; i < bin.length; i += 1) {
    out[i] = bin.charCodeAt(i)
  }
  return buf
}

export async function ttsCacheKey(text: string, voiceId: string, rate: string): Promise<string> {
  const cleaned = cleanTtsText(text)
  const normRate = normalizeRate(rate)
  const hex = await sha256Hex(`v2|mimo|${voiceId}|${normRate}|${cleaned}`)
  return `audio/${hex.slice(0, 24)}.mp3`
}

async function synthesizeWithMimo(
  env: TtsEnv,
  text: string,
  profile: VoiceProfile,
): Promise<ArrayBuffer> {
  const apiKey = (env.MIMO_API_KEY ?? '').trim()
  if (!apiKey) throw new Error('MIMO_API_KEY 未配置')
  const baseUrl = ((env.MIMO_BASE_URL ?? '').trim() || 'https://api.xiaomimimo.com/v1').replace(/\/+$/, '')

  const audioCfg: Record<string, string> = { format: 'mp3' }
  if (profile.mimoVoice) audioCfg.voice = profile.mimoVoice

  const prompt = isShortWord(text) ? profile.wordPrompt : profile.sentencePrompt
  const body = JSON.stringify({
    model: profile.mimoModel,
    messages: [
      { role: 'user', content: prompt },
      { role: 'assistant', content: text },
    ],
    audio: audioCfg,
  })

  let lastErr: unknown = null
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const res = await fetch(`${baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body,
      })
      if (!res.ok) {
        const errText = await res.text().catch(() => '')
        throw new Error(`MiMo HTTP ${res.status}: ${errText.slice(0, 200)}`)
      }
      const data = (await res.json()) as {
        choices?: { message?: { audio?: { data?: string } } }[]
      }
      const b64 = data.choices?.[0]?.message?.audio?.data ?? ''
      if (!b64) throw new Error('MiMo 返回缺少 audio.data')
      const bytes = decodeBase64(b64)
      if (bytes.byteLength <= 1024) throw new Error(`MiMo 返回音频过小 (${bytes.byteLength}B)`)
      return bytes
    } catch (err) {
      lastErr = err
      if (attempt === 0) {
        await new Promise((r) => setTimeout(r, 600))
      }
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error('MiMo 合成失败')
}

export async function handleTtsAudioRequest(
  req: Request,
  env: TtsEnv,
  url: URL,
  isAuthenticated: boolean,
): Promise<Response> {
  const rawText = (url.searchParams.get('text') ?? '').trim()
  const cleaned = cleanTtsText(rawText)
  if (!cleaned) {
    return new Response(JSON.stringify({ detail: 'missing text' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
    })
  }
  if (cleaned.length > TTS_MAX_CHARS) {
    return new Response(JSON.stringify({ detail: '文本过长' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
    })
  }

  const rawVoice = (url.searchParams.get('voice') ?? DEFAULT_VOICE).trim()
  const rate = normalizeRate(url.searchParams.get('rate') ?? DEFAULT_RATE)
  const profile = resolveVoiceProfile(rawVoice)
  const key = await ttsCacheKey(cleaned, profile.id, rate)

  // 1. 先查 R2 持久化缓存（命中直接 0 延迟返回，不消耗任何 MiMo token）
  const cached = await env.BUCKET.get(key)
  if (cached) {
    return new Response(cached.body, {
      status: 200,
      headers: {
        'Content-Type': 'audio/mpeg',
        'Cache-Control': 'public, max-age=31536000, immutable',
        'Accept-Ranges': 'bytes',
        'X-TTS-Cache': 'HIT',
        'X-TTS-Voice': profile.id,
      },
    })
  }

  // 2. 兼容旧版 R2 缓存命名兜底
  const legacyObj = await env.BUCKET.get(`audio/${encodeURIComponent(`${rawVoice}|${rate}|${rawText}`)}.mp3`)
  if (legacyObj) {
    return new Response(legacyObj.body, {
      status: 200,
      headers: {
        'Content-Type': 'audio/mpeg',
        'Cache-Control': 'public, max-age=31536000, immutable',
        'Accept-Ranges': 'bytes',
        'X-TTS-Cache': 'HIT-LEGACY',
      },
    })
  }

  // 3. 未命中缓存：必须已登录，避免陌生人刷爆 MiMo API 额度
  if (!isAuthenticated) {
    return new Response(JSON.stringify({ detail: '请先登录后生成语音' }), {
      status: 401,
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
    })
  }

  if (!(env.MIMO_API_KEY ?? '').trim()) {
    return new Response(JSON.stringify({ detail: '云端尚未配置 MIMO_API_KEY，已降级为浏览器朗读' }), {
      status: 503,
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
    })
  }

  try {
    const mp3 = await synthesizeWithMimo(env, cleaned, profile)
    await env.BUCKET.put(key, mp3, {
      httpMetadata: {
        contentType: 'audio/mpeg',
        cacheControl: 'public, max-age=31536000, immutable',
      },
      customMetadata: {
        provider: 'mimo',
        voice: profile.id,
      },
    })
    return new Response(mp3, {
      status: 200,
      headers: {
        'Content-Type': 'audio/mpeg',
        'Content-Length': String(mp3.byteLength),
        'Cache-Control': 'public, max-age=31536000, immutable',
        'Accept-Ranges': 'bytes',
        'X-TTS-Cache': 'MISS',
        'X-TTS-Voice': profile.id,
      },
    })
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'TTS 合成失败'
    return new Response(JSON.stringify({ detail: msg }), {
      status: 503,
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
    })
  }
}

function guessMimeFromKey(key: string): string {
  const m = /\.[a-z0-9]+$/i.exec(key)
  return m ? (MIME_BY_EXT[m[0].toLowerCase()] ?? 'audio/mpeg') : 'audio/mpeg'
}

/**
 * 从 R2 返回音频并原生支持 HTTP Range (206 Partial Content)，
 * 让整段剑雅听力原声 MP3 在 Chrome / Safari 上都能精准拖拽到 audioStart ~ audioEnd。
 */
export async function serveR2Audio(req: Request, bucket: R2Bucket, r2Key: string): Promise<Response> {
  const rangeHeader = req.headers.get('range')
  const contentType = guessMimeFromKey(r2Key)

  if (rangeHeader) {
    const head = await bucket.head(r2Key)
    if (!head) {
      return new Response(JSON.stringify({ detail: '音频未缓存' }), {
        status: 404,
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
      })
    }
    const total = head.size
    const m = /^bytes=(\d*)-(\d*)$/i.exec(rangeHeader.trim())
    if (m) {
      let start = m[1] ? Number(m[1]) : 0
      let end = m[2] ? Number(m[2]) : total - 1
      if (!m[1] && m[2]) {
        const suffix = Number(m[2])
        start = Math.max(0, total - suffix)
        end = total - 1
      }
      if (Number.isNaN(start) || Number.isNaN(end) || start < 0 || start >= total || end < start) {
        return new Response(null, {
          status: 416,
          headers: { 'Content-Range': `bytes */${total}` },
        })
      }
      end = Math.min(end, total - 1)
      const length = end - start + 1
      const obj = await bucket.get(r2Key, { range: { offset: start, length } })
      if (!obj) {
        return new Response(JSON.stringify({ detail: '音频未缓存' }), {
          status: 404,
          headers: { 'Content-Type': 'application/json; charset=utf-8' },
        })
      }
      return new Response(obj.body, {
        status: 206,
        headers: {
          'Content-Type': obj.httpMetadata?.contentType || contentType,
          'Content-Length': String(length),
          'Content-Range': `bytes ${start}-${end}/${total}`,
          'Accept-Ranges': 'bytes',
          'Cache-Control': 'public, max-age=31536000, immutable',
        },
      })
    }
  }

  const obj = await bucket.get(r2Key)
  if (!obj) {
    return new Response(JSON.stringify({ detail: '音频未缓存' }), {
      status: 404,
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
    })
  }
  return new Response(obj.body, {
    status: 200,
    headers: {
      'Content-Type': obj.httpMetadata?.contentType || contentType,
      'Content-Length': String(obj.size),
      'Accept-Ranges': 'bytes',
      'Cache-Control': 'public, max-age=31536000, immutable',
    },
  })
}

export async function handleAudioUploadRequest(req: Request, env: TtsEnv, url: URL): Promise<Response> {
  const lenHeader = Number(req.headers.get('content-length') ?? '0')
  if (lenHeader > AUDIO_UPLOAD_MAX_BYTES) {
    return new Response(JSON.stringify({ detail: '单个音频文件不能超过 50MB' }), {
      status: 413,
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
    })
  }

  const buf = await req.arrayBuffer()
  if (!buf.byteLength) {
    return new Response(JSON.stringify({ detail: '音频内容为空' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
    })
  }
  if (buf.byteLength > AUDIO_UPLOAD_MAX_BYTES) {
    return new Response(JSON.stringify({ detail: '单个音频文件不能超过 50MB' }), {
      status: 413,
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
    })
  }

  const rawName = decodeURIComponent(
    url.searchParams.get('filename') ?? req.headers.get('x-filename') ?? '',
  ).trim()
  const extMatch = /\.[a-z0-9]+$/i.exec(rawName)
  let ext = extMatch ? extMatch[0].toLowerCase() : ''
  const ct = (req.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase()
  if (!MIME_BY_EXT[ext]) {
    ext = EXT_BY_MIME[ct] ?? '.mp3'
  }
  const contentType = MIME_BY_EXT[ext] ?? 'audio/mpeg'
  const hex = await sha256Hex(buf)
  const storedName = `${hex.slice(0, 24)}${ext}`
  const r2Key = `audio/uploads/${storedName}`

  const existing = await env.BUCKET.head(r2Key)
  if (!existing) {
    await env.BUCKET.put(r2Key, buf, {
      httpMetadata: {
        contentType,
        cacheControl: 'public, max-age=31536000, immutable',
      },
    })
  }

  return new Response(
    JSON.stringify({
      url: `/api/audio/uploads/${storedName}`,
      key: `uploads/${storedName}`,
      size: buf.byteLength,
      contentType,
    }),
    {
      status: 200,
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
    },
  )
}

// ── 高频词书 / 挖空文本解析（与 app/server/parser.py 对齐） ──────────────────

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

export interface ParsedDeckRow {
  word: string
  sentence: string
  translation: string
  meaning: string
  answers: string[]
}

export function parseDeckText(raw: string): ParsedDeckRow[] {
  const rows = parseCsvRows(raw)
  const out: ParsedDeckRow[] = []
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
      MARK_RE.lastIndex = 0
      let m = MARK_RE.exec(marked)
      while (m) {
        const w = (m[1] || m[2] || '').trim()
        if (w) answers.push(w)
        m = MARK_RE.exec(marked)
      }
      text = marked.replace(MARK_RE, (_all, g1, g2) => String(g1 || g2 || '').trim())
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
