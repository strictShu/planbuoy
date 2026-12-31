<script setup lang="ts">
import { computed, ref } from 'vue'
import { FolderPlus, Folders, Folder, Plus, Route, ChevronRight, FileText, History, Paperclip, Network } from 'lucide-vue-next'
import { state as s, type Task } from '../../stores/workspace'
import { projectMain } from './projects'
import { homePlan, pickup, projectLabel } from '../home/home'
import CapabilityMap from '../structure/CapabilityMap.vue'
import KnowledgeSource from '../knowledge/KnowledgeSource.vue'
import { useKnowledge } from '../knowledge/knowledge'
import { panorama } from '../structure/panorama'
import type { Plan } from '../roadmap/roadmap'
const props = defineProps<{ page: number; project: string; tasks: Task[]; plans: Plan[]; plan?: Plan }>()
const emit = defineEmits<{
  go: [page: number, project: string]
  task: [t: Task]
  intake: [existing: boolean]
  source: [task?: Task]
  document: [task: Task]
  route: [id: string, code?: string]
  lens: [id:string,name?:string]
  edit: []
  switchMain: [t: Task]
}>()
const info = computed(() => s.projectInfo?.[props.project])
const knowledge = useKnowledge(() => props.page === 9 ? props.project : '')
const sourceGroups = computed(() => panorama(props.project, props.tasks, activePlan.value).groups)
const main = computed(() => projectMain(props.project, props.tasks))
const label = (key: string) => projectLabel(key, s.plans, s.projects)
const activePlan = computed(() => homePlan(props.plans, props.tasks, props.project,
  pickup(props.tasks, s.engineering, props.project)) || props.plan)
const refs = computed(() => props.tasks.filter(t => t.document || t.reference?.trim()))
const rows = computed(() => {
  const byProject = new Map<string, Task[]>()
  for (const t of s.tasks) {
    if (!byProject.has(t.project)) byProject.set(t.project, [])
    byProject.get(t.project)!.push(t)
  }
  return s.projects.map(p => {
    const items = byProject.get(p) || []
    const lead = pickup(items, s.engineering, p)?.current || projectMain(p, items)
    return { name: p, lead, count: items.filter(t => t.status !== '已完成').length }
  })
})
const count = ref(30)
</script>
<template>
  <div v-if="page===7" class="hub projectList">
    <div class="hubTitle"><h2><Folders />我的项目 <small>{{ rows.length }}</small></h2>
      <details><summary>手动管理</summary>
      <button @click="emit('intake', false)"><Plus />新建项目</button>
      <button class="plain" data-action="intake" @click="emit('intake', true)"><FolderPlus />接入已有项目</button></details>
    </div>
    <p v-if="!rows.length" class="hint">暂无项目。接入后，已授权工程会随首个任务出现。</p>
    <div class="projectLine" v-for="p in rows" :key="p.name">
      <button :data-project="p.name" @click="emit('go',8,p.name)">
        <Folder /><span><b>{{ label(p.name) }}</b><small>{{ p.lead?.title || '暂无接续记录' }}</small></span>
        <small>{{ p.count }} 项未完成</small><ChevronRight />
      </button>
    </div>
  </div>
  <div v-else-if="page===8" class="hub overview" :data-project="project">
    <div class="hubTitle">
      <h2><Folder />{{ label(project) }}</h2>
      <button data-action="function-map" @click="emit('lens','function')"><Network />功能架构</button>
      <button @click="emit('go',9,project)"><FileText />关联资料</button>
      <button @click="emit('go',4,project)"><History />工作记录</button>
    </div>
    <div class="overviewSummary">
      <p v-if="info?.summary || activePlan?.goal">{{ info?.summary || activePlan?.goal }}</p>
      <button @click="emit('route',activePlan?.id || '')"><Route />{{ activePlan?.title || '开发路线' }}<ChevronRight /></button>
    </div>
    <CapabilityMap :project="project" :tasks="tasks" :plan="activePlan"
      @task="emit('task',$event)" @document="emit('document',$event)"
      @route="(id,code)=>emit('route',id,code)" @full="emit('lens','product',$event)"
      @sources="emit('go',9,project)" @list="emit('go',0,project)" />
  </div>
  <div v-else class="hub documents" :data-project="project">
    <div class="hubTitle"><h2><FileText />关联资料</h2>
      <button v-if="tasks.length" data-action="document" @click="emit('document',main || tasks[0])">关联任务文档</button>
      <button class="outline" data-action="source" @click="emit('source')"><Paperclip />关联资料</button>
    </div>
    <KnowledgeSource documents :project="project" :knowledge="knowledge" :groups="sourceGroups" @task="emit('task',$event)" />
    <div v-if="info?.source || info?.summary" class="sourceLine">
      <div><b>项目来源 · {{ label(project) }}</b><p v-if="info.source">{{ info.source }}</p><small>{{ info.summary }}</small></div>
      <button @click="emit('source')">编辑来源</button>
    </div>
    <div class="sourceLine" v-for="t in refs.slice(0,count)" :key="t.id" :data-task-id="t.id">
      <div><b>{{ t.title }} · {{ t.id }}</b><p v-if="t.reference">{{ t.reference }}</p>
        <template v-if="t.document">
          <p>{{ t.document.location }} · {{ t.document.section }}</p>
          <small :data-document-state="t.document.state">{{ t.document.state }} {{ t.document.checkedAt ? new Date(t.document.checkedAt).toLocaleString() : '' }}</small>
        </template>
      </div>
      <button data-action="document" @click="emit('document',t)">{{ t.document?'核对文档':'关联文档' }}</button>
      <button @click="emit('source',t)">编辑引用</button>
      <button @click="emit('task',t)">定位任务<ChevronRight /></button>
    </div>
    <button v-if="refs.length>count" @click="count+=30">显示更多引用</button>
    <p v-if="!refs.length && !info?.source && knowledge.source.state==='未关联'" class="hint">暂无关联资料。</p>
  </div>
</template>

<style scoped>
.overview.hub { padding-top: 10px }
.overview .hubTitle { min-height: 44px }
.overview .hubTitle button { padding-inline: 6px }
.overviewSummary { color: var(--soft); font-size: 13px; gap: 16px }
.overviewSummary button { margin-left: auto; padding-right: 6px; overflow-wrap: anywhere }
.overviewSummary p { line-height: 1.6 }
@media (max-height: 760px) {
  .overview.hub { padding-top: 3px }
  .overview .hubTitle { min-height: 36px }
  .overviewSummary p { margin: 0 }
  .overviewSummary button { padding-block: 2px }
}
</style>
