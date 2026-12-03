import { aiConfig, isAiConfigured, type AiTranslateConfig } from '../aiConfig'

export type TranslateProvider = 'ai' | 'mymemory'

export interface TranslateResult {
  text: string
  provider: TranslateProvider
  label: string
}

export interface TranslateOptions {
  text: string
  context?: string
  signal?: AbortSignal
  forceRefresh?: boolean
  onChunk?: (accumulated: string) => void
}

const sessionCache = new Map<string, TranslateResult>()

export function resolveChatEndpoint(baseUrl: string): string {
  const clean = baseUrl.trim().replace(/\/+$/, '')
  if (!clean) return ''
  if (/\/chat\/completions$/i.test(clean)) return clean
  return `${clean}/chat/completions`
}

function makeCacheKey(providerKey: string, text: string, context?: string): string {
  const t = text.trim().toLowerCase()
  const c = (context ?? '').trim().toLowerCase()
  return `${providerKey}::${t}::${c}`
}

function formatApiError(status: number, rawBody: string): string {
  let detail = ''
  try {
    const parsed = JSON.parse(rawBody) as { error?: { message?: string }; message?: string }
    detail = parsed?.error?.message || parsed?.message || ''
  } catch {
    detail = rawBody.slice(0, 140).trim()
  }
  if (status === 401 || status === 403) {
    return `API 鉴权失败（${status}），请检查 API Key 是否正确或有额度。`
  }
  if (status === 404) {
    return `接口地址或模型不存在（404），请检查 Base URL 与模型名称。`
  }
  if (status === 429) {
    return `请求过于频繁或额度不足（429）${detail ? `：${detail}` : ''}`
  }
  return `请求失败（${status}）${detail ? `：${detail}` : ''}`
}

function buildMessages(text: string, context?: string) {
  const cleanText = text.trim()
  const cleanCtx = (context ?? '').trim()
  const hasDistinctContext =
    Boolean(cleanCtx) && cleanCtx.toLowerCase() !== cleanText.toLowerCase()

  const system = [
    '你是一位专业且克制的雅思阅读精读助教，负责把用户划选的英文句子或短语翻译成自然准确的中文。',
    '要求：',
    '1. 只输出翻译结果本身，不要客套话、开场白或多余标签；',
    '2. 译文需贴合学术阅读语境，兼顾准确性与中文流畅度；',
    '3. 若划选内容是结构较复杂的长难句（包含从句、插入语、倒装或复杂修饰），可在完整译文后空一行，补充 1 句简短的意群/句法提示（不超过 45 字）；短语或简单句只给译文即可。',
  ].join('\n')

  const user = hasDistinctContext
    ? `所在完整原句：\n${cleanCtx}\n\n请重点翻译以下划选部分：\n${cleanText}`
    : `请翻译以下英文：\n${cleanText}`

  return [
    { role: 'system', content: system },
    { role: 'user', content: user },
  ]
}

async function readSseStream(
  resp: Response,
  onChunk?: (accumulated: string) => void,
): Promise<string> {
  if (!resp.body) {
    const data = (await resp.json()) as {
      choices?: { message?: { content?: string } }[]
    }
    const text = (data.choices?.[0]?.message?.content ?? '').trim()
    if (text) onChunk?.(text)
    return text
  }

  const reader = resp.body.getReader()
  const decoder = new TextDecoder('utf-8')
  let buffer = ''
  let accumulated = ''

  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })
    const lines = buffer.split(/\r?\n/)
    buffer = lines.pop() ?? ''

    for (const rawLine of lines) {
      const line = rawLine.trim()
      if (!line || line.startsWith(':')) continue
      if (!line.startsWith('data:')) continue
      const payload = line.slice(5).trim()
      if (payload === '[DONE]') continue
      try {
        const parsed = JSON.parse(payload) as {
          choices?: { delta?: { content?: string }; message?: { content?: string } }[]
        }
        const delta =
          parsed.choices?.[0]?.delta?.content ?? parsed.choices?.[0]?.message?.content ?? ''
        if (delta) {
          accumulated += delta
          onChunk?.(accumulated)
        }
      } catch {
        /* 忽略半截 JSON 分片 */
      }
    }
  }

  return accumulated.trim()
}

async function callAiChat(
  cfg: AiTranslateConfig,
  text: string,
  context: string | undefined,
  signal: AbortSignal | undefined,
  onChunk?: (accumulated: string) => void,
): Promise<string> {
  const endpoint = resolveChatEndpoint(cfg.baseUrl)
  if (!endpoint) throw new Error('请先填写有效的 API Base URL')

  let resp: Response
  try {
    resp = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${cfg.apiKey}`,
      },
      body: JSON.stringify({
        model: cfg.model,
        messages: buildMessages(text, context),
        temperature: 0.2,
        stream: true,
      }),
      signal,
    })
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') throw err
    throw new Error('网络请求失败，可能是接口地址有误或该接口未开放浏览器跨域（CORS）')
  }

  if (!resp.ok) {
    const errText = await resp.text().catch(() => '')
    throw new Error(formatApiError(resp.status, errText))
  }

  const contentType = (resp.headers.get('content-type') || '').toLowerCase()
  if (contentType.includes('text/event-stream')) {
    const out = await readSseStream(resp, onChunk)
    if (!out) throw new Error('模型返回内容为空')
    return out
  }

  // 非流式 JSON 回退
  const data = (await resp.json()) as {
    choices?: { message?: { content?: string } }[]
  }
  const out = (data.choices?.[0]?.message?.content ?? '').trim()
  if (!out) throw new Error('模型返回内容为空')
  onChunk?.(out)
  return out
}

export async function translateWithMyMemory(
  text: string,
  signal?: AbortSignal,
): Promise<string> {
  const clean = text.trim()
  if (!clean) throw new Error('没有可翻译的文本')
  // MyMemory GET 单次限制 500 字符左右，超长截断至安全范围
  const q = clean.length > 480 ? clean.slice(0, 480) : clean
  const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(q)}&langpair=en|zh-CN`

  let resp: Response
  try {
    resp = await fetch(url, { signal })
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') throw err
    throw new Error('免费翻译服务连接失败，请检查网络或配置自己的 AI API')
  }

  if (!resp.ok) {
    throw new Error(`免费翻译服务暂不可用（${resp.status}），建议配置自己的 AI API`)
  }

  const data = (await resp.json()) as {
    responseStatus?: number
    responseDetails?: string
    quotaFinished?: boolean
    responseData?: { translatedText?: string }
  }

  if (data.quotaFinished) {
    throw new Error('MyMemory 今日免费额度已用完，请配置自己的 AI API 继续使用')
  }
  const translated = (data.responseData?.translatedText ?? '').trim()
  if (data.responseStatus !== 200 || !translated) {
    throw new Error(data.responseDetails || '免费翻译返回为空，建议配置自己的 AI API')
  }
  return translated
}

export async function translateSentence(options: TranslateOptions): Promise<TranslateResult> {
  const cfg = aiConfig.value
  const useAi = isAiConfigured.value
  const providerKey = useAi ? `ai:${cfg.baseUrl}:${cfg.model}` : 'mymemory'
  const key = makeCacheKey(providerKey, options.text, options.context)

  if (!options.forceRefresh) {
    const hit = sessionCache.get(key)
    if (hit) {
      options.onChunk?.(hit.text)
      return hit
    }
  }

  if (useAi) {
    const out = await callAiChat(cfg, options.text, options.context, options.signal, options.onChunk)
    const res: TranslateResult = {
      text: out,
      provider: 'ai',
      label: cfg.model,
    }
    sessionCache.set(key, res)
    return res
  }

  const out = await translateWithMyMemory(options.text, options.signal)
  options.onChunk?.(out)
  const res: TranslateResult = {
    text: out,
    provider: 'mymemory',
    label: 'MyMemory',
  }
  sessionCache.set(key, res)
  return res
}

export async function testAiConnection(cfg: AiTranslateConfig): Promise<string> {
  const endpoint = resolveChatEndpoint(cfg.baseUrl)
  if (!endpoint) throw new Error('请填写 Base URL')
  if (!cfg.apiKey.trim()) throw new Error('请填写 API Key')
  if (!cfg.model.trim()) throw new Error('请填写模型名称')

  let resp: Response
  try {
    resp = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${cfg.apiKey.trim()}`,
      },
      body: JSON.stringify({
        model: cfg.model.trim(),
        messages: [{ role: 'user', content: 'Reply with OK.' }],
        max_tokens: 16,
        stream: false,
      }),
    })
  } catch {
    throw new Error('网络请求失败，可能是接口地址有误或未开放浏览器 CORS')
  }

  if (!resp.ok) {
    const errText = await resp.text().catch(() => '')
    throw new Error(formatApiError(resp.status, errText))
  }

  const data = (await resp.json()) as {
    choices?: { message?: { content?: string } }[]
  }
  const reply = (data.choices?.[0]?.message?.content ?? '').trim()
  return reply || 'OK'
}
