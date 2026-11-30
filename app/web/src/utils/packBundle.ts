/**
 * 零依赖一键导入解析器：
 * - 支持单个/多个 .json 文件（完整内容包与独立 *-analysis.json 自动配对合并）
 * - 支持直接拖入 .zip 压缩包（利用浏览器原生 DecompressionStream 解压 Store / Deflate）
 */

export interface BundlePackItem {
  id: string
  fileName: string
  title: string
  label: string
  kind: 'reading' | 'deck'
  paragraphsCount: number
  questionsCount: number
  itemsCount: number
  hasReview: boolean
  hasGuide: boolean
  scoreText: string
  mergedAnalysis?: boolean
  raw: Record<string, unknown>
}

export interface StandaloneAnalysisItem {
  packId: string
  fileName: string
  rawText: string
}

export interface ParsedBundleResult {
  packs: BundlePackItem[]
  standaloneAnalyses: StandaloneAnalysisItem[]
  errors: string[]
}

async function inflateRaw(compressed: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('当前浏览器不支持原生 ZIP 解压，请直接选择 .json 文件')
  }
  const ds = new DecompressionStream('deflate-raw')
  const writer = ds.writable.getWriter()
  const copy = new Uint8Array(compressed.byteLength)
  copy.set(compressed)
  void writer.write(copy).then(() => writer.close())
  const ab = await new Response(ds.readable).arrayBuffer()
  return new Uint8Array(ab)
}

/** 轻量原生 ZIP 解压，提取其中全部 .json 文件（忽略 __MACOSX 与目录项） */
async function extractJsonEntriesFromZip(
  buf: ArrayBuffer,
): Promise<{ name: string; text: string }[]> {
  const bytes = new Uint8Array(buf)
  const view = new DataView(buf)
  const decoder = new TextDecoder('utf-8')

  // 从末尾向前查找 End of Central Directory (0x06054b50)
  let eocdOffset = -1
  const minOffset = Math.max(0, bytes.length - 65557)
  for (let i = bytes.length - 22; i >= minOffset; i -= 1) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocdOffset = i
      break
    }
  }
  if (eocdOffset < 0) {
    throw new Error('无效的 ZIP 压缩包格式')
  }

  const totalEntries = view.getUint16(eocdOffset + 10, true)
  const cdOffset = view.getUint32(eocdOffset + 16, true)

  const out: { name: string; text: string }[] = []
  let ptr = cdOffset

  for (let i = 0; i < totalEntries; i += 1) {
    if (ptr + 46 > bytes.length || view.getUint32(ptr, true) !== 0x02014b50) break
    const method = view.getUint16(ptr + 10, true)
    const compSize = view.getUint32(ptr + 20, true)
    const nameLen = view.getUint16(ptr + 28, true)
    const extraLen = view.getUint16(ptr + 30, true)
    const commentLen = view.getUint16(ptr + 32, true)
    const localOffset = view.getUint32(ptr + 42, true)

    const rawName = decoder.decode(bytes.subarray(ptr + 46, ptr + 46 + nameLen))
    ptr += 46 + nameLen + extraLen + commentLen

    const lower = rawName.toLowerCase()
    if (rawName.endsWith('/') || lower.includes('__macosx/') || !lower.endsWith('.json')) {
      continue
    }

    if (localOffset + 30 > bytes.length || view.getUint32(localOffset, true) !== 0x04034b50) {
      continue
    }
    const localNameLen = view.getUint16(localOffset + 26, true)
    const localExtraLen = view.getUint16(localOffset + 28, true)
    const dataStart = localOffset + 30 + localNameLen + localExtraLen
    const slice = bytes.subarray(dataStart, dataStart + compSize)

    let contentBytes: Uint8Array
    if (method === 0) {
      contentBytes = slice
    } else if (method === 8) {
      contentBytes = await inflateRaw(slice)
    } else {
      continue
    }
    const baseName = rawName.split('/').pop() || rawName
    out.push({ name: baseName, text: decoder.decode(contentBytes) })
  }

  return out
}

function inferIdFromFileName(name: string): string {
  return name
    .replace(/\.json$/i, '')
    .replace(/-analysis$/i, '')
    .replace(/_analysis$/i, '')
    .trim()
    .replace(/[^a-zA-Z0-9._-]/g, '-')
}

function toBundlePackItem(
  raw: Record<string, unknown>,
  fileName: string,
  mergedAnalysis = false,
): BundlePackItem {
  const id = String(raw.id ?? '').trim() || inferIdFromFileName(fileName)
  raw.id = id
  const kind = raw.kind === 'deck' ? 'deck' : 'reading'
  const meta = (raw.meta && typeof raw.meta === 'object' ? raw.meta : {}) as Record<string, unknown>
  const title = String(meta.title ?? id).trim() || id
  const label = [meta.book, meta.test, meta.passage].filter(Boolean).join(' · ')
  const paragraphs = Array.isArray(raw.paragraphs) ? raw.paragraphs : []
  const questionGroups = Array.isArray(raw.questionGroups)
    ? (raw.questionGroups as { items?: unknown[] }[])
    : []
  const questionsCount = questionGroups.reduce(
    (sum, g) => sum + (Array.isArray(g.items) ? g.items.length : 0),
    0,
  )
  const itemsCount = Array.isArray(raw.items) ? raw.items.length : 0
  const att = (raw.attempt && typeof raw.attempt === 'object' ? raw.attempt : null) as Record<
    string,
    unknown
  > | null
  const scoreText = att && att.total ? `${att.score ?? 0} / ${att.total}` : ''

  return {
    id,
    fileName,
    title,
    label,
    kind,
    paragraphsCount: paragraphs.length,
    questionsCount,
    itemsCount,
    hasReview: Boolean(raw.review),
    hasGuide: Boolean(raw.guide),
    scoreText,
    mergedAnalysis,
    raw,
  }
}

export async function parsePackBundleFiles(
  files: FileList | File[],
): Promise<ParsedBundleResult> {
  const jsonEntries: { name: string; text: string }[] = []
  const errors: string[] = []

  for (const file of Array.from(files)) {
    const lower = file.name.toLowerCase()
    try {
      if (lower.endsWith('.zip')) {
        const buf = await file.arrayBuffer()
        const extracted = await extractJsonEntriesFromZip(buf)
        if (!extracted.length) {
          errors.push(`${file.name} 中未找到 .json 文件`)
        } else {
          jsonEntries.push(...extracted)
        }
      } else if (lower.endsWith('.json')) {
        jsonEntries.push({ name: file.name, text: await file.text() })
      } else {
        errors.push(`已跳过不支持的文件：${file.name}`)
      }
    } catch (err) {
      errors.push(`${file.name}: ${err instanceof Error ? err.message : '读取失败'}`)
    }
  }

  const packMap = new Map<string, { raw: Record<string, unknown>; fileName: string }>()
  const analysisList: { id: string; fileName: string; obj: Record<string, unknown>; rawText: string }[] = []

  for (const entry of jsonEntries) {
    try {
      const parsed = JSON.parse(entry.text.replace(/^\uFEFF/, ''))
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        errors.push(`${entry.name}: 不是有效的 JSON 对象`)
        continue
      }
      const obj = parsed as Record<string, unknown>
      const isFullPack = Array.isArray(obj.paragraphs) || Array.isArray(obj.items)
      const isAnalysis = Boolean(obj.review || obj.guide || obj.lexicon)

      if (isFullPack) {
        const id = String(obj.id ?? '').trim() || inferIdFromFileName(entry.name)
        obj.id = id
        packMap.set(id, { raw: obj, fileName: entry.name })
      } else if (isAnalysis) {
        const id = String(obj.packId ?? obj.id ?? '').trim() || inferIdFromFileName(entry.name)
        analysisList.push({ id, fileName: entry.name, obj, rawText: entry.text })
      } else {
        errors.push(`${entry.name}: 未识别为内容包或复盘 JSON`)
      }
    } catch {
      errors.push(`${entry.name}: JSON 语法解析失败`)
    }
  }

  // 把同 id 的独立 analysis.json 自动合并进对应的完整包
  const mergedIds = new Set<string>()
  const standaloneAnalyses: StandaloneAnalysisItem[] = []
  for (const ana of analysisList) {
    const target = packMap.get(ana.id)
    if (target) {
      if (ana.obj.review) target.raw.review = ana.obj.review
      if (ana.obj.guide) target.raw.guide = ana.obj.guide
      if (ana.obj.lexicon && typeof ana.obj.lexicon === 'object') {
        target.raw.lexicon = {
          ...((target.raw.lexicon as Record<string, unknown>) ?? {}),
          ...(ana.obj.lexicon as Record<string, unknown>),
        }
      }
      mergedIds.add(ana.id)
    } else {
      standaloneAnalyses.push({
        packId: ana.id,
        fileName: ana.fileName,
        rawText: ana.rawText,
      })
    }
  }

  const packs = Array.from(packMap.entries()).map(([id, entry]) =>
    toBundlePackItem(entry.raw, entry.fileName, mergedIds.has(id)),
  )

  return { packs, standaloneAnalyses, errors }
}
