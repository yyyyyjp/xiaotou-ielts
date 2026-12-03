<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import {
  AI_PRESETS,
  aiConfig,
  aiSettingsOpen,
  clearAiConfig,
  closeAiSettings,
  saveAiConfig,
} from '../aiConfig'
import { t } from '../i18n'
import { toast } from '../toast'
import { testAiConnection } from '../utils/aiTranslate'
import AppButton from './AppButton.vue'
import Icon from './Icon.vue'

const baseUrl = ref('')
const apiKey = ref('')
const model = ref('')
const autoTranslate = ref(false)
const showKey = ref(false)

const testing = ref(false)
const testMsg = ref('')
const testOk = ref(false)

watch(
  aiSettingsOpen,
  (open) => {
    if (open) {
      baseUrl.value = aiConfig.value.baseUrl
      apiKey.value = aiConfig.value.apiKey
      model.value = aiConfig.value.model
      autoTranslate.value = aiConfig.value.autoTranslate
      showKey.value = false
      testMsg.value = ''
      testOk.value = false
    }
  },
  { immediate: true },
)

const activePresetId = computed(() => {
  const cleanUrl = baseUrl.value.trim().replace(/\/+$/, '').toLowerCase()
  const hit = AI_PRESETS.find((p) => p.baseUrl && p.baseUrl.toLowerCase() === cleanUrl)
  return hit ? hit.id : 'custom'
})

function applyPreset(presetId: string): void {
  const preset = AI_PRESETS.find((p) => p.id === presetId)
  if (!preset) return
  if (preset.id === 'custom') {
    if (AI_PRESETS.some((p) => p.baseUrl && p.baseUrl === baseUrl.value.trim())) {
      baseUrl.value = ''
      model.value = ''
    }
    return
  }
  baseUrl.value = preset.baseUrl
  if (preset.model) model.value = preset.model
  testMsg.value = ''
}

const canSave = computed(() =>
  Boolean(baseUrl.value.trim() && apiKey.value.trim() && model.value.trim()),
)

async function runTest(): Promise<void> {
  if (testing.value) return
  testing.value = true
  testMsg.value = ''
  testOk.value = false
  try {
    const reply = await testAiConnection({
      baseUrl: baseUrl.value,
      apiKey: apiKey.value,
      model: model.value,
      autoTranslate: autoTranslate.value,
    })
    testOk.value = true
    testMsg.value = t('ai.testOk', { reply })
  } catch (err) {
    testOk.value = false
    testMsg.value = err instanceof Error ? err.message : t('toast.loadFailed')
  } finally {
    testing.value = false
  }
}

function submit(): void {
  saveAiConfig({
    baseUrl: baseUrl.value,
    apiKey: apiKey.value,
    model: model.value,
    autoTranslate: autoTranslate.value,
  })
  toast(t('ai.saved'))
  closeAiSettings()
}

function clearAll(): void {
  clearAiConfig()
  baseUrl.value = ''
  apiKey.value = ''
  model.value = ''
  autoTranslate.value = false
  testMsg.value = ''
  toast(t('ai.cleared'))
}

function onKeydown(e: KeyboardEvent): void {
  if (e.key === 'Escape' && aiSettingsOpen.value) {
    closeAiSettings()
  }
}

onMounted(() => {
  document.addEventListener('keydown', onKeydown)
})

onBeforeUnmount(() => {
  document.removeEventListener('keydown', onKeydown)
})
</script>

<template>
  <Teleport to="body">
    <div v-if="aiSettingsOpen" class="mask" @click.self="closeAiSettings">
      <section class="modal" role="dialog" aria-modal="true" :aria-label="t('ai.modalTitle')">
        <header class="m-head">
          <div class="m-title-wrap">
            <Icon name="sparkles" :size="18" class="m-ico" />
            <div>
              <h2 class="m-title">{{ t('ai.modalTitle') }}</h2>
              <p class="m-desc">{{ t('ai.modalDesc') }}</p>
            </div>
          </div>
          <button
            type="button"
            class="close"
            :aria-label="t('common.close')"
            @click="closeAiSettings"
          >
            <Icon name="x" :size="16" />
          </button>
        </header>

        <div class="m-body">
          <div class="field">
            <span class="label">{{ t('ai.presets') }}</span>
            <div class="presets">
              <button
                v-for="preset in AI_PRESETS"
                :key="preset.id"
                type="button"
                class="preset-chip"
                :class="{ on: activePresetId === preset.id }"
                @click="applyPreset(preset.id)"
              >
                {{ preset.label }}
              </button>
            </div>
          </div>

          <label class="field">
            <span class="label">{{ t('ai.baseUrl') }}</span>
            <input
              v-model="baseUrl"
              type="url"
              class="input"
              placeholder="https://api.deepseek.com/v1"
              autocomplete="off"
              spellcheck="false"
            />
            <span class="hint">{{ t('ai.baseUrlHint') }}</span>
          </label>

          <label class="field">
            <span class="label">{{ t('ai.apiKey') }}</span>
            <div class="key-row">
              <input
                v-model="apiKey"
                :type="showKey ? 'text' : 'password'"
                class="input"
                :placeholder="t('ai.apiKeyPlaceholder')"
                autocomplete="off"
                spellcheck="false"
              />
              <button
                type="button"
                class="eye-btn"
                :aria-label="showKey ? 'Hide' : 'Show'"
                @click="showKey = !showKey"
              >
                <Icon name="eye" :size="15" />
              </button>
            </div>
          </label>

          <label class="field">
            <span class="label">{{ t('ai.model') }}</span>
            <input
              v-model="model"
              type="text"
              class="input"
              :placeholder="t('ai.modelPlaceholder')"
              autocomplete="off"
              spellcheck="false"
            />
          </label>

          <label class="check-row">
            <input v-model="autoTranslate" type="checkbox" class="chk" />
            <span>{{ t('ai.autoTranslate') }}</span>
          </label>

          <p class="privacy">{{ t('ai.privacyNote') }}</p>

          <p v-if="testMsg" class="test-msg" :class="testOk ? 'ok' : 'bad'">
            {{ testMsg }}
          </p>
        </div>

        <footer class="m-foot">
          <AppButton variant="ghost" size="sm" @click="clearAll">
            {{ t('ai.clear') }}
          </AppButton>
          <div class="foot-right">
            <AppButton variant="outline" size="sm" :disabled="!canSave || testing" @click="runTest">
              {{ testing ? t('ai.testing') : t('ai.test') }}
            </AppButton>
            <AppButton variant="primary" size="sm" :disabled="!canSave" @click="submit">
              {{ t('ai.save') }}
            </AppButton>
          </div>
        </footer>
      </section>
    </div>
  </Teleport>
</template>

<style scoped>
.mask {
  position: fixed;
  inset: 0;
  z-index: 120;
  display: grid;
  place-items: center;
  padding: 16px;
  background: rgba(20, 20, 19, 0.45);
  backdrop-filter: blur(2px);
}

.modal {
  width: min(500px, 100%);
  max-height: calc(100svh - 32px);
  display: flex;
  flex-direction: column;
  border: 0.5px solid var(--line-soft);
  border-radius: var(--radius-xl);
  background: var(--bg-raise);
  color: var(--fg);
  box-shadow: var(--shadow-md);
  animation: panel-in 0.16s var(--ease-out-quart);
}

.m-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  padding: 18px 20px 14px;
  border-bottom: 0.5px solid var(--line-hair);
}

.m-title-wrap {
  display: flex;
  align-items: flex-start;
  gap: 10px;
}

.m-ico {
  flex-shrink: 0;
  margin-top: 2px;
  color: var(--accent);
}

.m-title {
  font-family: var(--font-sans);
  font-size: 16px;
  font-weight: 600;
  line-height: 1.3;
}

.m-desc {
  margin-top: 4px;
  color: var(--fg-2);
  font-size: var(--text-xs);
  line-height: 1.5;
}

.close {
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  border-radius: 50%;
  color: var(--fg-3);
  flex-shrink: 0;
}

.close:hover {
  background: var(--bg-sunken);
  color: var(--fg);
}

.m-body {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 16px 20px;
  overflow-y: auto;
}

.field {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.label {
  color: var(--fg-2);
  font-size: var(--text-xs);
  font-weight: 600;
}

.presets {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.preset-chip {
  padding: 4px 10px;
  border: 0.5px solid var(--line-soft);
  border-radius: var(--radius-pill);
  background: var(--bg-subtle);
  color: var(--fg-2);
  font-size: var(--text-xs);
  transition: all 0.15s var(--ease-out-cubic);
}

.preset-chip:hover {
  background: var(--bg-sunken);
  color: var(--fg);
}

.preset-chip.on {
  border-color: var(--accent);
  background: color-mix(in srgb, var(--accent) 12%, var(--bg-raise));
  color: var(--fg);
  font-weight: 500;
}

.input {
  width: 100%;
  padding: 8px 11px;
  border: 1px solid var(--line-strong);
  border-radius: var(--radius-md);
  background: var(--input-bg);
  color: var(--fg);
  font-family: var(--font-mono);
  font-size: var(--text-xs);
  line-height: 1.45;
}

.input:focus {
  outline: 2px solid var(--focus);
  outline-offset: 1px;
}

.hint {
  color: var(--fg-3);
  font-size: 11px;
}

.key-row {
  position: relative;
  display: flex;
  align-items: center;
}

.key-row .input {
  padding-right: 36px;
}

.eye-btn {
  position: absolute;
  right: 8px;
  display: grid;
  place-items: center;
  width: 26px;
  height: 26px;
  border-radius: var(--radius-xs);
  color: var(--fg-3);
}

.eye-btn:hover {
  background: var(--bg-sunken);
  color: var(--fg);
}

.check-row {
  display: flex;
  align-items: center;
  gap: 8px;
  color: var(--fg);
  font-size: var(--text-sm);
  cursor: pointer;
}

.chk {
  width: 15px;
  height: 15px;
  accent-color: var(--accent);
}

.privacy {
  padding: 8px 10px;
  border-radius: var(--radius-sm);
  background: var(--bg-subtle);
  color: var(--fg-3);
  font-size: 11.5px;
  line-height: 1.5;
}

.test-msg {
  padding: 8px 10px;
  border-radius: var(--radius-sm);
  font-size: var(--text-xs);
  line-height: 1.5;
  word-break: break-word;
}

.test-msg.ok {
  background: var(--ok-bg);
  border: 0.5px solid var(--ok-line);
  color: var(--ok);
}

.test-msg.bad {
  background: var(--bad-bg);
  border: 0.5px solid var(--bad-line);
  color: var(--bad);
}

.m-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 12px 20px 16px;
  border-top: 0.5px solid var(--line-hair);
}

.foot-right {
  display: flex;
  align-items: center;
  gap: 8px;
}
</style>
