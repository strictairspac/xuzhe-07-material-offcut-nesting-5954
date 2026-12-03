import { evaluate } from '../domain/analysis'
import type { Item, Parameters, Snapshot } from './types'

export function createSnapshot(items: Item[], values: Parameters, scenario: string, trace?: Snapshot['trace']): Snapshot {
  const inputs = items.map(item => item.name + ' · ' + item.id)
  const parameters = { ...values }
  return {
    id: crypto.randomUUID(),
    at: new Date().toISOString(),
    scenario, parameters, inputs,
    // 留存试排当时的完整规格（尺寸与纹向），导出凭证时随单带走
    sources: items.map(item => ({ ...item, values: { ...item.values } })),
    ...(trace ? { trace } : {}),
    result: evaluate(items, parameters)
  }
}
