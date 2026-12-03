<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { buildVoucher, exportHandoff } from '../core/exports'
import { meta, rowTime } from '../core/workspace'
import { parseVoucher } from '../core/voucher'
import type { ImportOutcome, Snapshot } from '../core/types'
import { useWorkspace, workspace } from '../store'
import ResultPanel from '../components/ResultPanel.vue'
import SectionHead from '../components/SectionHead.vue'

const app = useWorkspace()
const router = useRouter()
const selected = ref('')
const note = ref('')
const error = ref('')
const outcome = ref<ImportOutcome & { message?: string }>()
const fileInput = ref<HTMLInputElement>()
const run = computed(() => app.state.runs.find(row => row.id === selected.value) ?? app.state.runs[0])
const signed = computed(() => app.state.handoffs.find(item => item.runId === run.value?.id))
const canManage = computed(() => app.state.role !== 'reader')
function choose(id: string) {
  selected.value = id
  note.value = ''
  error.value = ''
}
async function pickFile(event: Event) {
  const file = (event.target as HTMLInputElement).files?.[0]
  if (!file) return
  outcome.value = undefined
  error.value = ''
  try {
    const data = JSON.parse(await file.text())
    const { voucher, reason } = parseVoucher(data)
    if (!voucher) {
      outcome.value = { status: 'invalid', reason }
      return
    }
    const result = workspace.importVoucher(voucher)
    if (result.status === 'archived') selected.value = result.runId
    outcome.value = result
  } catch {
    outcome.value = { status: 'invalid', reason: '文件无法解析，请确认是本站导出的交接凭证 JSON。' }
  } finally {
    if (fileInput.value) fileInput.value.value = ''
  }
}
function retryTrial(source: Snapshot) {
  const message = workspace.openTrial(source)
  if (message) {
    error.value = message
    return
  }
  router.push({ path: '/workbench', query: { trial: source.id } })
}
function outcomeText(value: ImportOutcome): string {
  switch (value.status) {
    case 'archived': return value.legacy ? '凭证已导回入档；其中旧版零件缺原尺寸，可在结果中查看排不了的原因。' : '凭证已导回入档。'
    case 'duplicate': return '同单号凭证已在档，未重复导入。'
    case 'conflict': return '同单号内容有出入，按规则保留先入档的那份，本次未覆盖。'
    case 'invalid': return value.reason
  }
}
</script>

<template>
  <main>
    <SectionHead :title="meta.modules[3]" hint="检查输入快照和演算结论，签发并导出交接凭证；换电脑后可在此导回凭证接着试排。" />
    <section class="panel import-panel">
      <div class="actions">
        <h2>凭证导回</h2>
        <AppButton :disabled="!canManage" @click="fileInput?.click()">导入交接凭证</AppButton>
        <input ref="fileInput" type="file" accept="application/json,.json" hidden @change="pickFile" />
      </div>
      <p class="muted">导入同一份凭证不会重复入档；同单号内容有出入时提示冲突并保留先入档的那份。</p>
      <div v-if="outcome" class="import-outcome" :data-tone="outcome.status" role="status">
        <strong>{{ outcomeText(outcome) }}</strong>
        <ul v-if="outcome.status === 'conflict'">
          <li v-for="(line, index) in outcome.differences" :key="index">{{ line }}</li>
        </ul>
      </div>
    </section>
    <div v-if="run" class="work-grid">
      <div class="result-stack">
        <section class="panel"><h2>演算历史</h2><div class="run-list">
          <button v-for="row in app.state.runs" :key="row.id" class="run-choice" :aria-pressed="run.id === row.id" @click="choose(row.id)">
            <span class="run-choice-head">
              <strong>{{ row.scenario }}</strong>
              <span class="run-badges">
                <StatusPill v-if="row.origin?.source === 'voucher'" tone="neutral">凭证导回</StatusPill>
                <StatusPill v-if="row.trace" tone="good">源自凭证</StatusPill>
              </span>
            </span>
            <small>{{ rowTime(row.at) }} · {{ row.inputs.length }} 条输入</small>
            <small v-if="row.trace" class="muted">由凭证 {{ row.trace.fromRunId.slice(0, 8) }} 另开，已另行生成单号</small>
          </button>
        </div></section>
        <section class="panel">
          <div class="actions"><h2>交接凭证</h2><StatusPill :tone="signed ? 'good' : 'neutral'">{{ signed ? '已签发' : '待签发' }}</StatusPill></div>
          <p v-if="signed" class="signed-note">{{ signed.note }}<br /><small>{{ rowTime(signed.at) }}</small></p>
          <label v-else class="field"><span>交接说明</span><textarea v-model="note" rows="3" :disabled="app.state.role !== 'reviewer'" /></label>
          <p v-if="run.origin" class="muted">来源：{{ run.origin.workspace }} · {{ rowTime(run.origin.importedAt) }} 导回</p>
          <p v-if="run.trace" class="muted">本单从凭证 {{ run.trace.fromRunId.slice(0, 8) }}（{{ run.trace.voucher }}）另开试排，需另行签发。</p>
          <div class="actions action-row">
            <AppButton v-if="!signed" primary :disabled="app.state.role !== 'reviewer'" @click="error = workspace.sign(run.id, note)">{{ meta.handoff }}</AppButton>
            <AppButton :disabled="!canManage" @click="exportHandoff(run, signed)">导出凭证</AppButton>
            <AppButton v-if="run.origin?.source === 'voucher'" :disabled="!canManage" @click="retryTrial(run)">从凭证另开试排</AppButton>
          </div>
          <p v-if="error" class="feedback" role="alert">{{ error }}</p>
          <p v-if="!signed && app.state.role !== 'reviewer'">请切换到复核员签发。</p>
        </section>
      </div>
      <ResultPanel :result="run.result" />
    </div>
    <section v-else class="empty">暂无结果。<RouterLink class="app-link" to="/workbench">前往{{ meta.modules[2] }}</RouterLink></section>
  </main>
</template>
