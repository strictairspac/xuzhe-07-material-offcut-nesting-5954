export type InputValue = string | number
export type Field = { key: string; label: string; type: 'number' | 'text' | 'select'; unit?: string; min?: number; max?: number; step?: number; options?: string[] }
export type Item = { id: string; name: string; group: string; values: Record<string, InputValue>; note: string }
export type Scenario = { name: string; description: string; values: Record<string, InputValue> }
export type Tone = 'good' | 'warn' | 'neutral'
export type Finding = { id: string; title: string; detail: string; value: string; tone: Tone }
export type Metric = { label: string; value: string; detail: string }
export type Mark = { label: string; value: number; limit?: number; group?: string }
export type Plot = { title: string; unit: string; marks: Mark[]; variant: 'bars' | 'line' | 'range' | 'matrix' | 'stack' }
export type Result = { headline: string; summary: string; metrics: Metric[]; findings: Finding[]; plot: Plot }
export type Parameters = Record<string, InputValue>

export type Role = 'operator' | 'reviewer' | 'reader'
/** 凭证来源标记：本机演算或从交接凭证导回 */
export type VoucherOrigin = { source: 'voucher'; workspace: string; importedAt: string }
export type Snapshot = {
  id: string
  at: string
  scenario: string
  parameters: Parameters
  inputs: string[]
  result: Result
  /** 试排当时各零件的完整规格（尺寸与纹向），随凭证一并导回 */
  sources?: Item[]
  /** 从凭证另开试排时，记录原凭证单号；本机演算无此标记 */
  trace?: { fromRunId: string; voucher?: string }
  /** 导回凭证的来源信息 */
  origin?: VoucherOrigin
}
export type Handoff = { runId: string; at: string; note: string }
export type State = { items: Item[]; runs: Snapshot[]; handoffs: Handoff[]; role: Role }

/** 交接凭证文件结构 */
export type Voucher = {
  format: 'offcut-handoff'
  version: 2
  workspace: string
  run: Snapshot
  handoff: Handoff | null
}

/** 凭证导回结果 */
export type ImportOutcome =
  | { status: 'archived'; runId: string; legacy: boolean }
  | { status: 'duplicate'; runId: string }
  | { status: 'conflict'; runId: string; differences: string[] }
  | { status: 'invalid'; reason: string }

/** 从凭证另开试排的临时会话，仅存在于当前浏览器页面内 */
export type TrialSession = {
  fromRunId: string
  voucherWorkspace: string
  scenario: string
  parameters: Parameters
  items: Item[]
}
