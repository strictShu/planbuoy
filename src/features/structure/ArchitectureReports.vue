<script setup lang="ts">
import { ref, watch } from 'vue'
import { ArrowUpRight } from 'lucide-vue-next'
import { desktop, native } from '../../services/desktop'

const props = defineProps<{ project: string }>()
const reports = [
  ['product', '产品全景'],
  ['tech', '技术架构'],
  ['audit', '规划对照'],
] as const
type Kind = (typeof reports)[number][0]

const generatedAt = ref('')
const busy = ref(false)
const failed = ref(false)
let revision = 0
const format = new Intl.DateTimeFormat('zh-CN', { dateStyle: 'medium', timeStyle: 'short' })

watch(() => props.project, async (project) => {
  const request = ++revision
  generatedAt.value = ''
  busy.value = failed.value = false
  if (!native || !project) return
  try {
    const info = await desktop.architectureReports(project)
    if (request === revision && Number.isFinite(Date.parse(info.generatedAt))) {
      generatedAt.value = info.generatedAt
    }
  } catch {
    // Older desktop builds have no report service.
  }
}, { immediate: true })

async function openReport(kind: Kind) {
  if (busy.value || !generatedAt.value) return
  const request = revision
  busy.value = true
  failed.value = false
  try {
    const opened = await desktop.openArchitectureReport(props.project, kind)
    if (request === revision) failed.value = !opened
  } catch {
    if (request === revision) failed.value = true
  } finally {
    if (request === revision) busy.value = false
  }
}
</script>

<template>
  <section v-if="generatedAt" class="architectureReports" aria-label="架构报告" @pointerdown.stop>
    <strong>架构报告</strong>
    <span>离线快照 · <time :datetime="generatedAt">{{ format.format(new Date(generatedAt)) }}</time> 生成</span>
    <div class="reportLinks">
      <button v-for="[kind, label] in reports" :key="kind" type="button" :disabled="busy"
        :title="'在浏览器中打开' + label" @click="openReport(kind)">
        {{ label }}<ArrowUpRight aria-hidden="true" />
      </button>
    </div>
    <span v-if="failed" role="alert">打开失败，请检查工程授权和本地图册。</span>
  </section>
</template>

<style scoped>
.architectureReports, .reportLinks, .reportLinks button {
  display: flex;
  align-items: center;
  gap: 4px;
}
.architectureReports {
  flex-wrap: wrap;
  gap: 4px 12px;
  font-size: 12px;
  color: var(--muted);
}
.architectureReports strong {
  color: var(--text);
  font-size: 13px;
  font-weight: 600;
}
.reportLinks { flex-wrap: wrap }
.reportLinks button {
  font-size: 12px;
  padding: 5px 7px;
  color: var(--icon-route);
  white-space: nowrap;
}
.reportLinks svg { width: 13px; height: 13px }
.architectureReports [role="alert"] { color: var(--text) }
</style>
