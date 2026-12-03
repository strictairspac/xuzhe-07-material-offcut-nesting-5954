import type { Handoff, Snapshot, Voucher } from './types'
import { meta } from './workspace'

export function buildVoucher(run: Snapshot, handoff?: Handoff): Voucher {
  return {
    format: 'offcut-handoff',
    version: 2,
    workspace: meta.title,
    // run.sources 已携带试排当时各零件的尺寸与纹向
    run,
    handoff: handoff ?? null,
  }
}

export function exportHandoff(run: Snapshot, handoff?: Handoff) {
  const text = JSON.stringify(buildVoucher(run, handoff), null, 2)
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json;charset=utf-8' }))
  const anchor = Object.assign(document.createElement('a'), {
    href: url,
    download: meta.slug + '-' + run.id.slice(0, 8) + '.json',
  })
  document.body.append(anchor)
  anchor.click()
  anchor.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
