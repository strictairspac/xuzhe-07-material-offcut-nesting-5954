import type { ImportOutcome, Item, Snapshot, Voucher } from './types'

/** 规格字段：沿板长边尺寸、沿板短边尺寸、纹向 */
const sizeKeys = ['width', 'height'] as const
const grainKey = 'grain'
const grainOptions = ['锁定长边', '允许旋转']

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function asText(value: unknown): string {
  return typeof value === 'string' ? value : String(value ?? '')
}

/** 判断尺寸字段是否缺失或不可用（旧数据迁移后可能缺原尺寸） */
export function missingSize(value: unknown): boolean {
  if (typeof value !== 'number' || !Number.isFinite(value)) return true
  return value <= 0
}

/** 规格是否完整：尺寸与纹向齐备，才能参与试排 */
export function isSpecComplete(item: Item): boolean {
  return !missingSize(item.values.width) && !missingSize(item.values.height) &&
    typeof item.values[grainKey] === 'string' && grainOptions.includes(item.values[grainKey] as string)
}

/**
 * 说明零件为什么排不了。
 * 旧数据迁移后缺原尺寸时，逐项点名缺失字段；纹向缺失时要求先补纹向。
 */
export function exclusionReason(item: Item): string {
  const missing: string[] = []
  if (missingSize(item.values.width)) missing.push('沿板长边尺寸')
  if (missingSize(item.values.height)) missing.push('沿板短边尺寸')
  if (missing.length) return `迁移资料缺${missing.join('、')}，无法核对净空，补全原尺寸后再排。`
  const grain = item.values[grainKey]
  if (typeof grain !== 'string' || !grainOptions.includes(grain)) return '迁移资料缺纹向，无法判断能否旋转，请先补纹向。'
  return '规格不完整，请补全后再排。'
}

/** 从演算输入中提取当时的零件规格（深拷贝，避免与本机记录互相影响） */
export function snapshotItems(run: Snapshot): Item[] {
  const sources = run.sources ?? []
  return sources.map(item => ({
    id: item.id,
    name: item.name,
    group: item.group,
    note: item.note,
    values: { ...item.values },
  }))
}

/** 比对两份同单号零件的内容差异（尺寸、纹向、名称、分组） */
export function diffItem(incoming: Item, existing: Item): string[] {
  const differences: string[] = []
  const labels: Record<string, string> = { width: '沿板长边尺寸', height: '沿板短边尺寸', grain: '纹向' }
  for (const key of [...sizeKeys, grainKey]) {
    if (String(incoming.values[key] ?? '') !== String(existing.values[key] ?? '')) {
      differences.push(`${labels[key]}：凭证 ${asText(incoming.values[key]) || '—'} / 本机 ${asText(existing.values[key]) || '—'}`)
    }
  }
  if (incoming.name !== existing.name) differences.push(`名称：凭证 ${incoming.name || '—'} / 本机 ${existing.name || '—'}`)
  if (incoming.group !== existing.group) differences.push(`分组：凭证 ${incoming.group || '—'} / 本机 ${existing.group || '—'}`)
  return differences
}

function normalizeLegacyRun(raw: Record<string, unknown>): Snapshot {
  // v1 凭证没有 sources：旧数据迁移后保留可查询信息，尺寸缺失由排料原因说明
  const inputs = Array.isArray(raw.inputs) ? raw.inputs.map(asText) : []
  const sources: Item[] = inputs.map(text => {
    const [name, id] = text.includes(' · ') ? text.split(' · ') : [text, text]
    return { id: id || name, name: name || id || '未命名零件', group: '凭证迁移', note: '旧版凭证未携带原尺寸，迁移后仅可查询。', values: { width: '', height: '', grain: '' } }
  })
  const fallbackResult: Snapshot['result'] = {
    headline: '凭证结果待复核', summary: '旧版凭证未携带完整结果。', metrics: [], findings: [],
    plot: { title: '', unit: '', marks: [], variant: 'bars' },
  }
  return {
    id: asText(raw.id) || crypto.randomUUID(),
    at: asText(raw.at) || new Date().toISOString(),
    scenario: asText(raw.scenario) || '凭证演算',
    parameters: isRecord(raw.parameters) ? (raw.parameters as Snapshot['parameters']) : {},
    inputs,
    result: isRecord(raw.result) ? (raw.result as Snapshot['result']) : fallbackResult,
    sources,
  }
}

/** 解析凭证文件，兼容 v1（无 format/sources）与 v2 */
export function parseVoucher(data: unknown): { voucher?: Voucher; reason: string } {
  if (!isRecord(data)) return { reason: '文件不是有效的交接凭证。' }
  const runRaw = data.run
  if (!isRecord(runRaw)) return { reason: '凭证缺少演算记录（run）。' }
  if (!asText(runRaw.id)) return { reason: '凭证缺少演算单号，无法入档。' }

  const legacy = data.format !== 'offcut-handoff'
  const run = legacy ? normalizeLegacyRun(runRaw) : (runRaw as Snapshot)
  // 即便标记为新版，缺 sources 时也按旧数据处理，保证可查询且能说明排不了的原因
  let sources: Item[]
  if (Array.isArray(run.sources) && run.sources.length) sources = run.sources
  else sources = normalizeLegacyRun(runRaw).sources ?? []
  run.sources = sources
  if (!Array.isArray(run.inputs) || !run.inputs.length) run.inputs = sources.map(item => item.name + ' · ' + item.id)

  const handoff = isRecord(data.handoff) ? (data.handoff as Voucher['handoff']) : null
  const voucher: Voucher = {
    format: 'offcut-handoff',
    version: 2,
    workspace: asText(data.workspace) || '未知作房',
    run,
    handoff,
  }
  return { voucher, reason: '' }
}

/**
 * 凭证导回判定：
 * - 同单号且内容一致 → 重复，不重复入档
 * - 同单号但内容有出入 → 冲突，保留先入档的那份并返回差异
 * - 单号不存在 → 入档（legacy 标记旧版凭证）
 */
export function classifyImport(voucher: Voucher, existing: Snapshot[]): ImportOutcome {
  const run = voucher.run
  const prior = existing.find(row => row.id === run.id)
  if (!prior) return { status: 'archived', runId: run.id, legacy: run.sources?.some(item => !isSpecComplete(item)) ?? false }

  const incoming = snapshotItems(run)
  const held = snapshotItems(prior)
  const differences: string[] = []
  for (const item of incoming) {
    const same = held.find(row => row.id === item.id)
    if (!same) {
      differences.push(`零件 ${item.id}（${item.name || '未命名'}）只存在于新凭证，本机先入档凭证中没有。`)
      continue
    }
    differences.push(...diffItem(item, same).map(text => `${item.id} ${text}`))
  }
  for (const item of held) {
    if (!incoming.some(row => row.id === item.id)) {
      differences.push(`零件 ${item.id}（${item.name || '未命名'}）只存在于先入档凭证，新凭证中没有。`)
    }
  }
  if (differences.length) return { status: 'conflict', runId: run.id, differences }
  return { status: 'duplicate', runId: run.id }
}
