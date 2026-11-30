<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'
import { api } from '../api'
import { t } from '../i18n'
import { lastSyncAt, syncNow } from '../sync'
import { toast } from '../toast'
import type { NoteItem } from '../types'
import { fmtShort } from '../utils/format'
import AppButton from '../components/AppButton.vue'
import AudioButton from '../components/AudioButton.vue'
import Card from '../components/Card.vue'
import Icon from '../components/Icon.vue'
import PageHeader from '../components/PageHeader.vue'

const PRESET_TAGS = ['同义替换', '长难句', '高频搭配', '写作句型', '错题反思']

const notes = ref<NoteItem[]>([])
const loading = ref(true)
const query = ref('')
const activeTag = ref('')
const pinnedOnly = ref(false)

const selectedId = ref<string | null>(null)
const creating = ref(false)
const saving = ref(false)

// 编辑器表单状态
const formExcerpt = ref('')
const formContent = ref('')
const formTags = ref<string[]>([])
const formCustomTag = ref('')
const formContext = ref('')
const formContextZh = ref('')
const formSource = ref('')
const formPinned = ref(false)

const allTags = computed(() => {
  const set = new Set<string>(PRESET_TAGS)
  for (const n of notes.value) {
    for (const tag of n.tags ?? []) {
      if (tag) set.add(tag)
    }
  }
  return Array.from(set)
})

const filtered = computed(() => {
  const kw = query.value.trim().toLowerCase()
  return notes.value.filter((n) => {
    if (pinnedOnly.value && !n.pinned) return false
    if (activeTag.value && !(n.tags ?? []).includes(activeTag.value)) return false
    if (kw) {
      const hay = `${n.excerpt} ${n.content} ${n.context} ${n.contextZh} ${n.source} ${(n.tags ?? []).join(' ')}`.toLowerCase()
      if (!hay.includes(kw)) return false
    }
    return true
  })
})

const current = computed<NoteItem | null>(() => {
  if (creating.value || !selectedId.value) return null
  return notes.value.find((n) => n.id === selectedId.value) ?? null
})

const hasLatinExcerpt = computed(() => /[A-Za-z]/.test(formExcerpt.value))

function fillFormFromNote(note: NoteItem): void {
  formExcerpt.value = note.excerpt
  formContent.value = note.content
  formTags.value = [...(note.tags ?? [])]
  formCustomTag.value = ''
  formContext.value = note.context
  formContextZh.value = note.contextZh
  formSource.value = note.source
  formPinned.value = Boolean(note.pinned)
}

function resetForm(): void {
  formExcerpt.value = ''
  formContent.value = ''
  formTags.value = []
  formCustomTag.value = ''
  formContext.value = ''
  formContextZh.value = ''
  formSource.value = ''
  formPinned.value = false
}

function selectNote(note: NoteItem): void {
  creating.value = false
  selectedId.value = note.id
  fillFormFromNote(note)
}

function startCreate(): void {
  creating.value = true
  selectedId.value = null
  resetForm()
  if (activeTag.value) {
    formTags.value = [activeTag.value]
  }
}

function toggleFormTag(tag: string): void {
  const idx = formTags.value.indexOf(tag)
  if (idx >= 0) formTags.value.splice(idx, 1)
  else formTags.value.push(tag)
}

function addCustomTag(): void {
  const clean = formCustomTag.value.trim()
  if (!clean) return
  if (!formTags.value.includes(clean)) {
    formTags.value.push(clean)
  }
  formCustomTag.value = ''
}

async function load(keepSelection = true): Promise<void> {
  try {
    const res = await api.noteList()
    notes.value = res.items
    if (creating.value) return
    if (keepSelection && selectedId.value) {
      const hit = res.items.find((n) => n.id === selectedId.value)
      if (hit) {
        fillFormFromNote(hit)
        return
      }
    }
    if (res.items.length > 0) {
      selectNote(res.items[0])
    } else {
      selectedId.value = null
      resetForm()
    }
  } catch {
    toast(t('toast.loadFailed'))
  } finally {
    loading.value = false
  }
}

async function save(): Promise<void> {
  if (saving.value) return
  if (!formExcerpt.value.trim() && !formContent.value.trim()) {
    toast(t('notes.errEmpty'))
    return
  }
  saving.value = true
  try {
    if (creating.value || !current.value) {
      const res = await api.noteAdd({
        excerpt: formExcerpt.value,
        content: formContent.value,
        tags: formTags.value,
        context: formContext.value,
        contextZh: formContextZh.value,
        source: formSource.value,
        pinned: formPinned.value,
      })
      creating.value = false
      selectedId.value = res.item.id
      toast(t('toast.saved'))
      await load(true)
    } else {
      await api.noteUpdate(current.value.id, {
        excerpt: formExcerpt.value,
        content: formContent.value,
        tags: formTags.value,
        context: formContext.value,
        contextZh: formContextZh.value,
        source: formSource.value,
        pinned: formPinned.value,
      })
      toast(t('toast.saved'))
      await load(true)
    }
  } catch (err) {
    toast(err instanceof Error ? err.message : t('toast.loadFailed'))
  } finally {
    saving.value = false
  }
}

async function togglePinCurrent(): Promise<void> {
  formPinned.value = !formPinned.value
  if (!creating.value && current.value) {
    await save()
  }
}

async function removeCurrent(): Promise<void> {
  if (!current.value) return
  try {
    await api.noteDelete(current.value.id)
    selectedId.value = null
    toast(t('toast.removed'))
    await load(false)
  } catch (err) {
    toast(err instanceof Error ? err.message : t('toast.loadFailed'))
  }
}

function previewTitle(note: NoteItem): string {
  return note.excerpt || note.content.split('\n')[0] || t('notes.untitled')
}

function previewSub(note: NoteItem): string {
  if (note.excerpt && note.content) return note.content
  if (note.context && note.context !== note.excerpt) return note.context
  return note.source || ''
}

onMounted(() => {
  void load(false)
  void syncNow()
})

watch(lastSyncAt, () => {
  if (!creating.value) {
    void load(true)
  }
})
</script>

<template>
  <div class="page">
    <PageHeader :eyebrow="t('notes.count', { n: notes.length })" :title="t('nav.notes')">
      <template #actions>
        <AppButton variant="primary" size="sm" @click="startCreate">
          <Icon name="plus" :size="15" />
          {{ t('notes.newBtn') }}
        </AppButton>
      </template>
    </PageHeader>

    <div class="toolbar">
      <div class="search">
        <Icon name="search" :size="15" class="search-ico" />
        <input
          v-model="query"
          type="search"
          class="search-input"
          :placeholder="t('notes.searchPlaceholder')"
        />
      </div>

      <div class="filters">
        <button
          type="button"
          class="chip"
          :class="{ on: !activeTag && !pinnedOnly }"
          @click="activeTag = ''; pinnedOnly = false"
        >
          {{ t('common.all') }}
        </button>
        <button
          type="button"
          class="chip"
          :class="{ on: pinnedOnly }"
          @click="pinnedOnly = !pinnedOnly"
        >
          <Icon name="pin" :size="12" />
          {{ t('notes.pinned') }}
        </button>
        <button
          v-for="tag in allTags"
          :key="tag"
          type="button"
          class="chip"
          :class="{ on: activeTag === tag }"
          @click="activeTag = activeTag === tag ? '' : tag"
        >
          {{ tag }}
        </button>
      </div>
    </div>

    <div class="layout">
      <!-- 左栏：笔记列表 -->
      <Card padding="none" class="list-card">
        <div v-if="loading" class="empty">{{ t('common.loading') }}</div>
        <div v-else-if="!filtered.length" class="empty">
          <p class="empty-title">{{ t('notes.empty') }}</p>
          <p class="empty-hint">{{ t('notes.emptyHint') }}</p>
        </div>
        <div v-else class="list">
          <button
            v-for="note in filtered"
            :key="note.id"
            type="button"
            class="row"
            :class="{ on: !creating && selectedId === note.id }"
            @click="selectNote(note)"
          >
            <div class="row-top">
              <span class="row-title serif">{{ previewTitle(note) }}</span>
              <Icon v-if="note.pinned" name="pin" :size="13" class="pin-ico" />
            </div>
            <p v-if="previewSub(note)" class="row-sub">{{ previewSub(note) }}</p>
            <div class="row-meta">
              <span v-for="tag in (note.tags ?? []).slice(0, 3)" :key="tag" class="mini-tag">
                {{ tag }}
              </span>
              <span v-if="note.source" class="meta-src">{{ note.source }}</span>
              <span class="meta-date num">{{ fmtShort(note.updatedAt) }}</span>
            </div>
          </button>
        </div>
      </Card>

      <!-- 右栏：新建 / 编辑笔记面板 -->
      <Card padding="lg" class="editor-card">
        <div v-if="!creating && !current" class="editor-empty">
          <p>{{ t('notes.selectHint') }}</p>
          <AppButton variant="outline" size="sm" @click="startCreate">
            <Icon name="plus" :size="14" />
            {{ t('notes.newBtn') }}
          </AppButton>
        </div>

        <div v-else class="editor">
          <div class="ed-head">
            <span class="ed-mode">
              {{ creating ? t('notes.creatingTitle') : t('notes.editingTitle') }}
            </span>
            <div class="ed-actions">
              <AudioButton
                v-if="hasLatinExcerpt"
                :text="formExcerpt"
                :size="30"
                :label="t('reader.pronounce')"
              />
              <button
                type="button"
                class="icon-btn"
                :class="{ on: formPinned }"
                :title="t('notes.pinToggle')"
                @click="togglePinCurrent"
              >
                <Icon name="pin" :size="15" />
              </button>
              <button
                v-if="!creating && current"
                type="button"
                class="icon-btn bad"
                :title="t('common.delete')"
                @click="removeCurrent"
              >
                <Icon name="trash" :size="15" />
              </button>
            </div>
          </div>

          <label class="field">
            <span class="label">{{ t('notes.excerptField') }}</span>
            <textarea
              v-model="formExcerpt"
              rows="2"
              class="input serif excerpt-input"
              :placeholder="t('notes.excerptPlaceholder')"
            />
          </label>

          <label class="field">
            <span class="label">{{ t('notes.contentField') }}</span>
            <textarea
              v-model="formContent"
              rows="7"
              class="input content-input"
              :placeholder="t('notes.contentPlaceholder')"
              @keydown.ctrl.enter.prevent="save"
              @keydown.meta.enter.prevent="save"
            />
          </label>

          <div class="field">
            <span class="label">{{ t('notes.tagsField') }}</span>
            <div class="tag-picker">
              <button
                v-for="tag in allTags"
                :key="tag"
                type="button"
                class="chip"
                :class="{ on: formTags.includes(tag) }"
                @click="toggleFormTag(tag)"
              >
                {{ tag }}
              </button>
              <div class="custom-tag">
                <input
                  v-model="formCustomTag"
                  type="text"
                  class="tag-input"
                  :placeholder="t('notes.addTagPlaceholder')"
                  @keydown.enter.prevent="addCustomTag"
                />
                <button type="button" class="tag-add-btn" @click="addCustomTag">
                  <Icon name="plus" :size="13" />
                </button>
              </div>
            </div>
          </div>

          <div v-if="formContext || creating" class="field">
            <span class="label">{{ t('notes.contextField') }}</span>
            <textarea
              v-model="formContext"
              rows="2"
              class="input serif sm-input"
              :placeholder="t('notes.contextPlaceholder')"
            />
            <input
              v-if="formContextZh || formContext"
              v-model="formContextZh"
              type="text"
              class="input sm-input"
              :placeholder="t('notes.contextZhPlaceholder')"
            />
          </div>

          <div class="ed-foot">
            <div class="source-wrap">
              <RouterLink
                v-if="current?.packId"
                :to="`/read/${current.packId}`"
                class="source-link"
              >
                <Icon name="book" :size="13" />
                <span>{{ current.source || current.packId }}</span>
                <Icon name="arrowUpRight" :size="13" />
              </RouterLink>
              <input
                v-else
                v-model="formSource"
                type="text"
                class="source-input"
                :placeholder="t('notes.sourcePlaceholder')"
              />
            </div>
            <AppButton variant="primary" size="sm" :disabled="saving" @click="save">
              <Icon name="check" :size="14" />
              {{ t('notes.saveBtn') }}
            </AppButton>
          </div>
        </div>
      </Card>
    </div>
  </div>
</template>

<style scoped>
.toolbar {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  margin-bottom: var(--space-4);
}

.search {
  position: relative;
  max-width: 420px;
}

.search-ico {
  position: absolute;
  top: 50%;
  left: 11px;
  transform: translateY(-50%);
  color: var(--fg-3);
  pointer-events: none;
}

.search-input {
  width: 100%;
  height: 36px;
  padding: 0 12px 0 34px;
  border: 1px solid var(--line-strong);
  border-radius: var(--radius-md);
  background: var(--input-bg);
  color: var(--fg);
  font-size: var(--text-sm);
}

.search-input:focus {
  outline: 2px solid var(--focus);
  outline-offset: 1px;
}

.filters {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.chip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 4px 10px;
  border: 0.5px solid var(--line-soft);
  border-radius: var(--radius-pill);
  background: var(--bg-subtle);
  color: var(--fg-2);
  font-size: var(--text-xs);
  transition: background-color 0.15s var(--ease-out-cubic), border-color 0.15s var(--ease-out-cubic);
}

.chip:hover {
  background: var(--bg-sunken);
  color: var(--fg);
}

.chip.on {
  border-color: var(--accent);
  background: color-mix(in srgb, var(--accent) 12%, var(--bg-raise));
  color: var(--fg);
  font-weight: 500;
}

.layout {
  display: grid;
  grid-template-columns: minmax(280px, 380px) minmax(0, 1fr);
  gap: var(--space-4);
  align-items: start;
}

.list-card {
  max-height: calc(100vh - 220px);
  overflow-y: auto;
}

.list {
  display: flex;
  flex-direction: column;
}

.row {
  display: flex;
  flex-direction: column;
  gap: 5px;
  width: 100%;
  padding: 14px 16px;
  border-bottom: 0.5px solid var(--line-hair);
  text-align: left;
  transition: background-color 0.15s var(--ease-out-cubic);
}

.row:last-child {
  border-bottom: 0;
}

.row:hover {
  background: var(--bg-subtle);
}

.row.on {
  background: var(--bg-subtle);
  box-shadow: inset 2px 0 0 var(--accent);
}

.row-top {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 8px;
}

.row-title {
  color: var(--fg);
  font-size: 14.5px;
  font-weight: 500;
  line-height: 1.4;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.pin-ico {
  flex-shrink: 0;
  color: var(--accent);
  margin-top: 2px;
}

.row-sub {
  margin: 0;
  color: var(--fg-2);
  font-size: var(--text-xs);
  line-height: 1.5;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.row-meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  margin-top: 2px;
}

.mini-tag {
  padding: 1px 6px;
  border-radius: var(--radius-xs);
  background: var(--bg-sunken);
  color: var(--fg-2);
  font-size: var(--text-micro);
}

.meta-src {
  color: var(--fg-3);
  font-size: var(--text-micro);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  max-width: 160px;
}

.meta-date {
  margin-left: auto;
  color: var(--fg-3);
  font-size: var(--text-micro);
}

.empty,
.editor-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  min-height: 220px;
  padding: 24px;
  color: var(--fg-3);
  font-size: var(--text-sm);
  text-align: center;
}

.empty-title {
  margin: 0;
  color: var(--fg-2);
  font-weight: 500;
}

.empty-hint {
  margin: 0;
  font-size: var(--text-xs);
  max-width: 28ch;
  line-height: 1.55;
}

.editor {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}

.ed-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding-bottom: 10px;
  border-bottom: 0.5px solid var(--line-hair);
}

.ed-mode {
  color: var(--fg-3);
  font-size: var(--text-xs);
  font-weight: 500;
}

.ed-actions {
  display: flex;
  align-items: center;
  gap: 6px;
}

.icon-btn {
  display: grid;
  place-items: center;
  width: 30px;
  height: 30px;
  border-radius: 50%;
  color: var(--fg-2);
}

.icon-btn:hover {
  background: var(--bg-sunken);
  color: var(--fg);
}

.icon-btn.on {
  color: var(--accent);
}

.icon-btn.bad:hover {
  color: var(--bad);
}

.field {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.label {
  color: var(--fg-3);
  font-size: var(--text-xs);
}

.input {
  width: 100%;
  padding: 9px 11px;
  border: 1px solid var(--line-strong);
  border-radius: var(--radius-md);
  background: var(--input-bg);
  color: var(--fg);
  font-size: var(--text-sm);
  line-height: 1.6;
  resize: vertical;
}

.input:focus {
  outline: 2px solid var(--focus);
  outline-offset: 1px;
}

.excerpt-input {
  font-size: 16px;
  line-height: 1.55;
  border-left: 2px solid var(--accent);
}

.sm-input {
  font-size: var(--text-xs);
}

.tag-picker {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}

.custom-tag {
  display: inline-flex;
  align-items: center;
  border: 0.5px solid var(--line-strong);
  border-radius: var(--radius-pill);
  background: var(--input-bg);
  overflow: hidden;
}

.tag-input {
  width: 100px;
  height: 24px;
  padding: 0 8px;
  border: 0;
  background: transparent;
  color: var(--fg);
  font-size: var(--text-xs);
  outline: none;
}

.tag-add-btn {
  display: grid;
  place-items: center;
  width: 24px;
  height: 24px;
  color: var(--fg-2);
}

.tag-add-btn:hover {
  background: var(--bg-sunken);
  color: var(--fg);
}

.ed-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding-top: 12px;
  border-top: 0.5px solid var(--line-hair);
}

.source-wrap {
  flex: 1;
  min-width: 0;
}

.source-link {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  color: var(--fg-2);
  font-size: var(--text-xs);
}

.source-link:hover {
  color: var(--fg);
}

.source-input {
  width: 100%;
  max-width: 280px;
  height: 30px;
  padding: 0 8px;
  border: 0.5px solid var(--line-soft);
  border-radius: var(--radius-sm);
  background: var(--bg-subtle);
  color: var(--fg);
  font-size: var(--text-xs);
}

@media (max-width: 820px) {
  .layout {
    grid-template-columns: 1fr;
  }

  .list-card {
    max-height: 320px;
  }
}
</style>
