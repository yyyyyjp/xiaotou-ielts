<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { ttsUrl } from '../api'
import Icon from '../components/Icon.vue'
import InteractiveMapBoard from '../components/InteractiveMapBoard.vue'
import MapMiniDiagram from '../components/MapMiniDiagram.vue'
import PageHeader from '../components/PageHeader.vue'
import {
  EXAM_SETS,
  MAP_CATEGORIES,
  MAP_SCENES,
  MAP_TERMS,
  QUIZ_QUESTIONS,
  type DifficultyTier,
  type ExamMapSet,
  type MapCategoryId,
  type QuizQuestion,
  type SceneId,
} from '../data/mapDirections'
import { lang, t } from '../i18n'
import {
  audioLoading,
  audioPlaying,
  playUrl,
  playbackRatePref,
  preloadAudios,
  setPlaybackRatePref,
  stopAudio,
} from '../utils/audio'

type Mode = 'quiz' | 'atlas'
type SceneFilter = 'all' | 'wrong' | SceneId
type ExamPhase = 'prep' | 'playing' | 'review'

const PROGRESS_KEY_V2 = 'xiaotou.maps.progress.v2'
const PROGRESS_KEY_V1 = 'xiaotou.maps.progress.v1'

interface SavedProgress {
  mastered: string[]
  wrong: string[]
  examBest: Record<string, number>
}

function loadProgress(): SavedProgress {
  try {
    const raw2 = localStorage.getItem(PROGRESS_KEY_V2)
    if (raw2) {
      const p = JSON.parse(raw2)
      return {
        mastered: Array.isArray(p.mastered) ? p.mastered : [],
        wrong: Array.isArray(p.wrong) ? p.wrong : [],
        examBest: p.examBest && typeof p.examBest === 'object' ? p.examBest : {},
      }
    }
    const raw1 = localStorage.getItem(PROGRESS_KEY_V1)
    if (raw1) {
      const p = JSON.parse(raw1)
      return {
        mastered: Array.isArray(p.mastered) ? p.mastered : [],
        wrong: Array.isArray(p.wrong) ? p.wrong : [],
        examBest: {},
      }
    }
  } catch {
    /* ignore */
  }
  return { mastered: [], wrong: [], examBest: {} }
}

const mode = ref<Mode>('quiz')
const tier = ref<DifficultyTier>('L1')
const progress = ref<SavedProgress>(loadProgress())
const showTranslation = ref(true)

function saveProgress(): void {
  try {
    localStorage.setItem(PROGRESS_KEY_V2, JSON.stringify(progress.value))
  } catch {
    /* ignore */
  }
}

const totalMasteredCount = computed(() => {
  const validIds = new Set(QUIZ_QUESTIONS.map((q) => q.id))
  return progress.value.mastered.filter((id) => validIds.has(id)).length
})

// ── Shared TTS helper (MiMo-V2.5-TTS) ────────────────────────────────────────
const activeAudioKey = ref('')

async function speakText(text: string, key: string, voice = 'ielts-uk-f'): Promise<void> {
  if (!text.trim()) return
  activeAudioKey.value = key
  await playUrl(ttsUrl(text, voice), text, { rate: playbackRatePref.value })
  if (activeAudioKey.value === key) activeAudioKey.value = ''
}

function highlightParts(sentence: string, phrase: string): { text: string; hit: boolean }[] {
  if (!phrase) return [{ text: sentence, hit: false }]
  const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const re = new RegExp(`(${escaped})`, 'ig')
  return sentence
    .split(re)
    .filter((p) => p.length > 0)
    .map((p) => ({ text: p, hit: p.toLowerCase() === phrase.toLowerCase() }))
}

// ── Atlas state ──────────────────────────────────────────────────────────────
const activeCategory = ref<'all' | MapCategoryId>('all')
const searchQuery = ref('')

const filteredTerms = computed(() => {
  const q = searchQuery.value.trim().toLowerCase()
  return MAP_TERMS.filter((item) => {
    if (activeCategory.value !== 'all' && item.category !== activeCategory.value) return false
    if (!q) return true
    return (
      item.term.toLowerCase().includes(q) ||
      item.zh.includes(q) ||
      item.examples.some((e) => e.en.toLowerCase().includes(q))
    )
  })
})

// ── L1–L3 Quiz state ─────────────────────────────────────────────────────────
const sceneFilter = ref<SceneFilter>('all')
const blindMode = ref(true)
const autoPlay = ref(true)
const l3PlayCap = ref(true)
const playsUsed = ref(0)
const showScript = ref(false)
const queue = ref<QuizQuestion[]>([])
const qIndex = ref(0)
const selectedKey = ref<string | null>(null)
const sessionCorrect = ref(0)
const sessionTotal = ref(0)

function shuffle<T>(arr: T[]): T[] {
  const out = [...arr]
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

function buildQueue(): void {
  if (tier.value === 'L4') return
  stopAudio()
  const tierPool = QUIZ_QUESTIONS.filter((q) => q.tier === tier.value)
  let list: QuizQuestion[]
  if (sceneFilter.value === 'all') {
    list = shuffle(tierPool)
  } else if (sceneFilter.value === 'wrong') {
    const wrongSet = new Set(progress.value.wrong)
    list = tierPool.filter((q) => wrongSet.has(q.id))
  } else {
    list = tierPool.filter((q) => q.sceneId === sceneFilter.value)
  }
  queue.value = list
  qIndex.value = 0
  selectedKey.value = null
  playsUsed.value = 0
  showScript.value = !blindMode.value
  sessionCorrect.value = 0
  sessionTotal.value = 0
}

const currentQ = computed<QuizQuestion | null>(() => queue.value[qIndex.value] ?? null)
const currentScene = computed(() => {
  if (tier.value === 'L4') {
    return MAP_SCENES.find((s) => s.id === currentExamSet.value.sceneId) ?? MAP_SCENES[0]
  }
  if (!currentQ.value) return MAP_SCENES[0]
  return MAP_SCENES.find((s) => s.id === currentQ.value!.sceneId) ?? MAP_SCENES[0]
})

const currentEntrance = computed(() => {
  const key = tier.value === 'L4' ? currentExamSet.value.entranceKey : currentQ.value?.entranceKey
  return currentScene.value.entrances.find((e) => e.key === key) ?? currentScene.value.entrances[0]
})

const isFinished = computed(() => queue.value.length > 0 && qIndex.value >= queue.value.length)

const wrongCountForTier = computed(() => {
  if (tier.value === 'L4') return 0
  const wrongSet = new Set(progress.value.wrong)
  return QUIZ_QUESTIONS.filter((q) => q.tier === tier.value && wrongSet.has(q.id)).length
})

const canPlaySingle = computed(() => {
  if (!currentQ.value) return false
  if (selectedKey.value || tier.value !== 'L3' || !l3PlayCap.value) return true
  return playsUsed.value < 2
})

function onPick(key: string): void {
  if (tier.value === 'L4') {
    onExamPickSpot(key)
    return
  }
  if (!currentQ.value || selectedKey.value) return
  selectedKey.value = key
  showScript.value = true
  sessionTotal.value += 1
  const ok = key === currentQ.value.answer
  if (ok) {
    sessionCorrect.value += 1
    if (!progress.value.mastered.includes(currentQ.value.id)) {
      progress.value.mastered.push(currentQ.value.id)
    }
    progress.value.wrong = progress.value.wrong.filter((id) => id !== currentQ.value!.id)
  } else {
    if (!progress.value.wrong.includes(currentQ.value.id)) {
      progress.value.wrong.push(currentQ.value.id)
    }
  }
  saveProgress()
}

function nextQuestion(): void {
  if (!currentQ.value) return
  stopAudio()
  qIndex.value += 1
  selectedKey.value = null
  playsUsed.value = 0
  showScript.value = !blindMode.value
  if (autoPlay.value && currentQ.value) {
    void replayCurrent()
  }
}

async function replayCurrent(): Promise<void> {
  if (!currentQ.value || !canPlaySingle.value) return
  if (!selectedKey.value && tier.value === 'L3' && l3PlayCap.value) {
    playsUsed.value += 1
  }
  await speakText(currentQ.value.promptEn, `quiz-${currentQ.value.id}`)
}

// ── L4: Continuous Part 2 Exam Simulation ────────────────────────────────────
const activeExamId = ref(EXAM_SETS[0].id)
const examPhase = ref<ExamPhase>('prep')
const prepSec = ref(15)
const examAnswers = ref<Record<number, string>>({}) // questionNo -> spotKey
const activeExamNo = ref(15)
const reviewExamNo = ref(15)
const examAudioFinished = ref(false)
let prepTimer = 0
let examRunToken = 0

const currentExamSet = computed<ExamMapSet>(
  () => EXAM_SETS.find((s) => s.id === activeExamId.value) ?? EXAM_SETS[0],
)

const assignedLabels = computed<Record<string, number>>(() => {
  if (tier.value !== 'L4' || examPhase.value === 'review') return {}
  const map: Record<string, number> = {}
  for (const [noStr, spotKey] of Object.entries(examAnswers.value)) {
    if (spotKey) map[spotKey] = Number(noStr)
  }
  return map
})

const reviewItem = computed(() => {
  if (tier.value !== 'L4' || examPhase.value !== 'review') return null
  return currentExamSet.value.items.find((it) => it.no === reviewExamNo.value) ?? currentExamSet.value.items[0]
})

const examScore = computed(() => {
  let ok = 0
  for (const it of currentExamSet.value.items) {
    if (examAnswers.value[it.no] === it.answer) ok += 1
  }
  return ok
})

function clearPrepTimer(): void {
  if (prepTimer) {
    window.clearInterval(prepTimer)
    prepTimer = 0
  }
}

function resetExamSet(setId = activeExamId.value): void {
  examRunToken += 1
  clearPrepTimer()
  stopAudio()
  activeExamId.value = setId
  examPhase.value = 'prep'
  prepSec.value = 15
  examAnswers.value = {}
  activeExamNo.value = currentExamSet.value.items[0]?.no ?? 15
  reviewExamNo.value = currentExamSet.value.items[0]?.no ?? 15
  examAudioFinished.value = false

  // Preload MiMo tracks in background during 15s map preview
  const set = currentExamSet.value
  const urls = [set.introEn, ...set.items.map((i) => i.segmentEn)].map((txt) => ttsUrl(txt, set.voice))
  void preloadAudios(urls)

  prepTimer = window.setInterval(() => {
    if (prepSec.value <= 1) {
      clearPrepTimer()
      void startExamPlayback()
    } else {
      prepSec.value -= 1
    }
  }, 1000)
}

function pauseMs(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms))
}

async function startExamPlayback(): Promise<void> {
  if (examPhase.value === 'playing') return
  clearPrepTimer()
  examPhase.value = 'playing'
  examAudioFinished.value = false
  const token = ++examRunToken
  const set = currentExamSet.value
  const tracks = [set.introEn, ...set.items.map((i) => i.segmentEn)]

  for (let idx = 0; idx < tracks.length; idx += 1) {
    if (token !== examRunToken || tier.value !== 'L4' || examPhase.value !== 'playing') return
    const txt = tracks[idx]
    activeAudioKey.value = `exam-${set.id}-${idx}`
    await playUrl(ttsUrl(txt, set.voice), txt, { rate: playbackRatePref.value })
    if (token !== examRunToken || tier.value !== 'L4' || examPhase.value !== 'playing') return
    if (idx < tracks.length - 1) {
      await pauseMs(550)
    }
  }

  if (token === examRunToken) {
    activeAudioKey.value = ''
    examAudioFinished.value = true
  }
}

function onExamPickSpot(spotKey: string): void {
  if (examPhase.value === 'review') return
  const items = currentExamSet.value.items
  const next = { ...examAnswers.value }
  // Ensure 1-to-1 spot assignment: clear any other question using this spot
  for (const [noStr, assigned] of Object.entries(next)) {
    if (assigned === spotKey) delete next[Number(noStr)]
  }
  next[activeExamNo.value] = spotKey
  examAnswers.value = next

  // Auto-advance to next unanswered question
  const curIdx = items.findIndex((it) => it.no === activeExamNo.value)
  const after = items.slice(curIdx + 1).find((it) => !next[it.no])
  const wrap = items.find((it) => !next[it.no])
  if (after) activeExamNo.value = after.no
  else if (wrap) activeExamNo.value = wrap.no
}

function submitExam(): void {
  examRunToken += 1
  clearPrepTimer()
  stopAudio()
  examPhase.value = 'review'
  reviewExamNo.value = currentExamSet.value.items[0]?.no ?? 15

  const prevBest = progress.value.examBest[currentExamSet.value.id] ?? -1
  if (examScore.value > prevBest) {
    progress.value.examBest = {
      ...progress.value.examBest,
      [currentExamSet.value.id]: examScore.value,
    }
    saveProgress()
  }
}

watch([tier, sceneFilter], () => {
  if (tier.value === 'L4') {
    resetExamSet()
  } else {
    examRunToken += 1
    clearPrepTimer()
    buildQueue()
  }
})

watch(blindMode, (blind) => {
  if (!selectedKey.value) {
    showScript.value = !blind
  }
})

function handleKeydown(e: KeyboardEvent): void {
  if (mode.value !== 'quiz') return
  const tag = (e.target as HTMLElement | null)?.tagName
  if (tag === 'INPUT' || tag === 'TEXTAREA') return

  const k = e.key.toUpperCase()
  const letters = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J']

  if (tier.value === 'L4') {
    if (examPhase.value !== 'review' && letters.includes(k)) {
      e.preventDefault()
      onExamPickSpot(k)
    }
    return
  }

  if (!currentQ.value) return
  if (!selectedKey.value && letters.includes(k)) {
    e.preventDefault()
    onPick(k)
    return
  }
  if (k === 'R') {
    e.preventDefault()
    void replayCurrent()
    return
  }
  if ((e.key === 'Enter' || e.key === ' ') && selectedKey.value) {
    e.preventDefault()
    nextQuestion()
  }
}

onMounted(() => {
  buildQueue()
  window.addEventListener('keydown', handleKeydown)
})

onBeforeUnmount(() => {
  examRunToken += 1
  clearPrepTimer()
  stopAudio()
  window.removeEventListener('keydown', handleKeydown)
})

const rates = [0.85, 1, 1.15]
const tiers: DifficultyTier[] = ['L1', 'L2', 'L3', 'L4']
</script>

<template>
  <div class="page maps-page">
    <PageHeader :eyebrow="t('maps.eyebrow')" :title="t('maps.title')">
      <template #meta>
        <span>{{ t('maps.mastered', { done: totalMasteredCount, total: QUIZ_QUESTIONS.length }) }}</span>
      </template>

      <template #actions>
        <button
          class="btn-toggle-zh"
          :class="{ on: showTranslation }"
          @click="showTranslation = !showTranslation"
        >
          {{ t('maps.translation') }}
        </button>

        <div class="mode-tabs" role="tablist">
          <button
            role="tab"
            :aria-selected="mode === 'quiz'"
            :class="{ on: mode === 'quiz' }"
            @click="mode = 'quiz'"
          >
            <Icon name="target" :size="15" />
            <span>{{ t('maps.tab.quiz') }}</span>
          </button>
          <button
            role="tab"
            :aria-selected="mode === 'atlas'"
            :class="{ on: mode === 'atlas' }"
            @click="mode = 'atlas'"
          >
            <Icon name="compass" :size="15" />
            <span>{{ t('maps.tab.atlas') }}</span>
          </button>
        </div>
      </template>
    </PageHeader>

    <!-- ══════════════════ TAB 1: 4-TIER MAP DRILL ══════════════════ -->
    <section v-if="mode === 'quiz'">
      <!-- Tier & Scene Filters -->
      <div class="drill-controls">
        <div class="tier-tabs" role="tablist">
          <button
            v-for="lv in tiers"
            :key="lv"
            role="tab"
            :aria-selected="tier === lv"
            :class="{ on: tier === lv }"
            @click="tier = lv"
          >
            {{ t(`maps.tier.${lv}`) }}
          </button>
        </div>

        <div v-if="tier !== 'L4'" class="filter-bar">
          <button class="chip" :class="{ on: sceneFilter === 'all' }" @click="sceneFilter = 'all'">
            {{ t('maps.filter.all') }}
          </button>
          <button
            v-for="sc in MAP_SCENES"
            :key="sc.id"
            class="chip"
            :class="{ on: sceneFilter === sc.id }"
            @click="sceneFilter = sc.id"
          >
            {{ t(sc.badgeKey) }}
          </button>
          <button
            class="chip chip-wrong"
            :class="{ on: sceneFilter === 'wrong' }"
            :disabled="wrongCountForTier === 0"
            @click="sceneFilter = 'wrong'"
          >
            {{ t('maps.filter.wrong') }} ({{ wrongCountForTier }})
          </button>
        </div>

        <!-- L4 Set Selector -->
        <div v-else class="filter-bar">
          <button
            v-for="set in EXAM_SETS"
            :key="set.id"
            class="chip"
            :class="{ on: activeExamId === set.id }"
            @click="resetExamSet(set.id)"
          >
            <span>{{ set.refExam }}</span>
            <span v-if="progress.examBest[set.id] !== undefined" class="chip-score">
              {{ progress.examBest[set.id] }}/5
            </span>
          </button>
        </div>
      </div>

      <!-- ── L4 CONTINUOUS SIMULATION ─────────────────────────────────────── -->
      <div v-if="tier === 'L4'" class="quiz-grid">
        <div class="map-card">
          <div class="map-card-head">
            <div class="scene-head-text">
              <div class="scene-title-en" lang="en">{{ currentExamSet.titleEn }}</div>
              <div v-if="showTranslation && lang === 'zh'" class="scene-title-zh">{{ currentExamSet.titleZh }}</div>
            </div>
            <span class="src-badge">{{ currentExamSet.refExam }}</span>
          </div>

          <InteractiveMapBoard
            :scene="currentScene"
            :entrance-key="currentExamSet.entranceKey"
            :selected-key="examPhase === 'review' ? (examAnswers[reviewExamNo] ?? null) : null"
            :correct-key="examPhase === 'review' ? (reviewItem?.answer ?? null) : null"
            :distractor-key="examPhase === 'review' ? (reviewItem?.distractorSpot ?? null) : null"
            :route-points="examPhase === 'review' ? (reviewItem?.routePoints ?? '') : ''"
            :assigned-labels="assignedLabels"
            @pick="onExamPickSpot"
          />
        </div>

        <div class="control-card">
          <!-- Prep / Playing / Review Header -->
          <div class="exam-status-bar">
            <template v-if="examPhase === 'prep'">
              <div class="prep-row">
                <span class="prep-label">{{ t('maps.exam.prep') }}</span>
                <span class="prep-timer">{{ prepSec }}s</span>
              </div>
              <div class="prep-track">
                <div class="prep-fill" :style="{ width: `${(prepSec / 15) * 100}%` }" />
              </div>
              <div class="exam-action-row">
                <div class="rate-group">
                  <button
                    v-for="r in rates"
                    :key="r"
                    class="rate-btn"
                    :class="{ on: playbackRatePref === r }"
                    @click="setPlaybackRatePref(r)"
                  >
                    {{ r }}x
                  </button>
                </div>
                <button class="btn-primary" @click="startExamPlayback">
                  <Icon name="play" :size="14" />
                  <span>{{ t('maps.exam.startNow') }}</span>
                </button>
              </div>
            </template>

            <template v-else-if="examPhase === 'playing'">
              <div class="live-audio-pill">
                <span class="pulse-dot" :class="{ idle: examAudioFinished }" />
                <span>{{ examAudioFinished ? t('maps.exam.finished') : t('maps.exam.playing') }}</span>
              </div>
              <button class="btn-primary" @click="submitExam">
                {{ t('maps.exam.submit') }}
              </button>
            </template>

            <template v-else>
              <div class="review-summary-head">
                <span class="score-pill">{{ t('maps.exam.score') }}: {{ examScore }} / 5</span>
                <button class="btn-ghost" @click="resetExamSet(currentExamSet.id)">
                  {{ t('maps.exam.retry') }}
                </button>
              </div>
            </template>
          </div>

          <!-- Q15-Q19 Target List -->
          <div class="exam-items">
            <div
              v-for="item in currentExamSet.items"
              :key="item.no"
              class="exam-item-row"
              :class="{
                active: examPhase === 'review' ? reviewExamNo === item.no : activeExamNo === item.no,
                ok: examPhase === 'review' && examAnswers[item.no] === item.answer,
                bad: examPhase === 'review' && examAnswers[item.no] !== item.answer,
              }"
              @click="examPhase === 'review' ? (reviewExamNo = item.no) : (activeExamNo = item.no)"
            >
              <span class="exam-no">{{ item.no }}</span>
              <div class="exam-target-col">
                <div class="exam-target-en" lang="en">{{ item.targetEn }}</div>
                <div v-if="showTranslation" class="exam-target-zh">{{ item.targetZh }}</div>
              </div>

              <div class="exam-pick-col">
                <template v-if="examPhase === 'review'">
                  <span v-if="examAnswers[item.no] && examAnswers[item.no] !== item.answer" class="ans-mine">
                    {{ examAnswers[item.no] }}
                  </span>
                  <span class="ans-real">{{ item.answer }}</span>
                  <button
                    class="mini-play"
                    :class="{ active: activeAudioKey === `rev-${currentExamSet.id}-${item.no}` && audioPlaying }"
                    :aria-label="t('maps.play')"
                    @click.stop="speakText(item.segmentEn, `rev-${currentExamSet.id}-${item.no}`, currentExamSet.voice)"
                  >
                    <Icon name="volume" :size="13" />
                  </button>
                </template>
                <span v-else class="draft-slot">{{ examAnswers[item.no] || '—' }}</span>
              </div>
            </div>
          </div>

          <!-- Quick A-J buttons in live exam -->
          <div v-if="examPhase !== 'review'" class="quick-letters">
            <button
              v-for="spot in currentScene.spots"
              :key="spot.key"
              class="letter-btn"
              :class="{ used: assignedLabels[spot.key] !== undefined }"
              @click="onExamPickSpot(spot.key)"
            >
              {{ spot.key }}
            </button>
          </div>

          <!-- Review Script Block for selected item -->
          <div v-else-if="reviewItem" class="bilingual-block">
            <div class="review-badges">
              <span class="src-badge">Q{{ reviewItem.no }} · {{ reviewItem.answer }}</span>
              <span v-if="reviewItem.distractorSpot" class="trap-badge">
                {{ t('maps.trapSpot', { spot: reviewItem.distractorSpot }) }}
              </span>
            </div>
            <p class="en-sentence" lang="en">
              <template v-for="(part, idx) in highlightParts(reviewItem.segmentEn, reviewItem.highlight)" :key="idx">
                <mark v-if="part.hit" class="hl">{{ part.text }}</mark>
                <span v-else>{{ part.text }}</span>
              </template>
            </p>
            <p v-if="showTranslation" class="zh-sentence">{{ reviewItem.segmentZh }}</p>
          </div>
        </div>
      </div>

      <!-- ── L1–L3 SINGLE ITEM MODE ────────────────────────────────────────── -->
      <template v-else>
        <div v-if="queue.length === 0" class="empty-card">
          <p>{{ t('maps.emptyWrong') }}</p>
          <button class="btn-primary" @click="sceneFilter = 'all'">{{ t('maps.filter.all') }}</button>
        </div>

        <div v-else-if="isFinished" class="empty-card">
          <div class="finish-score">{{ sessionCorrect }} / {{ sessionTotal }}</div>
          <h3>{{ t('maps.doneTitle') }}</h3>
          <div class="finish-actions">
            <button class="btn-primary" @click="buildQueue">{{ t('maps.again') }}</button>
            <button v-if="wrongCountForTier > 0" class="btn-ghost" @click="sceneFilter = 'wrong'">
              {{ t('maps.filter.wrong') }} ({{ wrongCountForTier }})
            </button>
          </div>
        </div>

        <div v-else-if="currentQ" class="quiz-grid">
          <div class="map-card">
            <div class="map-card-head">
              <div class="scene-head-text">
                <div class="scene-title-en" lang="en">{{ currentScene.titleEn }}</div>
                <div v-if="showTranslation && lang === 'zh'" class="scene-title-zh">{{ currentScene.titleZh }}</div>
              </div>
              <div class="head-right">
                <span class="src-badge">{{ t('maps.heading', { dir: currentEntrance.heading }) }}</span>
                <span class="q-counter">{{ qIndex + 1 }} / {{ queue.length }}</span>
              </div>
            </div>

            <InteractiveMapBoard
              :scene="currentScene"
              :entrance-key="currentQ.entranceKey"
              :selected-key="selectedKey"
              :correct-key="selectedKey ? currentQ.answer : null"
              :distractor-key="selectedKey ? (currentQ.distractorSpot ?? null) : null"
              :route-points="currentQ.routePoints"
              @pick="onPick"
            />
          </div>

          <div class="control-card">
            <div class="target-block">
              <div class="target-row">
                <h2 class="target-en" lang="en">{{ currentQ.targetEn }}</h2>
                <span class="src-badge">{{ currentQ.refExam }}</span>
              </div>
              <div v-if="showTranslation" class="target-zh">{{ currentQ.targetZh }}</div>
            </div>

            <div class="audio-panel">
              <button
                class="btn-play-main"
                :disabled="!canPlaySingle || (audioLoading && activeAudioKey === `quiz-${currentQ.id}`)"
                @click="replayCurrent"
              >
                <Icon :name="audioPlaying && activeAudioKey === `quiz-${currentQ.id}` ? 'pause' : 'volume'" :size="17" />
                <span>
                  {{
                    audioLoading && activeAudioKey === `quiz-${currentQ.id}`
                      ? t('maps.loading')
                      : t('maps.play')
                  }}
                </span>
                <span
                  v-if="!selectedKey && tier === 'L3' && l3PlayCap"
                  class="cap-tag"
                >
                  {{ t('maps.replaysLeft', { n: Math.max(0, 2 - playsUsed) }) }}
                </span>
              </button>

              <div class="audio-sub-controls">
                <div class="rate-group">
                  <button
                    v-for="r in rates"
                    :key="r"
                    class="rate-btn"
                    :class="{ on: playbackRatePref === r }"
                    @click="setPlaybackRatePref(r)"
                  >
                    {{ r }}x
                  </button>
                </div>

                <label class="toggle-lbl">
                  <input v-model="blindMode" type="checkbox" />
                  <span>{{ t('maps.blind') }}</span>
                </label>

                <label class="toggle-lbl">
                  <input v-model="autoPlay" type="checkbox" />
                  <span>{{ t('maps.autoPlay') }}</span>
                </label>

                <label v-if="tier === 'L3'" class="toggle-lbl">
                  <input v-model="l3PlayCap" type="checkbox" />
                  <span>{{ t('maps.examCap') }}</span>
                </label>

                <button v-if="!selectedKey" class="link-btn" @click="showScript = !showScript">
                  <Icon name="eye" :size="14" />
                  <span>{{ t('maps.transcript') }}</span>
                </button>
              </div>
            </div>

            <div v-if="showScript" class="bilingual-block">
              <p class="en-sentence" lang="en">
                <template v-for="(part, idx) in highlightParts(currentQ.promptEn, currentQ.highlight)" :key="idx">
                  <mark v-if="part.hit" class="hl">{{ part.text }}</mark>
                  <span v-else>{{ part.text }}</span>
                </template>
              </p>
              <p v-if="selectedKey && showTranslation" class="zh-sentence">{{ currentQ.promptZh }}</p>

              <!-- L3 Trap Note (structured EN / ZH) -->
              <div v-if="selectedKey && currentQ.trapNoteEn" class="trap-block">
                <div class="trap-head">
                  <span v-if="currentQ.distractorSpot" class="trap-badge">
                    {{ t('maps.trapSpot', { spot: currentQ.distractorSpot }) }}
                  </span>
                  <span class="trap-en" lang="en">{{ currentQ.trapNoteEn }}</span>
                </div>
                <div v-if="showTranslation && currentQ.trapNoteZh" class="trap-zh">
                  {{ currentQ.trapNoteZh }}
                </div>
              </div>
            </div>

            <!-- 5x2 Grid for A-J -->
            <div v-if="!selectedKey" class="quick-letters">
              <button
                v-for="spot in currentScene.spots"
                :key="spot.key"
                class="letter-btn"
                @click="onPick(spot.key)"
              >
                {{ spot.key }}
              </button>
            </div>

            <div
              v-if="selectedKey"
              class="feedback-box"
              :class="selectedKey === currentQ.answer ? 'is-ok' : 'is-bad'"
            >
              <div class="feedback-title">
                <Icon :name="selectedKey === currentQ.answer ? 'check' : 'x'" :size="16" />
                <span>
                  {{
                    selectedKey === currentQ.answer
                      ? t('maps.correct', { ans: currentQ.answer })
                      : t('maps.wrong', { ans: currentQ.answer })
                  }}
                </span>
              </div>
              <button class="btn-primary btn-next" @click="nextQuestion">
                <span>{{ qIndex + 1 >= queue.length ? t('maps.finish') : t('maps.next') }}</span>
                <Icon name="arrowRight" :size="15" />
              </button>
            </div>
          </div>
        </div>
      </template>
    </section>

    <!-- ══════════════════ TAB 2: DIRECTION ATLAS ══════════════════ -->
    <section v-else>
      <div class="atlas-toolbar">
        <div class="filter-bar">
          <button class="chip" :class="{ on: activeCategory === 'all' }" @click="activeCategory = 'all'">
            {{ t('maps.filter.all') }} ({{ MAP_TERMS.length }})
          </button>
          <button
            v-for="cat in MAP_CATEGORIES"
            :key="cat.id"
            class="chip"
            :class="{ on: activeCategory === cat.id }"
            @click="activeCategory = cat.id"
          >
            {{ t(cat.labelKey) }}
          </button>
        </div>

        <div class="search-box">
          <Icon name="search" :size="15" />
          <input v-model="searchQuery" type="text" :placeholder="t('maps.search')" />
        </div>
      </div>

      <div class="atlas-grid">
        <article v-for="item in filteredTerms" :key="item.id" class="term-card">
          <div class="term-top">
            <MapMiniDiagram :type="item.diagram" />

            <div class="term-info">
              <div class="term-en-block">
                <h3 class="term-en" lang="en">{{ item.term }}</h3>
                <span class="freq-pill">{{ item.freq }}</span>
              </div>
              <div v-if="showTranslation" class="term-zh-block">{{ item.zh }}</div>
            </div>
          </div>

          <div class="examples-list">
            <div v-for="(ex, idx) in item.examples" :key="idx" class="ex-row">
              <button
                class="ex-play-btn"
                :class="{ active: activeAudioKey === `${item.id}-${idx}` && (audioPlaying || audioLoading) }"
                :aria-label="t('maps.play')"
                @click="speakText(ex.en, `${item.id}-${idx}`)"
              >
                <Icon :name="activeAudioKey === `${item.id}-${idx}` && audioPlaying ? 'pause' : 'volume'" :size="14" />
              </button>

              <div class="ex-body">
                <div class="ex-en-line" lang="en">
                  <template v-for="(part, pIdx) in highlightParts(ex.en, ex.highlight)" :key="pIdx">
                    <mark v-if="part.hit" class="hl">{{ part.text }}</mark>
                    <span v-else>{{ part.text }}</span>
                  </template>
                  <span class="src-badge">{{ ex.src }}</span>
                </div>
                <div v-if="showTranslation" class="ex-zh-line">{{ ex.zh }}</div>
              </div>
            </div>
          </div>
        </article>
      </div>
    </section>
  </div>
</template>

<style scoped>
.maps-page {
  max-width: 1180px;
  margin: 0 auto;
  padding-bottom: 64px;
}

.btn-toggle-zh {
  padding: 7px 12px;
  border-radius: 8px;
  border: 0.5px solid var(--line-soft);
  background: var(--bg-raise);
  color: var(--fg-2);
  font-size: var(--text-sm);
  cursor: pointer;
}

.btn-toggle-zh.on {
  border-color: var(--fg);
  color: var(--fg);
}

.mode-tabs,
.tier-tabs {
  display: inline-flex;
  padding: 3px;
  border-radius: 10px;
  background: var(--bg-subtle);
  border: 0.5px solid var(--line-hair);
  gap: 2px;
}

.mode-tabs button,
.tier-tabs button {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 12px;
  border: none;
  border-radius: 8px;
  background: transparent;
  color: var(--fg-2);
  font-size: var(--text-sm);
  font-weight: 500;
  cursor: pointer;
}

.mode-tabs button.on,
.tier-tabs button.on {
  background: var(--bg-raise);
  color: var(--fg);
}

.drill-controls {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 24px;
}

.filter-bar {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 12px;
  border-radius: 999px;
  border: 0.5px solid var(--line-soft);
  background: var(--bg-raise);
  color: var(--fg-2);
  font-size: var(--text-sm);
  cursor: pointer;
}

.chip:hover:not(:disabled) {
  border-color: var(--fg-3);
  color: var(--fg);
}

.chip.on {
  background: var(--bg-inverse);
  border-color: var(--bg-inverse);
  color: var(--fg-on-dark);
}

.chip-wrong.on {
  background: var(--bad);
  border-color: var(--bad);
}

.chip:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}

.chip-score {
  font-family: var(--font-mono);
  font-size: var(--text-micro);
  opacity: 0.78;
}

/* ── Quiz Layout ──────────────────────────────────────────────────────────── */
.quiz-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.35fr) minmax(310px, 0.85fr);
  gap: 24px;
  align-items: start;
}

.map-card,
.control-card,
.empty-card {
  background: var(--bg-raise);
  border: 0.5px solid var(--line-hair);
  border-radius: 16px;
  padding: 20px;
}

.map-card-head {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: 12px;
  margin-bottom: 16px;
}

.scene-head-text {
  display: flex;
  align-items: baseline;
  gap: 10px;
  flex-wrap: wrap;
}

.scene-title-en {
  font-family: var(--font-serif);
  font-size: var(--text-h3);
  font-weight: 500;
  color: var(--fg);
}

.scene-title-zh {
  font-size: var(--text-sm);
  color: var(--fg-3);
}

.head-right {
  display: inline-flex;
  align-items: center;
  gap: 8px;
}

.q-counter {
  font-family: var(--font-mono);
  font-size: var(--text-xs);
  color: var(--fg-3);
}

.target-block {
  padding-bottom: 16px;
  border-bottom: 0.5px solid var(--line-hair);
}

.target-row {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
}

.target-en {
  margin: 0;
  font-family: var(--font-serif);
  font-size: var(--text-h2);
  font-weight: 500;
  color: var(--fg);
}

.target-zh {
  margin-top: 6px;
  font-size: var(--text-sm);
  color: var(--fg-2);
}

.src-badge {
  display: inline-block;
  padding: 1px 6px;
  border-radius: 4px;
  background: var(--bg-subtle);
  color: var(--fg-3);
  font-family: var(--font-mono);
  font-size: var(--text-micro);
  white-space: nowrap;
}

.audio-panel {
  margin-top: 16px;
}

.btn-play-main {
  width: 100%;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 11px 16px;
  border-radius: 8px;
  border: none;
  background: var(--bg-inverse);
  color: var(--fg-on-dark);
  font-size: var(--text-body);
  font-weight: 500;
  cursor: pointer;
}

.btn-play-main:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.cap-tag {
  font-family: var(--font-mono);
  font-size: var(--text-micro);
  padding: 1px 6px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--fg-on-dark) 18%, transparent);
}

.audio-sub-controls {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px 12px;
  margin-top: 12px;
}

.rate-group {
  display: inline-flex;
  background: var(--bg-subtle);
  border-radius: 6px;
  padding: 2px;
}

.rate-btn {
  border: none;
  background: transparent;
  padding: 3px 7px;
  border-radius: 4px;
  font-size: var(--text-xs);
  font-family: var(--font-mono);
  color: var(--fg-2);
  cursor: pointer;
}

.rate-btn.on {
  background: var(--bg-raise);
  color: var(--fg);
  font-weight: 600;
}

.toggle-lbl {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: var(--text-xs);
  color: var(--fg-2);
  cursor: pointer;
}

.link-btn {
  margin-left: auto;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  border: none;
  background: transparent;
  color: var(--fg-2);
  font-size: var(--text-xs);
  cursor: pointer;
}

.link-btn:hover {
  color: var(--fg);
}

.bilingual-block {
  margin-top: 12px;
  padding-top: 12px;
  border-top: 0.5px solid var(--line-hair);
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.en-sentence {
  margin: 0;
  font-size: var(--text-body);
  line-height: 1.65;
  color: var(--fg);
  max-width: 60ch;
}

.zh-sentence {
  margin: 0;
  font-size: var(--text-sm);
  line-height: 1.55;
  color: var(--fg-2);
  padding-left: 10px;
  border-left: 2px solid var(--line-soft);
}

.trap-block {
  margin-top: 4px;
  padding: 10px 12px;
  border-radius: 8px;
  background: var(--band-a-bg);
  border: 0.5px solid var(--band-a-line);
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.trap-head {
  display: flex;
  align-items: baseline;
  gap: 8px;
  flex-wrap: wrap;
}

.trap-badge {
  font-family: var(--font-mono);
  font-size: var(--text-micro);
  font-weight: 600;
  color: var(--warn);
}

.trap-en {
  font-size: var(--text-xs);
  color: var(--fg);
}

.trap-zh {
  font-size: var(--text-xs);
  color: var(--fg-2);
}

.hl {
  background: var(--hl-answer);
  color: var(--fg);
  padding: 1px 4px;
  border-radius: 4px;
}

.quick-letters {
  display: grid;
  grid-template-columns: repeat(5, 1fr);
  gap: 8px;
  margin-top: 16px;
}

.letter-btn {
  padding: 9px 0;
  border-radius: 8px;
  border: 0.5px solid var(--line-strong);
  background: var(--bg-raise);
  color: var(--fg);
  font-family: var(--font-mono);
  font-size: var(--text-body);
  font-weight: 600;
  cursor: pointer;
}

.letter-btn:hover {
  box-shadow: 0 0 0 2px var(--accent);
  border-color: var(--accent);
}

.letter-btn.used {
  background: var(--band-a-bg);
  border-color: var(--accent);
}

.feedback-box {
  margin-top: 12px;
  padding: 12px 14px;
  border-radius: 12px;
  border: 0.5px solid transparent;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.feedback-box.is-ok {
  background: var(--ok-bg);
  border-color: var(--ok-line);
}

.feedback-box.is-bad {
  background: var(--bad-bg);
  border-color: var(--bad-line);
}

.feedback-title {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: var(--text-sm);
  font-weight: 600;
}

.feedback-box.is-ok .feedback-title {
  color: var(--ok);
}

.feedback-box.is-bad .feedback-title {
  color: var(--bad);
}

/* ── L4 Exam Controls ─────────────────────────────────────────────────────── */
.exam-status-bar {
  padding-bottom: 16px;
  border-bottom: 0.5px solid var(--line-hair);
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.prep-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-size: var(--text-sm);
  color: var(--fg-2);
}

.prep-timer {
  font-family: var(--font-mono);
  font-weight: 600;
  color: var(--accent-strong);
}

.prep-track {
  height: 5px;
  border-radius: 999px;
  background: var(--bg-sunken);
  overflow: hidden;
}

.prep-fill {
  height: 100%;
  background: var(--accent);
  transition: width 0.3s linear;
}

.exam-action-row,
.review-summary-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.live-audio-pill {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-size: var(--text-sm);
  color: var(--fg);
  font-weight: 500;
}

.pulse-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--accent);
  animation: pulse 1.2s ease-in-out infinite;
}

.pulse-dot.idle {
  background: var(--ok);
  animation: none;
}

@keyframes pulse {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.35; }
}

.score-pill {
  font-family: var(--font-serif);
  font-size: var(--text-h3);
  font-weight: 500;
  color: var(--fg);
}

.exam-items {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-top: 16px;
}

.exam-item-row {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 12px;
  border-radius: 10px;
  border: 0.5px solid var(--line-hair);
  background: var(--bg-subtle);
  cursor: pointer;
}

.exam-item-row.active {
  border-color: var(--accent);
  box-shadow: 0 0 0 1px var(--accent);
  background: var(--bg-raise);
}

.exam-item-row.ok {
  background: var(--ok-bg);
  border-color: var(--ok-line);
}

.exam-item-row.bad {
  background: var(--bad-bg);
  border-color: var(--bad-line);
}

.exam-no {
  font-family: var(--font-mono);
  font-size: var(--text-xs);
  font-weight: 700;
  color: var(--fg-3);
  width: 20px;
  flex-shrink: 0;
}

.exam-target-col {
  min-width: 0;
  flex: 1;
}

.exam-target-en {
  font-size: var(--text-sm);
  font-weight: 600;
  color: var(--fg);
}

.exam-target-zh {
  font-size: var(--text-xs);
  color: var(--fg-2);
}

.exam-pick-col {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
}

.draft-slot {
  font-family: var(--font-mono);
  font-size: var(--text-sm);
  font-weight: 700;
  min-width: 24px;
  text-align: center;
  color: var(--fg);
}

.ans-mine {
  font-family: var(--font-mono);
  font-size: var(--text-xs);
  color: var(--bad);
  text-decoration: line-through;
}

.ans-real {
  font-family: var(--font-mono);
  font-size: var(--text-sm);
  font-weight: 700;
  color: var(--ok);
}

.mini-play {
  width: 26px;
  height: 26px;
  border-radius: 50%;
  border: 0.5px solid var(--line-soft);
  background: var(--bg-raise);
  color: var(--fg-2);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
}

.mini-play:hover,
.mini-play.active {
  border-color: var(--accent);
  color: var(--accent);
}

.review-badges {
  display: flex;
  align-items: center;
  gap: 8px;
}

.btn-primary {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  padding: 9px 16px;
  border-radius: 8px;
  border: none;
  background: var(--bg-inverse);
  color: var(--fg-on-dark);
  font-size: var(--text-sm);
  font-weight: 500;
  cursor: pointer;
}

.btn-next {
  width: 100%;
}

.btn-ghost {
  padding: 8px 14px;
  border-radius: 8px;
  border: 0.5px solid var(--line-strong);
  background: transparent;
  color: var(--fg);
  font-size: var(--text-sm);
  cursor: pointer;
}

.empty-card {
  text-align: center;
  padding: 48px 24px;
}

.finish-score {
  font-family: var(--font-serif);
  font-size: var(--text-display);
  font-weight: 500;
  color: var(--fg);
}

.finish-actions {
  display: flex;
  justify-content: center;
  gap: 12px;
  margin-top: 16px;
}

/* ── Atlas Layout ─────────────────────────────────────────────────────────── */
.atlas-toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 16px;
}

.search-box {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 6px 12px;
  border-radius: 8px;
  border: 0.5px solid var(--line-soft);
  background: var(--bg-raise);
  color: var(--fg-3);
  min-width: 200px;
}

.search-box input {
  border: none;
  background: transparent;
  outline: none;
  color: var(--fg);
  font-size: var(--text-sm);
  width: 100%;
}

.atlas-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(460px, 1fr));
  gap: 16px;
}

.term-card {
  background: var(--bg-raise);
  border: 0.5px solid var(--line-hair);
  border-radius: 16px;
  padding: 16px;
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.term-top {
  display: flex;
  gap: 16px;
  align-items: flex-start;
}

.term-info {
  min-width: 0;
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.term-en-block {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 8px;
}

.term-en {
  margin: 0;
  font-family: var(--font-serif);
  font-size: var(--text-h3);
  font-weight: 500;
  color: var(--fg);
  line-height: 1.3;
}

.freq-pill {
  flex-shrink: 0;
  font-size: var(--text-micro);
  font-family: var(--font-mono);
  padding: 2px 6px;
  border-radius: 999px;
  background: var(--bg-subtle);
  color: var(--fg-3);
}

.term-zh-block {
  font-size: var(--text-sm);
  color: var(--fg-2);
  padding-top: 6px;
  border-top: 0.5px solid var(--line-hair);
}

.examples-list {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding-top: 12px;
  border-top: 0.5px solid var(--line-hair);
}

.ex-row {
  display: flex;
  gap: 12px;
  align-items: flex-start;
}

.ex-play-btn {
  width: 28px;
  height: 28px;
  border-radius: 50%;
  border: 0.5px solid var(--line-soft);
  background: var(--bg-subtle);
  color: var(--fg-2);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  cursor: pointer;
  margin-top: 2px;
}

.ex-play-btn:hover,
.ex-play-btn.active {
  border-color: var(--accent);
  color: var(--accent);
}

.ex-body {
  min-width: 0;
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.ex-en-line {
  font-size: var(--text-sm);
  line-height: 1.6;
  color: var(--fg);
}

.ex-en-line .src-badge {
  margin-left: 6px;
}

.ex-zh-line {
  font-size: var(--text-xs);
  color: var(--fg-2);
  line-height: 1.5;
  padding-left: 8px;
  border-left: 2px solid var(--line-hair);
}

@media (max-width: 920px) {
  .quiz-grid,
  .atlas-grid {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 560px) {
  .term-top {
    flex-direction: column;
  }
}
</style>
