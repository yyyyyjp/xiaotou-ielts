import { computed, ref } from 'vue'

export interface AiTranslateConfig {
  baseUrl: string
  apiKey: string
  model: string
  autoTranslate: boolean
}

export interface AiPreset {
  id: string
  label: string
  baseUrl: string
  model: string
}

export const AI_PRESETS: AiPreset[] = [
  {
    id: 'deepseek',
    label: 'DeepSeek',
    baseUrl: 'https://api.deepseek.com/v1',
    model: 'deepseek-chat',
  },
  {
    id: 'openai',
    label: 'OpenAI',
    baseUrl: 'https://api.openai.com/v1',
    model: 'gpt-4o-mini',
  },
  {
    id: 'siliconflow',
    label: 'SiliconFlow',
    baseUrl: 'https://api.siliconflow.cn/v1',
    model: 'Qwen/Qwen2.5-7B-Instruct',
  },
  {
    id: 'zhipu',
    label: '智谱 BigModel',
    baseUrl: 'https://open.bigmodel.cn/api/paas/v4',
    model: 'glm-4-flash',
  },
  {
    id: 'openrouter',
    label: 'OpenRouter',
    baseUrl: 'https://openrouter.ai/api/v1',
    model: 'google/gemini-2.0-flash-001',
  },
  {
    id: 'custom',
    label: '自定义',
    baseUrl: '',
    model: '',
  },
]

const STORAGE_KEY = 'xiaotou.ai.config'

const EMPTY_CONFIG: AiTranslateConfig = {
  baseUrl: '',
  apiKey: '',
  model: '',
  autoTranslate: false,
}

function loadAiConfig(): AiTranslateConfig {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return { ...EMPTY_CONFIG }
    const parsed = JSON.parse(raw) as Partial<AiTranslateConfig>
    return {
      baseUrl: typeof parsed.baseUrl === 'string' ? parsed.baseUrl.trim() : '',
      apiKey: typeof parsed.apiKey === 'string' ? parsed.apiKey.trim() : '',
      model: typeof parsed.model === 'string' ? parsed.model.trim() : '',
      autoTranslate: Boolean(parsed.autoTranslate),
    }
  } catch {
    return { ...EMPTY_CONFIG }
  }
}

export const aiConfig = ref<AiTranslateConfig>(loadAiConfig())

export const isAiConfigured = computed(() =>
  Boolean(
    aiConfig.value.baseUrl.trim() &&
      aiConfig.value.apiKey.trim() &&
      aiConfig.value.model.trim(),
  ),
)

export const aiSettingsOpen = ref(false)

export function openAiSettings(): void {
  aiSettingsOpen.value = true
}

export function closeAiSettings(): void {
  aiSettingsOpen.value = false
}

export function saveAiConfig(next: AiTranslateConfig): void {
  const cleaned: AiTranslateConfig = {
    baseUrl: next.baseUrl.trim(),
    apiKey: next.apiKey.trim(),
    model: next.model.trim(),
    autoTranslate: Boolean(next.autoTranslate),
  }
  aiConfig.value = cleaned
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(cleaned))
  } catch {
    /* 隐私模式忽略 */
  }
}

export function clearAiConfig(): void {
  aiConfig.value = { ...EMPTY_CONFIG }
  try {
    localStorage.removeItem(STORAGE_KEY)
  } catch {
    /* ignore */
  }
}
