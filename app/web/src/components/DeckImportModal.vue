<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { api } from '../api'
import { t } from '../i18n'
import { toast } from '../toast'
import type { DeckItem } from '../types'
import { parseListeningTranscript, parseVocabDeckText } from '../utils/deckImport'
import { fmtDuration } from '../utils/format'
import AppButton from './AppButton.vue'
import Icon from './Icon.vue'
import Segmented from './Segmented.vue'

const props = defineProps<{
  open: boolean
}>()

const emit = defineEmits<{
  (event: 'close'): void
  (event: 'imported', packId: string): void
}>()

type ImportTab = 'vocab' | 'native'

const tab = ref<ImportTab>('vocab')
const book = ref('')
const name = ref('')
const vocabText = ref('')
const transcriptText = ref('')
const audioFile = ref<File | null>(null)
const audioUrlInput = ref('')
const saving = ref(false)
const error = ref('')

const textFileInput = ref<HTMLInputElement | null>(null)
const audioFileInput = ref<HTMLInputElement | null>(null)
const subtitleFileInput = ref<HTMLInputElement | null>(null)

const tabOptions = computed(() => [
  { value: 'vocab', label: t('dictate.importTabVocab') },
  { value: 'native', label: t('dictate.importTabNative') },
])

const parsedItems = computed<DeckItem[]>(() => {
  if (tab.value === 'vocab') return parseVocabDeckText(vocabText.value)
  return parseListeningTranscript(transcriptText.value)
})

const previewSample = computed(() => parsedItems.value.slice(0, 3))

const canSubmit = computed(() => {
  if (saving.value) return false
  if (!parsedItems.value.length) return false
  if (tab.value === 'native' && !audioFile.value && !audioUrlInput.value.trim()) {
    return false
  }
  return true
})

watch(
  () => props.open,
  (isOpen) => {
    if (!isOpen) return
    error.value = ''
  },
)

function pickTextFile(e: Event): void {
  const file = (e.target as HTMLInputElement).files?.[0]
  if (!file) return
  void file.text().then((content) => {
    if (tab.value === 'vocab') vocabText.value = content
    else transcriptText.value = content
    if (!name.value.trim()) {
      name.value = file.name.replace(/\.[^.]+$/, '')
    }
    error.value = ''
  })
  ;(e.target as HTMLInputElement).value = ''
}

function pickAudioFile(e: Event): void {
  const file = (e.target as HTMLInputElement).files?.[0]
  if (!file) return
  audioFile.value = file
  if (!name.value.trim()) {
    name.value = file.name.replace(/\.[^.]+$/, '')
  }
  error.value = ''
  ;(e.target as HTMLInputElement).value = ''
}

function formatSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

async function submit(): Promise<void> {
  if (!canSubmit.value) return
  saving.value = true
  error.value = ''
  try {
    let resolvedAudioUrl = audioUrlInput.value.trim()
    if (tab.value === 'native') {
      if (audioFile.value) {
        const uploaded = await api.audioUpload(audioFile.value)
        resolvedAudioUrl = uploaded.url
      }
      if (!resolvedAudioUrl) {
        error.value = t('dictate.importNeedAudio')
        return
      }
    }

    const defaultBook = tab.value === 'native' ? '剑雅听力' : '听力词书'
    const packTitle =
      name.value.trim() ||
      (tab.value === 'native' ? '剑雅原声精听' : '高频词书挖空')

    const res = await api.packImportDeck({
      name: packTitle,
      book: book.value.trim() || defaultBook,
      note: tab.value === 'native' ? '剑雅原声精听听力包' : '高频词书挖空训练',
      audio: tab.value === 'native' ? resolvedAudioUrl : undefined,
      items: parsedItems.value.map((it) => ({
        word: it.word ?? '',
        sentence: it.sentence ?? '',
        translation: it.translation ?? '',
        meaning: it.meaning ?? '',
        audio: it.audio || (tab.value === 'native' ? resolvedAudioUrl : ''),
        audioStart: it.audioStart,
        audioEnd: it.audioEnd,
        speaker: it.speaker ?? '',
        answers: it.answers ?? [],
      })),
    })

    toast(t('dictate.importSuccess', { name: res.name, n: res.count }))
    vocabText.value = ''
    transcriptText.value = ''
    audioFile.value = null
    audioUrlInput.value = ''
    name.value = ''
    emit('imported', res.id)
    emit('close')
  } catch (err) {
    error.value = err instanceof Error ? err.message : t('toast.loadFailed')
  } finally {
    saving.value = false
  }
}

function onKeydown(e: KeyboardEvent): void {
  if (props.open && e.key === 'Escape' && !saving.value) {
    emit('close')
  }
}

onMounted(() => document.addEventListener('keydown', onKeydown))
onBeforeUnmount(() => document.removeEventListener('keydown', onKeydown))
</script>

<template>
  <Teleport to="body">
    <div v-if="open" class="backdrop" @click.self="!saving && emit('close')">
      <div class="dialog" role="dialog" aria-modal="true" :aria-label="t('dictate.importTitle')">
        <header class="head">
          <div class="head-left">
            <h2 class="title serif">{{ t('dictate.importTitle') }}</h2>
            <Segmented v-model="tab" :options="tabOptions" />
          </div>
          <button
            type="button"
            class="close"
            :disabled="saving"
            :aria-label="t('common.close')"
            @click="emit('close')"
          >
            <Icon name="x" :size="16" />
          </button>
        </header>

        <div class="body">
          <div class="meta-row">
            <label class="field">
              <span class="label">{{ t('dictate.importBook') }}</span>
              <input
                v-model="book"
                type="text"
                class="input"
                :placeholder="
                  tab === 'vocab'
                    ? t('dictate.importBookPlaceholderVocab')
                    : t('dictate.importBookPlaceholderNative')
                "
              />
            </label>
            <label class="field">
              <span class="label">{{ t('dictate.importName') }}</span>
              <input
                v-model="name"
                type="text"
                class="input"
                :placeholder="
                  tab === 'vocab'
                    ? t('dictate.importNamePlaceholderVocab')
                    : t('dictate.importNamePlaceholderNative')
                "
              />
            </label>
          </div>

          <template v-if="tab === 'vocab'">
            <div class="field">
              <div class="label-row">
                <span class="label">{{ t('dictate.importTextLabel') }}</span>
                <button type="button" class="link-btn" @click="textFileInput?.click()">
                  <Icon name="upload" :size="13" />
                  <span>{{ t('dictate.importPickFile') }}</span>
                </button>
                <input
                  ref="textFileInput"
                  type="file"
                  accept=".txt,.csv,.tsv,.json"
                  class="sr-file"
                  @change="pickTextFile"
                />
              </div>
              <p class="hint">{{ t('dictate.importTextHint') }}</p>
              <textarea
                v-model="vocabText"
                rows="8"
                class="textarea"
                :placeholder="t('dictate.importTextPlaceholder')"
              />
            </div>
          </template>

          <template v-else>
            <div class="field">
              <span class="label">{{ t('dictate.importAudioLabel') }}</span>
              <div class="audio-pick">
                <AppButton variant="secondary" @click="audioFileInput?.click()">
                  <Icon name="headphones" :size="14" />
                  <span>{{ t('dictate.importPickAudio') }}</span>
                </AppButton>
                <input
                  ref="audioFileInput"
                  type="file"
                  accept="audio/*,.mp3,.m4a,.wav,.ogg"
                  class="sr-file"
                  @change="pickAudioFile"
                />
                <span v-if="audioFile" class="file-chip">
                  {{ audioFile.name }} · {{ formatSize(audioFile.size) }}
                </span>
                <input
                  v-else
                  v-model="audioUrlInput"
                  type="text"
                  class="input audio-url"
                  :placeholder="t('dictate.importAudioUrlPlaceholder')"
                />
              </div>
            </div>

            <div class="field">
              <div class="label-row">
                <span class="label">{{ t('dictate.importTranscriptLabel') }}</span>
                <button type="button" class="link-btn" @click="subtitleFileInput?.click()">
                  <Icon name="upload" :size="13" />
                  <span>{{ t('dictate.importPickFile') }}</span>
                </button>
                <input
                  ref="subtitleFileInput"
                  type="file"
                  accept=".srt,.vtt,.lrc,.txt,.json"
                  class="sr-file"
                  @change="pickTextFile"
                />
              </div>
              <p class="hint">{{ t('dictate.importTranscriptHint') }}</p>
              <textarea
                v-model="transcriptText"
                rows="8"
                class="textarea mono"
                :placeholder="t('dictate.importTranscriptPlaceholder')"
              />
            </div>
          </template>

          <div class="preview">
            <div class="preview-head">
              <span v-if="parsedItems.length" class="preview-ok">
                {{ t('dictate.importPreviewCount', { n: parsedItems.length }) }}
              </span>
              <span v-else class="preview-empty">
                {{ t('dictate.importEmptyPreview') }}
              </span>
            </div>
            <div v-if="previewSample.length" class="preview-list">
              <div v-for="(it, idx) in previewSample" :key="idx" class="preview-row">
                <div class="preview-meta">
                  <span v-if="it.audioStart !== undefined" class="badge num">
                    {{ fmtDuration(it.audioStart)
                    }}{{ it.audioEnd !== undefined ? `–${fmtDuration(it.audioEnd)}` : '' }}
                  </span>
                  <span v-if="it.speaker" class="badge">{{ it.speaker }}</span>
                  <span v-if="it.answers?.length" class="badge ans">
                    {{ it.answers.join(' / ') }}
                  </span>
                </div>
                <div class="preview-text">{{ it.sentence || it.word }}</div>
                <div v-if="it.translation" class="preview-zh">{{ it.translation }}</div>
              </div>
            </div>
          </div>

          <p v-if="error" class="err" role="alert">{{ error }}</p>
        </div>

        <footer class="foot">
          <AppButton variant="secondary" :disabled="saving" @click="emit('close')">
            {{ t('common.cancel') }}
          </AppButton>
          <AppButton variant="primary" :disabled="!canSubmit" @click="submit">
            {{
              saving
                ? tab === 'native' && audioFile
                  ? t('dictate.importUploading')
                  : t('dictate.importSaving')
                : t('dictate.importSubmit')
            }}
          </AppButton>
        </footer>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.backdrop {
  position: fixed;
  inset: 0;
  z-index: 60;
  display: grid;
  place-items: center;
  padding: var(--space-4);
  background: color-mix(in srgb, var(--gray-950) 45%, transparent);
}

.dialog {
  display: flex;
  flex-direction: column;
  width: min(680px, 100%);
  max-height: 88vh;
  border: 0.5px solid var(--line-soft);
  border-radius: var(--radius-xl);
  background: var(--bg-raise);
  box-shadow: var(--shadow-md);
  overflow: hidden;
}

.head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-4);
  padding: var(--space-5) var(--space-5) var(--space-4);
  border-bottom: 0.5px solid var(--line-hair);
}

.head-left {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}

.title {
  margin: 0;
  font-size: var(--text-h3);
  font-weight: 500;
  color: var(--fg);
}

.close {
  display: grid;
  place-items: center;
  width: 30px;
  height: 30px;
  border-radius: 50%;
  color: var(--fg-3);
}

.close:hover {
  background: var(--bg-sunken);
  color: var(--fg);
}

.body {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
  padding: var(--space-5);
  overflow-y: auto;
}

.meta-row {
  display: grid;
  grid-template-columns: 1fr 1.4fr;
  gap: var(--space-3);
}

.field {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.label-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.label {
  color: var(--fg-2);
  font-size: var(--text-xs);
  font-weight: 500;
}

.hint {
  margin: 0;
  color: var(--fg-3);
  font-size: var(--text-xs);
  line-height: 1.5;
}

.input,
.textarea {
  width: 100%;
  border: 1px solid var(--line-strong);
  border-radius: var(--radius-md);
  background: var(--input-bg);
  color: var(--fg);
  font-size: var(--text-sm);
}

.input {
  height: 36px;
  padding: 0 10px;
}

.textarea {
  padding: 10px 12px;
  line-height: 1.55;
  resize: vertical;
}

.textarea.mono {
  font-family: var(--font-mono);
  font-size: var(--text-xs);
}

.input:focus,
.textarea:focus {
  outline: 2px solid var(--focus);
  outline-offset: 1px;
}

.audio-pick {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}

.audio-url {
  flex: 1;
  min-width: 200px;
}

.file-chip {
  padding: 6px 10px;
  border: 0.5px solid var(--ok-line);
  border-radius: var(--radius-md);
  background: var(--ok-bg);
  color: var(--ok);
  font-size: var(--text-xs);
}

.link-btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 6px;
  border-radius: var(--radius-sm);
  color: var(--fg-2);
  font-size: var(--text-xs);
}

.link-btn:hover {
  background: var(--bg-sunken);
  color: var(--fg);
}

.sr-file {
  display: none;
}

.preview {
  padding: 12px 14px;
  border: 0.5px solid var(--line-hair);
  border-radius: var(--radius-md);
  background: var(--bg-subtle);
}

.preview-head {
  font-size: var(--text-xs);
}

.preview-ok {
  color: var(--ok);
  font-weight: 500;
}

.preview-empty {
  color: var(--fg-3);
}

.preview-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin-top: 10px;
  padding-top: 10px;
  border-top: 0.5px solid var(--line-hair);
}

.preview-row {
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.preview-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.badge {
  padding: 1px 6px;
  border: 0.5px solid var(--line-soft);
  border-radius: var(--radius-xs);
  background: var(--bg-raise);
  color: var(--fg-2);
  font-size: var(--text-micro);
}

.badge.ans {
  border-color: var(--hl-line);
  color: var(--fg);
}

.preview-text {
  color: var(--fg);
  font-size: var(--text-sm);
  line-height: 1.45;
}

.preview-zh {
  color: var(--fg-3);
  font-size: var(--text-xs);
}

.err {
  margin: 0;
  padding: 10px 12px;
  border: 0.5px solid var(--bad-line);
  border-radius: var(--radius-md);
  background: var(--bad-bg);
  color: var(--bad);
  font-size: var(--text-xs);
}

.foot {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  padding: var(--space-4) var(--space-5);
  border-top: 0.5px solid var(--line-hair);
  background: var(--bg-subtle);
}

@media (max-width: 600px) {
  .meta-row {
    grid-template-columns: 1fr;
  }
}
</style>
