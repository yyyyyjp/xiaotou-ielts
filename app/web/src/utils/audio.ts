import { ref } from 'vue'
import { authHeaders } from '../sync'

export interface PlayOptions {
  rate?: number
  start?: number
  end?: number
}

export const IELTS_VOICE_POOL = ['ielts-uk-f', 'ielts-uk-m', 'ielts-au-f', 'ielts-us-m'] as const
export type VoicePreference = 'ielts-mix' | (typeof IELTS_VOICE_POOL)[number]

const VOICE_KEY = 'xiaotou.dictation.voice'
const RATE_KEY = 'xiaotou.dictation.rate'

function loadVoicePref(): VoicePreference {
  try {
    const saved = localStorage.getItem(VOICE_KEY)
    if (saved === 'ielts-mix' || (IELTS_VOICE_POOL as readonly string[]).includes(saved ?? '')) {
      return saved as VoicePreference
    }
  } catch {
    /* ignore */
  }
  return 'ielts-mix'
}

function loadRatePref(): number {
  try {
    const raw = Number(localStorage.getItem(RATE_KEY))
    if (Number.isFinite(raw) && raw >= 0.7 && raw <= 1.5) return raw
  } catch {
    /* ignore */
  }
  return 1
}

export const voicePreference = ref<VoicePreference>(loadVoicePref())
export const playbackRatePref = ref<number>(loadRatePref())
export const audioLoading = ref(false)
export const audioPlaying = ref(false)

export function setVoicePreference(v: VoicePreference): void {
  voicePreference.value = v
  try {
    localStorage.setItem(VOICE_KEY, v)
  } catch {
    /* ignore */
  }
}

export function setPlaybackRatePref(rate: number): void {
  const clamped = Math.max(0.7, Math.min(1.5, Number(rate) || 1))
  playbackRatePref.value = clamped
  if (current) {
    current.playbackRate = clamped
  }
  try {
    localStorage.setItem(RATE_KEY, String(clamped))
  } catch {
    /* ignore */
  }
}

// ── 音频播放与内存 Blob LRU 缓存 ─────────────────────────────────────────────

let current: HTMLAudioElement | null = null
let rangeTimer = 0
let seq = 0
let cachedVoices: SpeechSynthesisVoice[] = []

// 复用的整段原声元素（例如剑雅 Section 整段 mp3，切下一句直接 seek，不重复下载）
let reusableNativeUrl = ''
let reusableNativeEl: HTMLAudioElement | null = null

const MAX_BLOB_CACHE = 48
const blobUrlCache = new Map<string, string>()
const inFlightFetch = new Map<string, Promise<string | null>>()

function touchBlobCache(key: string, objectUrl: string): void {
  if (blobUrlCache.has(key)) blobUrlCache.delete(key)
  blobUrlCache.set(key, objectUrl)
  while (blobUrlCache.size > MAX_BLOB_CACHE) {
    const oldestKey = blobUrlCache.keys().next().value
    if (!oldestKey) break
    const oldestUrl = blobUrlCache.get(oldestKey)
    blobUrlCache.delete(oldestKey)
    if (oldestUrl) URL.revokeObjectURL(oldestUrl)
  }
}

function clearRangeTimer(): void {
  if (rangeTimer) {
    window.clearInterval(rangeTimer)
    rangeTimer = 0
  }
}

function stopCurrent(): void {
  clearRangeTimer()
  audioLoading.value = false
  audioPlaying.value = false
  if (!current) return
  try {
    current.pause()
    if (current !== reusableNativeEl) {
      current.src = ''
    }
  } catch {
    /* ignore */
  }
  current = null
}

function isDynamicTtsUrl(url: string): boolean {
  return url.includes('/tts/audio')
}

async function fetchTtsBlobUrl(url: string): Promise<string | null> {
  const hit = blobUrlCache.get(url)
  if (hit) {
    touchBlobCache(url, hit)
    return hit
  }
  const pending = inFlightFetch.get(url)
  if (pending) return pending

  const task = (async () => {
    try {
      const res = await fetch(url, {
        headers: {
          ...authHeaders(),
        },
      })
      if (!res.ok) return null
      const ct = (res.headers.get('content-type') ?? '').toLowerCase()
      if (!ct.includes('audio/') && !ct.includes('application/octet-stream')) return null
      const blob = await res.blob()
      if (blob.size <= 512) return null
      const objUrl = URL.createObjectURL(blob)
      touchBlobCache(url, objUrl)
      return objUrl
    } catch {
      return null
    } finally {
      inFlightFetch.delete(url)
    }
  })()

  inFlightFetch.set(url, task)
  return task
}

function pickVoice(): SpeechSynthesisVoice | null {
  if (!('speechSynthesis' in window)) return null
  if (cachedVoices.length === 0) cachedVoices = window.speechSynthesis.getVoices()
  const score = (voice: SpeechSynthesisVoice) => {
    const name = voice.name || ''
    const lang = (voice.lang || '').replace('_', '-')
    let value = 0
    if (/^en-GB/i.test(lang)) value += 100
    else if (/^en-AU/i.test(lang)) value += 40
    else if (/^en/i.test(lang)) value += 8
    else return -1
    if (/Natural|Neural/i.test(name)) value += 60
    if (/Sonia|Libby|Maisie|Natasha|Ryan|Thomas/i.test(name)) value += 55
    return value
  }
  let best: SpeechSynthesisVoice | null = null
  let bestScore = 0
  for (const voice of cachedVoices) {
    const value = score(voice)
    if (value > bestScore) {
      bestScore = value
      best = voice
    }
  }
  return best
}

function speakFallback(text: string, rate = 1): Promise<void> {
  if (!('speechSynthesis' in window) || !text) return Promise.resolve()
  return new Promise<void>((resolve) => {
    window.speechSynthesis.cancel()
    const utterance = new SpeechSynthesisUtterance(text)
    utterance.lang = 'en-GB'
    utterance.rate = Math.max(0.7, Math.min(1.4, rate))
    const voice = pickVoice()
    if (voice) utterance.voice = voice
    audioPlaying.value = true
    utterance.onend = () => {
      audioPlaying.value = false
      resolve()
    }
    utterance.onerror = () => {
      audioPlaying.value = false
      resolve()
    }
    window.speechSynthesis.speak(utterance)
  })
}

export function stopAudio(): void {
  seq += 1
  stopCurrent()
  if ('speechSynthesis' in window) window.speechSynthesis.cancel()
}

function waitLoadedMetadata(audio: HTMLAudioElement): Promise<void> {
  if (audio.readyState >= 1) return Promise.resolve()
  return new Promise<void>((resolve, reject) => {
    const onOk = () => {
      cleanup()
      resolve()
    }
    const onErr = () => {
      cleanup()
      reject(new Error('audio metadata load failed'))
    }
    const cleanup = () => {
      audio.removeEventListener('loadedmetadata', onOk)
      audio.removeEventListener('error', onErr)
    }
    audio.addEventListener('loadedmetadata', onOk, { once: true })
    audio.addEventListener('error', onErr, { once: true })
  })
}

export async function playUrl(
  url: string,
  fallbackText = '',
  options: PlayOptions = {},
): Promise<void> {
  const id = ++seq
  stopCurrent()
  if ('speechSynthesis' in window) window.speechSynthesis.cancel()

  const rate = options.rate ?? playbackRatePref.value
  const hasStart = typeof options.start === 'number' && Number.isFinite(options.start) && options.start >= 0
  const hasEnd = typeof options.end === 'number' && Number.isFinite(options.end) && options.end > 0
  const startSec = hasStart ? options.start! : 0
  const endSec = hasEnd ? options.end! : 0

  if (!url || (!navigator.onLine && !blobUrlCache.has(url) && fallbackText)) {
    await speakFallback(fallbackText, rate)
    return
  }

  audioLoading.value = true
  try {
    let audio: HTMLAudioElement
    if (isDynamicTtsUrl(url)) {
      const objUrl = await fetchTtsBlobUrl(url)
      if (id !== seq) return
      if (!objUrl) {
        audioLoading.value = false
        if (fallbackText) await speakFallback(fallbackText, rate)
        return
      }
      audio = new Audio(objUrl)
      audio.preload = 'auto'
    } else if (hasStart || hasEnd) {
      // 整段原声区间播放：复用同一个 HTMLAudioElement，避免每句重新拉整段音频
      if (reusableNativeEl && reusableNativeUrl === url) {
        audio = reusableNativeEl
      } else {
        if (reusableNativeEl) {
          reusableNativeEl.pause()
          reusableNativeEl.src = ''
        }
        audio = new Audio(url)
        audio.preload = 'auto'
        reusableNativeUrl = url
        reusableNativeEl = audio
      }
    } else {
      audio = new Audio(url)
      audio.preload = 'auto'
    }

    if (id !== seq) return
    current = audio
    audio.playbackRate = rate

    if (hasStart || hasEnd) {
      await waitLoadedMetadata(audio)
      if (id !== seq) return
      audio.currentTime = startSec
    }

    let started = false
    audio.onplaying = () => {
      if (id !== seq) return
      started = true
      audioLoading.value = false
      audioPlaying.value = true
    }

    await audio.play()
    if (id !== seq) return
    audioLoading.value = false
    audioPlaying.value = true

    await new Promise<void>((resolve) => {
      let done = false
      const finish = () => {
        if (done) return
        done = true
        clearRangeTimer()
        audio.onended = null
        audio.onerror = null
        if (id === seq) {
          audioPlaying.value = false
          audioLoading.value = false
          current = null
        }
        resolve()
      }

      if (hasEnd && endSec > startSec) {
        rangeTimer = window.setInterval(() => {
          if (id !== seq) {
            finish()
            return
          }
          if (audio.currentTime >= endSec) {
            audio.pause()
            finish()
          }
        }, 35)
      }

      audio.onended = () => finish()
      audio.onerror = () => {
        const shouldFallback = !started && id === seq && Boolean(fallbackText)
        finish()
        if (shouldFallback) {
          void speakFallback(fallbackText, rate)
        }
      }
    })
  } catch {
    if (id === seq) {
      audioLoading.value = false
      audioPlaying.value = false
      current = null
      if (fallbackText) {
        await speakFallback(fallbackText, rate)
      }
    }
  }
}

const prefetchedEls: HTMLAudioElement[] = []

/**
 * 预加载单条音频并等待完成：
 * - 动态 TTS：fetch 合成/命中 R2 缓存并存入内存 Blob 缓存
 * - 原声音频：预热 metadata（若已复用于 reusableNativeEl 则秒过）
 */
export async function preloadAudio(url: string): Promise<boolean> {
  if (!url) return false
  if (isDynamicTtsUrl(url)) {
    if (blobUrlCache.has(url)) return true
    if (!navigator.onLine) return false
    const objUrl = await fetchTtsBlobUrl(url)
    return Boolean(objUrl)
  }
  if (reusableNativeUrl === url && reusableNativeEl && reusableNativeEl.readyState >= 1) {
    return true
  }
  if (!navigator.onLine) return false
  return new Promise<boolean>((resolve) => {
    const audio = new Audio()
    audio.preload = 'auto'
    let settled = false
    const done = (ok: boolean) => {
      if (settled) return
      settled = true
      window.clearTimeout(timer)
      audio.onloadedmetadata = null
      audio.oncanplaythrough = null
      audio.onerror = null
      if (ok && !reusableNativeEl) {
        reusableNativeUrl = url
        reusableNativeEl = audio
      }
      resolve(ok)
    }
    const timer = window.setTimeout(() => done(false), 12_000)
    audio.onloadedmetadata = () => done(true)
    audio.oncanplaythrough = () => done(true)
    audio.onerror = () => done(false)
    audio.src = url
  })
}

export function isAudioReady(url: string): boolean {
  if (!url) return true
  if (isDynamicTtsUrl(url)) return blobUrlCache.has(url)
  return reusableNativeUrl === url && Boolean(reusableNativeEl && reusableNativeEl.readyState >= 1)
}

/**
 * 批量并发预生成/预加载一整轮听写音频，实时回报进度，支持取消。
 */
export async function preloadAudios(
  urls: string[],
  options: {
    concurrency?: number
    signal?: { cancelled: boolean }
    onProgress?: (done: number, total: number, failed: number) => void
  } = {},
): Promise<{ total: number; done: number; failed: number }> {
  const unique = Array.from(new Set(urls.filter(Boolean)))
  const total = unique.length
  if (!total) {
    options.onProgress?.(0, 0, 0)
    return { total: 0, done: 0, failed: 0 }
  }
  const concurrency = Math.max(1, Math.min(6, options.concurrency ?? 4))
  let cursor = 0
  let done = 0
  let failed = 0
  options.onProgress?.(0, total, 0)

  async function worker(): Promise<void> {
    while (cursor < total) {
      if (options.signal?.cancelled) return
      const url = unique[cursor++]
      const ok = await preloadAudio(url)
      if (options.signal?.cancelled) return
      done += 1
      if (!ok) failed += 1
      options.onProgress?.(done, total, failed)
    }
  }

  await Promise.all(Array.from({ length: Math.min(concurrency, total) }, () => worker()))
  return { total, done, failed }
}

/**
 * 预取后续题目的音频：
 * - 动态 MiMo TTS：带鉴权后台 fetch 并缓存 Blob URL（同时触发云端/本地懒缓存）
 * - 原声音频：浏览器静默预加载 metadata/buffer
 */
export function prefetch(url: string): void {
  if (!url || !navigator.onLine) return
  if (isDynamicTtsUrl(url)) {
    if (!blobUrlCache.has(url) && !inFlightFetch.has(url)) {
      void fetchTtsBlobUrl(url)
    }
    return
  }
  if (reusableNativeUrl === url) return
  const audio = new Audio()
  audio.preload = 'metadata'
  audio.src = url
  prefetchedEls.push(audio)
  if (prefetchedEls.length > 4) prefetchedEls.shift()
}
