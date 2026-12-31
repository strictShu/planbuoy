<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import {
  ArrowRight, ArrowUpRight, BookOpen, Bot, Box, ChevronRight, Focus, History,
  Layers3, ListChecks, MapPin, Monitor, Network, Paperclip, PanelsTopLeft, Pencil, Route, X,
} from 'lucide-vue-next'
import type { Task } from '../../stores/workspace'
import { state as s } from '../../stores/workspace'
import type { Plan } from '../roadmap/roadmap'
import { panorama, scope, type Capability, type CapabilityItem } from './panorama'
import EvidenceList from '../evidence/EvidenceList.vue'
import { useKnowledge } from '../knowledge/knowledge'
import KnowledgeSource from '../knowledge/KnowledgeSource.vue'

const props = defineProps<{ project: string; tasks: Task[]; plan?: Plan; atlas?: boolean; busy?: boolean }>()
const emit = defineEmits<{
  task: [task: Task]
  document: [task: Task]
  route: [plan: string, code: string]
  full: [path?: string]
  rename: [key: string, name: string]
  sources: []
  list: []
}>()
const map = computed(() => panorama(props.project, props.tasks, props.plan))
const info = computed(() => s.projectInfo?.[props.project])
const glyphs: Record<string, typeof Box> = {
  '我的工作': ListChecks, '三个入口': PanelsTopLeft, '工作接续': History,
  '项目与计划': Route, '项目架构': Network, '智能体接入': Bot, '桌面基础体验': Monitor,
}
const selected = ref('')
const locatedTask = ref('')
const diagram = ref<HTMLElement>()
const knowledge = useKnowledge(() => props.project)
const reader = ref<InstanceType<typeof KnowledgeSource>>()
const card = computed(() => map.value.groups.find(g => g.name === selected.value))
const sourceName = computed(() => card.value?.sourceName || selected.value)
const original = computed(() => knowledge.byName.get(sourceName.value))
const templateText = computed(() => map.value.specific && Object.hasOwn(scope, selected.value)
  ? scope[selected.value][1] : '')
function warning(name: string) {
  const row = knowledge.byName.get(name)
  if (row?.state === '不可用') return '原行已删除'
  if (row?.state === '变化待核实') return '原文变化'
  return ''
}
const expanded = ref(9)
const limit = ref(8)
const inspector = ref<HTMLElement>()
const lastButton = ref<HTMLElement>()
const current = computed(() => map.value.current || map.value.suggested)
const position = computed(() => {
  if (map.value.point?.stack.length) return '临时插单'
  if (!map.value.current) return '建议'
  return map.value.point ? '当前' : '路线断点'
})
const owner = (row: CapabilityItem) => {
  if (row.state === '等我确认') return '等我确认'
  if (row.entry?.delegate) return row.entry.delegate + ' 处理'
  return row.task?.agent ? row.task.agent + ' 汇报' : '处理人待定'
}
const code = (row: CapabilityItem) => row.entry?.step.code || (row.outside ? '计划外' : '')
function counts(group: Capability) {
  const amounts = new Map<string, number>()
  for (const row of group.items) amounts.set(row.state, (amounts.get(row.state) ?? 0) + 1)
  return [...amounts].map(([state, n]) => state + ' ' + n).join(' · ')
}
function label(group: Capability) {
  if (group.parts.length) return group.parts.join(' · ')
  if (!group.items.length) return '待核实范围'
  return counts(group)
}
function trace(group: Capability) {
  const stale = group.items.filter(row => row.proof === '待复验')
  if (stale.length) {
    const pending = stale.map(row => code(row) || row.title).join('、') + ' 待复验'
    return highlighted(group) ? pending : pending + ' · ' + group.items.length + ' 项工作与规划'
  }
  return highlighted(group) ? scope[group.name][0] : label(group)
}
const filters = computed(() => [
  { name: '仅规划', items: map.value.items.filter(i => i.state === '仅规划') },
  { name: '计划外', items: map.value.items.filter(i => i.outside) },
  { name: '待复验', items: map.value.items.filter(i => i.proof === '待复验') },
  { name: '关联待核实', items: map.value.items.filter(i => i.entry && !i.task && i.entry.step.taskId) },
])
const filter = ref('')
const detail = computed(() => filters.value.find(f => f.name === filter.value) || card.value)
const detailTitle = computed(() => card.value?.displayName || detail.value?.name)
function selectedButton() {
  return Array.from(diagram.value?.querySelectorAll<HTMLElement>('[data-capability]') ?? [])
    .find(el => el.dataset.capability === selected.value)
}
function close() {
  const button = selectedButton() || lastButton.value
  locatedTask.value = selected.value = filter.value = ''
  button?.focus({ preventScroll: true })
  button?.scrollIntoView({ block: 'nearest' })
}
async function inspect(event: Event, name: string, isFilter = false) {
  if ((isFilter ? filter : selected).value === name) return close()
  lastButton.value = event.currentTarget as HTMLElement
  locatedTask.value = ''
  selected.value = isFilter ? '' : name
  filter.value = isFilter ? name : ''
  limit.value = 8
  await nextTick()
  inspector.value?.focus({ preventScroll: true })
  if (props.atlas) selectedButton()?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  else inspector.value?.scrollIntoView({ block: 'start' })
}
function locate(name: string, taskId: string) {
  const group = map.value.groups.find(g => g.name === name)
  if (!group) return
  const index = taskId ? group.items.findIndex(row => row.task?.id === taskId) : -1
  if (taskId && index < 0) return
  selected.value = name
  locatedTask.value = taskId
  filter.value = ''
  limit.value = Math.max(8, index + 1)
  // Keep one spare slot for the active capability when the list is truncated.
  expanded.value = Math.max(expanded.value, map.value.extra.indexOf(group) + 2)
}
function reveal() {
  selectedButton()?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  const button = inspector.value?.querySelector<HTMLElement>('[data-located=true] [data-action=view-task]')
  const article = button?.closest('article')
  if (article && inspector.value && article.getBoundingClientRect().bottom > inspector.value.getBoundingClientRect().bottom)
    article.scrollIntoView({ block: 'start', inline: 'nearest' })
  const focus = button || inspector.value
  focus?.focus({ preventScroll: true })
}
function open(row: CapabilityItem) {
  if (row.task) emit('task', row.task)
  else if (map.value.plan && row.entry) emit('route', map.value.plan.id, row.entry.step.code)
}
function status(row: CapabilityItem) {
  return [row.state, row.proof].filter(Boolean).join(' · ')
}
const strip = computed(() => {
  const row = current.value
  if (!row) return []
  const next = map.value.next
  const returnTask = map.value.point?.stack[0]
  const back = returnTask && map.value.items.find(i => i.task?.id === returnTask.id)
  const result = [{ row, label: position.value, id: 'current' }]
  if (back) result.push({ row: back, label: '返回点', id: 'return' })
  else if (next) result.push({ row: next, label: '验收后', id: 'successor' })
  else if (map.value.suggested && map.value.suggested !== row)
    result.push({ row: map.value.suggested, label: '建议', id: 'suggestion' })
  return result
})
const highlighted = (group: Capability) => current.value && group.items.includes(current.value)
const visibleExtra = computed(() => {
  const groups = map.value.extra
  const visible = groups.slice(0, expanded.value)
  const anchor = groups.find(highlighted)
  if (anchor && !visible.includes(anchor)) visible[visible.length - 1] = anchor
  return visible
})
watch([() => props.project, () => map.value.plan?.id, () => map.value.manual], () => {
  locatedTask.value = selected.value = filter.value = ''
  expanded.value = 9
})
defineExpose({ selected, filter, expanded, limit, locatedTask, locate, reveal })
</script>
<template>
  <section class="capabilityMap" aria-label="产品能力全景" @keydown.esc="detail && ($event.stopPropagation(), close())">
    <div class="capHead">
      <h3><Network />产品能力全景</h3>
      <span v-if="map.manual">手工结构</span>
      <span v-else-if="map.specific">自动归类</span>
      <span v-else>按项目资料自动归类</span>
      <KnowledgeSource ref="reader" :project="project" :knowledge="knowledge" :groups="map.groups"
        :template-only="map.specific" :target="atlas && original ? sourceName : ''" @task="emit('task',$event)" />
      <button v-if="!atlas" data-action="full-product" @click="emit('full')">查看完整结构<ArrowUpRight /></button>
    </div>
    <div v-if="map.groups.length" ref="diagram" class="capDiagram" :class="{ layered: map.sections.length }">
      <div v-if="map.sections.length" class="capLanes">
        <div v-for="(layer, index) in map.sections" :key="layer.name" class="capLane">
          <h4>{{ layer.name }}</h4>
          <div class="capNodes">
            <svg v-if="index < 2" class="capBus" :class="{ reverse: index === 1 }" viewBox="0 0 80 300" preserveAspectRatio="none" aria-hidden="true">
              <path d="M0 75 H30 Q40 75 40 65 V60 Q40 50 50 50 H80 M0 225 H30 Q40 225 40 235 V240 Q40 250 50 250 H80 M40 65 V235 M40 150 H80"/>
              <circle cx="40" cy="150" r="3.5"/>
            </svg>
            <button v-for="g in layer.groups" :key="g.name" :data-capability="g.name"
              class="capNode" :class="{ here: highlighted(g) }" :aria-expanded="selected === g.name"
              @click="inspect($event, g.name)">
              <span class="capName"><component :is="glyphs[g.name]" /><strong :title="g.displayName">{{ g.displayName || g.name }}</strong>
                <span v-if="warning(g.name)" class="capWarning">{{ warning(g.name) }}</span><ChevronRight /></span>
              <span v-if="highlighted(g)" class="capSignal"><i />{{ position }} {{ code(current!) }}<template v-if="map.next"><ArrowRight />验收后 {{ code(map.next) }}</template></span>
              <span v-else class="capSub">{{ scope[g.name][0] }}</span>
              <span class="capTrace" :class="{ stale: g.items.some(row => row.proof==='待复验') }" :title="label(g)">{{ trace(g) }}</span>
            </button>
          </div>
        </div>
      </div>
      <div v-if="map.extra.length" class="capBranches">
        <button v-for="g in visibleExtra" :key="g.name" class="capNode" :class="{ here: highlighted(g) }"
          :data-capability="g.name" :aria-expanded="selected === g.name" @click="inspect($event, g.name)">
          <span class="capName"><Box /><strong :title="g.displayName || g.name">{{ g.displayName || g.name }}</strong>
            <span v-if="warning(g.sourceName || g.name)" class="capWarning">{{ warning(g.sourceName || g.name) }}</span><ChevronRight /></span>
          <span class="capSub">{{ label(g) }}</span>
          <span v-if="highlighted(g)" class="capSignal"><i />{{ position }} {{ code(current!) }}</span>
          <span v-else class="capTrace">{{ g.items.length }} 项关联</span>
        </button>
      </div>
      <button v-if="map.extra.length > expanded" @click="expanded += 12">展开更多能力</button>
    </div>
    <div v-else class="capBlank">
      <Layers3 />{{ info?.source || '项目结构待补充' }}
      <button v-if="!atlas" @click="emit('sources')">查看项目资料<ChevronRight /></button>
    </div>
    <div class="capCounts">
      <span v-if="map.review">{{ map.review.entries.length }} 步规划</span>
      <span v-if="map.review">{{ map.linked }} 步已关联</span>
      <button v-for="f in filters.filter(f => f.items.length)" :key="f.name" :data-filter="f.name"
        :aria-expanded="filter === f.name" @click="inspect($event, f.name, true)">{{ f.name }} {{ f.items.length }}<ChevronRight /></button>
      <button v-if="!atlas" class="capList" @click="emit('list')">{{ map.count }} 项工作<ListChecks /></button>
      <span v-else>{{ map.count }} 项工作</span>
    </div>
    <div v-if="strip.length" class="capRoute">
      <button v-for="{ row, label: heading, id } in strip" :key="id" :data-position="id" @click="open(row)">
        <span class="capKicker"><MapPin v-if="id==='current'"/><ArrowRight v-else/>{{ heading }} {{ code(row) }}
          <span>{{ owner(row) }}</span>
        </span>
        <strong>{{ row.title }}</strong>
        <span>{{ row.task?.question || row.entry?.action || row.task?.next || row.state }}</span>
      </button>
    </div>
    <Teleport defer :to="atlas ? '.atlasBody' : 'body'" :disabled="!atlas">
    <section v-if="detail" :key="detail.name" ref="inspector" class="capInspector" :class="{ capabilityMap:atlas, capDrawer:atlas }"
      tabindex="-1" :aria-label="detailTitle" @keydown.esc.stop="close">
      <div class="capHead">
        <div class="capHeading">
          <h3 :title="detailTitle"><Focus />{{ detailTitle }}</h3>
          <span v-if="card && sourceName!==detailTitle" :title="sourceName">原名 · {{ sourceName }}</span>
        </div>
        <span v-if="!atlas || !original">{{ detail.items.length }} 项</span>
        <button v-if="atlas && original" data-action="view-original" class="capBook"
          :title="'查看原文 · '+sourceName+(original.line ? ' · 第 '+original.line+' 行' : '')"
          :aria-label="'查看原文 · '+sourceName" :disabled="knowledge.busy" @click="reader?.open(sourceName)">
          <BookOpen />
        </button>
        <button v-if="atlas && card" data-action="rename-node" :disabled="busy" @click="emit('rename',card.name,card.displayName || card.name)">
          <Pencil />改名
        </button>
        <button v-else-if="card && (!map.manual || card.path)" data-action="locate-rename"
          @click="emit('full',card.path || JSON.stringify(['capability',card.name,'']))">
          <template v-if="card.path && JSON.parse(card.path).length===1">定位结构节点</template>
          <template v-else><Pencil />在架构图改名</template><ArrowUpRight />
        </button>
        <button aria-label="收起能力详情" @click="close"><X /></button>
      </div>
      <div v-if="card && (original || templateText)" class="capScope" :data-knowledge-state="original?.state || knowledge.source.state">
        <div class="capOrigin">
          <b>交付范围</b>
          <template v-if="original">
            <span>{{ knowledge.source.title }} · {{ knowledge.source.section }}</span>
            <span v-if="original.line">第 {{ original.line }} 行</span>
            <strong>{{ original.line ? original.state : '原行已删除 · 变化待核实' }}</strong>
          </template>
          <span v-else>首版模板 · {{ knowledge.busy ? '核对中…' : knowledge.source.rows.length ? '章节缺少对应行' : '原文' + knowledge.source.state }}</span>
          <button v-if="knowledge.source.rows.length && !(atlas && original)" data-action="view-original" :disabled="knowledge.busy" @click="reader?.open(sourceName)">
            查看原文<ArrowUpRight />
          </button>
          <button v-else-if="!knowledge.source.rows.length" data-action="recheck" :disabled="knowledge.busy" @click="knowledge.refresh()">重新核对</button>
        </div>
        <p v-if="original?.line">{{ original.text }}</p>
        <p v-else-if="!original">{{ templateText }}</p>
        <p v-if="warning(sourceName)" class="capImpact">受影响工作 {{ card.items.filter(i=>i.task).length }} 项</p>
      </div>
      <p v-if="card?.parts.length">{{ card.parts.join(' · ') }}</p>
      <p v-if="!detail.items.length">暂无任务或验证依据，范围待核实。</p>
      <article v-for="row in detail.items.slice(0,limit)" :key="row.entry?.step.code || row.task?.id"
        :data-id="row.task?.id" :data-located="!!locatedTask && locatedTask===row.task?.id">
        <div class="capItem">
          <strong v-if="atlas && !row.task">{{ code(row) }} {{ row.title }}</strong>
          <button v-else :data-action="row.task ? 'view-task' : 'open-step'" :data-id="row.task?.id" :aria-current="!!locatedTask && locatedTask===row.task?.id"
            :data-step="row.entry?.step.code" @click="open(row)">{{ code(row) }} {{ row.title }}<ArrowUpRight /></button>
          <span>{{ status(row) }}</span>
        </div>
        <p v-if="atlas && row.entry"><b>规划位置</b>{{ row.entry.phase.title }} · {{ row.entry.step.priority }}</p>
        <p v-if="row.task"><b>{{ row.task.agent || '进展' }}</b>{{ row.task.note || '暂无进展记录' }}</p>
        <p v-if="row.task?.next || row.task?.question"><b>{{ row.state==='观察中' || row.state==='暂缓'?'恢复条件':'下一步' }}</b>{{ row.task.question || row.task.next }}</p>
        <p v-if="row.entry?.missing.length"><b>等待步骤</b>{{ row.entry.missing.join('、') }}</p>
        <p v-if="row.entry?.pendingTasks.length"><b>依赖任务</b>{{ row.entry.pendingTasks.map(id=>tasks.find(t=>t.id===id)?.title || '待核实').join('、') }}</p>
        <p v-if="row.entry?.reason"><b>规划理由</b>{{ row.entry.reason }}</p>
        <div class="capRefs">
          <span v-if="row.entry?.source || row.task?.reference"><Paperclip />{{ row.entry?.source || row.task?.reference }}</span>
          <button v-if="!atlas && row.entry && row.task" data-action="open-step" @click="emit('route',map.plan!.id,row.entry.step.code)">查看规划<ChevronRight /></button>
          <button v-if="row.task?.document" @click="emit('document',row.task)">{{ row.task.document.section }} · {{ row.task.document.state }}<ChevronRight /></button>
          <button v-else-if="!atlas && (row.task?.reference || info?.source)" @click="emit('sources')">关联资料<ChevronRight /></button>
        </div>
        <details v-if="row.task?.evidence?.length"><summary>查看验证依据</summary><EvidenceList :history="row.task.evidence" /></details>
      </article>
      <button v-if="limit < detail.items.length" @click="limit += 12">加载更多</button>
    </section>
    </Teleport>
    <p v-if="!detail && info?.source" class="capSource"><Paperclip />{{ info.source }}</p>
  </section>
</template>
<style scoped src="./capability.css"></style>
