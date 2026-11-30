import { lang } from './i18n'
import {
  localDictationAnswer,
  localDictationFinish,
  localDictationStart,
} from './localDictation'
import {
  apiBaseUrl,
  authHeaders,
  cachePackDetail,
  invalidatePackCache,
  localNoteAdd,
  localNoteDelete,
  localNoteList,
  localNoteUpdate,
  localPackDetail,
  localPacksList,
  localStatsDaily,
  localStatsOverview,
  localStatsPacks,
  localStatsWeak,
  localVocabAdd,
  localVocabDelete,
  localVocabList,
  localVocabPatch,
  localVocabReview,
  localVocabReviewQueue,
  localVocabStats,
  syncNow,
} from './sync'
import type {
  DailyItem,
  DictAnswerResult,
  DictLookupResult,
  DictSession,
  DictStatus,
  DictSummary,
  Overview,
  PackDetail,
  PackImportResult,
  PackPromptResult,
  PackStats,
  PackSummary,
  ReadingSubmit,
  ReviewGrade,
  VocabItem,
  VocabStats,
  WeakWord,
} from './types'

export class ApiError extends Error {
  status: number

  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

async function req<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(apiBaseUrl() + path, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...authHeaders(),
      ...(init?.headers ?? {}),
    },
  })
  if (!res.ok) {
    let message = `HTTP ${res.status}`
    try {
      const body = await res.json()
      if (typeof body?.detail === 'string') message = body.detail
      else if (Array.isArray(body?.detail)) message = body.detail[0]?.msg ?? message
    } catch {
      /* 非 JSON */
    }
    throw new ApiError(res.status, message)
  }
  const type = res.headers.get('content-type') ?? ''
  if (!type.includes('application/json')) return (await res.text()) as T
  return (await res.json()) as T
}

function query(params: Record<string, string | number | boolean | undefined>): string {
  const search = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === '' || value === false) continue
    search.set(key, String(value))
  }
  const text = search.toString()
  return text ? `?${text}` : ''
}

export const api = {
  packs: () => localPacksList(() => req<{ items: PackSummary[] }>('/packs')),

  pack: (id: string, answers = false) =>
    localPackDetail(id, answers, () =>
      req<PackDetail>(`/packs/${encodeURIComponent(id)}${answers ? '?answers=1' : ''}`),
    ),

  packNetwork: (id: string, answers = true) =>
    req<PackDetail>(`/packs/${encodeURIComponent(id)}${answers ? '?answers=1' : ''}`),

  vocabList: (params: {
    q?: string
    packId?: string
    state?: string
    due?: boolean
    limit?: number
    offset?: number
  }) => localVocabList(params),

  vocabAdd: (payload: {
    lemma: string
    word?: string
    gloss?: string
    pos?: string
    phonetic?: string
    source?: string
    context?: {
      packId?: string
      sentenceId?: string
      en?: string
      zh?: string
      para?: number
    }
  }) => localVocabAdd(payload),

  vocabPatch: (
    id: number,
    payload: { note?: string; gloss?: string; tags?: string[]; state?: VocabItem['state'] },
  ) => localVocabPatch(id, payload),

  vocabDelete: (id: number) => localVocabDelete(id),

  vocabReviewQueue: (limit = 20) => localVocabReviewQueue(limit),

  vocabReview: (id: number, grade: ReviewGrade, durationMs = 0) =>
    localVocabReview(id, grade, durationMs),

  vocabStats: () => localVocabStats(),

  noteList: (params?: { q?: string; tag?: string; pinnedOnly?: boolean }) => localNoteList(params),
  noteAdd: (payload: {
    excerpt?: string
    content?: string
    tags?: string[]
    context?: string
    contextZh?: string
    source?: string
    packId?: string
    sentenceId?: string
    para?: number
    pinned?: boolean
  }) => localNoteAdd(payload),
  noteUpdate: (
    id: string,
    payload: {
      excerpt?: string
      content?: string
      tags?: string[]
      context?: string
      contextZh?: string
      source?: string
      pinned?: boolean
    },
  ) => localNoteUpdate(id, payload),
  noteDelete: (id: string) => localNoteDelete(id),

  dictationSession: (payload: {
    packId: string
    mode: 'word' | 'word_in_context' | 'sentence'
    source?: 'vocab' | 'pack' | 'auto'
    limit?: number
    voice?: string
    sentenceLength?: 'mix' | 'short' | 'long'
    chapter?: string
  }): Promise<DictSession> =>
    localDictationStart(payload, {
      fetchPackDetail: (id) => api.pack(id, true),
      fetchPacksList: () => api.packs(),
      buildTtsUrl: (text, voice) => ttsUrl(text, voice),
    }),

  dictationAnswer: (
    sessionId: string,
    payload: { itemId: string; input: string | string[]; replays?: number; durationMs?: number },
  ): Promise<DictAnswerResult> => localDictationAnswer(sessionId, payload),

  dictationFinish: (sessionId: string): Promise<DictSummary> => localDictationFinish(sessionId),

  readingSession: (packId: string, nos: number[] = []) =>
    req<{
      sessionId: string
      startedAt: number
      nos: number[]
      pack: PackDetail
    }>('/reading/sessions', {
      method: 'POST',
      body: JSON.stringify({ packId, nos }),
    }),

  readingSubmit: async (
    sessionId: string,
    answers: Record<string, string>,
    durationMs: number,
  ) => {
    const res = await req<ReadingSubmit>(`/reading/sessions/${sessionId}/submit`, {
      method: 'POST',
      body: JSON.stringify({ answers, durationMs }),
    })
    if (res.pack) {
      await cachePackDetail(res.pack, true)
    }
    void syncNow()
    return res
  },

  statsOverview: (): Promise<Overview> => localStatsOverview(),
  statsDaily: (days = 30): Promise<{ from: string; to: string; items: DailyItem[] }> =>
    localStatsDaily(days),
  statsPacks: (): Promise<{ items: PackStats[] }> => localStatsPacks(),
  statsWeak: (limit = 12): Promise<{ items: WeakWord[] }> => localStatsWeak(limit),

  dictStatus: () => req<DictStatus>('/dict/status'),
  dictShard: (letter: string) =>
    req<{ version: number; shard: string; count: number; entries: [string, string, string, string, number, string][] }>(
      `/dict/shard/${encodeURIComponent(letter)}`,
    ),
  dictLookup: (q: string, packId?: string) =>
    req<DictLookupResult>(`/dict/lookup${query({ q, packId, lang: lang.value })}`),

  packImportFromExport: async (payload: {
    passage: Record<string, unknown>
    questions: Record<string, unknown>[]
    groups: Record<string, unknown>[]
    attempt?: Record<string, unknown> | null
    analysisText?: string
    id?: string
    keepLexicon?: boolean
    recordHistory?: boolean
    dryRun?: boolean
  }) => {
    const res = await req<PackImportResult>('/packs/from-export', {
      method: 'POST',
      body: JSON.stringify(payload),
    })
    if (!payload.dryRun) {
      await invalidatePackCache(res.id)
    }
    return res
  },

  packExportPrompt: (payload: {
    passage: Record<string, unknown>
    questions: Record<string, unknown>[]
    groups: Record<string, unknown>[]
    attempt?: Record<string, unknown> | null
  }) =>
    req<PackPromptResult>('/packs/export-prompt', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  packUpdateAnalysis: async (
    packId: string,
    payload: { analysisText: string; keepLexicon?: boolean; dryRun?: boolean },
  ) => {
    const res = await req<PackImportResult>(`/packs/${encodeURIComponent(packId)}/analysis`, {
      method: 'POST',
      body: JSON.stringify(payload),
    })
    if (!payload.dryRun) {
      await invalidatePackCache(res.id)
    }
    return res
  },

  packPrompt: (packId: string) =>
    req<PackPromptResult>(`/packs/${encodeURIComponent(packId)}/prompt`),

  voices: () =>
    req<{
      default: string
      rate: string
      provider: string
      mimoEnabled: boolean
      items: { id: string; label: string; lang: string; accent?: string }[]
    }>('/voices'),

  audioUpload: async (file: File) => {
    const res = await fetch(
      `${apiBaseUrl()}/audio/upload?filename=${encodeURIComponent(file.name)}`,
      {
        method: 'POST',
        headers: {
          'Content-Type': file.type || 'audio/mpeg',
          'X-Filename': encodeURIComponent(file.name),
          ...authHeaders(),
        },
        body: file,
      },
    )
    if (!res.ok) {
      let msg = `HTTP ${res.status}`
      try {
        const body = await res.json()
        if (typeof body?.detail === 'string') msg = body.detail
      } catch {
        /* ignore */
      }
      throw new ApiError(res.status, msg)
    }
    return (await res.json()) as { url: string; key: string; size: number; contentType: string }
  },

  packImportDeck: async (payload: {
    name: string
    book?: string
    note?: string
    text?: string
    audio?: string
    items?: {
      word?: string
      sentence?: string
      translation?: string
      meaning?: string
      audio?: string
      audioStart?: number
      audioEnd?: number
      speaker?: string
      answers?: string[]
    }[]
  }) => {
    const res = await req<{ id: string; name: string; count: number }>('/packs/import', {
      method: 'POST',
      body: JSON.stringify(payload),
    })
    await invalidatePackCache(res.id)
    return res
  },

  packImportJson: async (payload: {
    packs: Record<string, unknown>[]
    recordHistory?: boolean
  }) => {
    const res = await req<{
      ok: boolean
      count: number
      imported: {
        id: string
        title: string
        exists: boolean
        hasReview: boolean
        hasGuide: boolean
        historyRecorded: boolean
      }[]
    }>('/packs/import-json', {
      method: 'POST',
      body: JSON.stringify(payload),
    })
    for (const item of res.imported) {
      await invalidatePackCache(item.id)
    }
    return res
  },
}

export function ttsUrl(text: string, voice = 'ielts-uk-f'): string {
  return `${apiBaseUrl()}/tts/audio?text=${encodeURIComponent(text)}&voice=${encodeURIComponent(voice)}`
}
