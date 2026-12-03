<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { meta } from '../core/workspace'
import { controls, scenarios } from '../domain/controls'
import { isSpecComplete } from '../core/voucher'
import { useWorkspace, workspace } from '../store'
import FieldInput from '../components/FieldInput.vue'
import ResultPanel from '../components/ResultPanel.vue'
import ScenarioPicker from '../components/ScenarioPicker.vue'
import SectionHead from '../components/SectionHead.vue'

const app = useWorkspace()
const route = useRoute()
const router = useRouter()
const scenarioIndex = ref(0)
const values = ref({ ...scenarios[0].values })
const excluded = ref<string[]>([])
const error = ref('')
const run = computed(() => app.state.runs[0])
const trial = computed(() => workspace.trialSession())
const trialItems = computed(() => trial.value?.items ?? [])
const localItems = computed(() => app.state.items)

// 进入凭证试排会话时，带入凭证当时的演算参数；退出后回到本机方案
watch(trial, session => {
  if (session) {
    values.value = { ...session.parameters }
    error.value = ''
  } else {
    values.value = { ...scenarios[scenarioIndex.value].values }
  }
}, { immediate: true })

onMounted(() => {
  if (route.query.trial && !trial.value) {
    error.value = '凭证试排会话已失效，请回锯房交接重新从凭证另开。'
    router.replace({ path: '/workbench' })
  }
})

function choose(index: number) {
  scenarioIndex.value = index
  values.value = { ...scenarios[index].values }
  error.value = ''
}
function toggle(id: string) {
  excluded.value = excluded.value.includes(id) ? excluded.value.filter(value => value !== id) : [...excluded.value, id]
}
function startLocal() {
  workspace.clearTrial()
  router.replace({ path: '/workbench' })
  excluded.value = []
}
function submitLocal() {
  const selected = localItems.value.filter(item => !excluded.value.includes(item.id)).map(item => item.id)
  error.value = workspace.run(values.value, scenarios[scenarioIndex.value].name, selected)
}
function submitTrial() {
  // 表单参数写回会话后再演算；零件规格始终保持凭证原值
  workspace.updateTrialParameters(values.value)
  const message = workspace.runTrial()
  if (message) {
    error.value = message
    if (!workspace.trialSession()) router.push('/handoff')
  } else {
    router.push('/handoff')
  }
}
</script>

<template>
  <main>
    <SectionHead :title="meta.modules[2]" hint="选择方案与输入记录，生成可以复核的结果。" />
    <section v-if="trial" class="panel trial-banner" role="status">
      <div>
        <h2>凭证另开试排</h2>
        <p class="muted">来源 {{ trial.voucherWorkspace }} · 原凭证单号 {{ trial.fromRunId.slice(0, 8) }} · 沿用试排当时的零件尺寸与纹向，本机同号零件的修改不影响本单。算完后到{{ meta.modules[3] }}另行签发。</p>
      </div>
      <AppButton @click="startLocal">退出并改用本机零件</AppButton>
    </section>
    <div class="work-grid">
      <form class="panel" novalidate @submit.prevent="trial ? submitTrial() : submitLocal()">
        <template v-if="!trial">
          <h2>演算方案</h2><ScenarioPicker :active="scenarioIndex" @choose="choose" />
        </template>
        <template v-else>
          <h2>凭证演算参数</h2>
          <p class="muted">方案：{{ trial.scenario }} · 凭证导出时的锯缝与修边已带入，可按本机锯况调整，零件规格保持凭证原值。</p>
        </template>
        <div class="form-grid compact">
          <FieldInput v-for="field in controls" :key="field.key" :field="field" :value="values[field.key] ?? ''"
            @change="values[field.key] = $event" />
        </div>
        <fieldset class="checklist"><legend>{{ trial ? '凭证零件（原规格）' : '输入记录' }}</legend>
          <template v-if="trial">
            <label v-for="item in trialItems" :key="item.id" class="trial-item">
              <span class="trial-item-name">{{ item.name }} <small>{{ item.id }}</small></span>
              <small class="trial-spec">{{ isSpecComplete(item) ? `${item.values.width} × ${item.values.height} mm · ${item.values.grain}` : '规格不全，排不了的原因见结果' }}</small>
              <StatusPill v-if="!isSpecComplete(item)" tone="warn">资料不全</StatusPill>
            </label>
          </template>
          <template v-else>
            <label v-for="item in localItems" :key="item.id"><input type="checkbox" :checked="!excluded.includes(item.id)" @change="toggle(item.id)" />{{ item.name }}</label>
          </template>
        </fieldset>
        <div class="actions"><AppButton primary type="submit" :disabled="app.state.role === 'reader'">{{ trial ? '按凭证原规格试排' : meta.action }}</AppButton>
          <RouterLink v-if="run" class="app-link" to="/handoff">转到{{ meta.modules[3] }}</RouterLink>
        </div>
        <p v-if="error" class="feedback" role="alert">{{ error }}</p>
      </form>
      <ResultPanel v-if="run" :result="run.result" />
      <section v-else class="panel"><h2>等待演算</h2><p>{{ meta.method }}</p></section>
    </div>
  </main>
</template>
