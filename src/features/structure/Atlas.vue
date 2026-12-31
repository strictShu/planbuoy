<script setup lang="ts">
import { computed, ref, nextTick, watch, onMounted } from 'vue'
import { BookOpen, Maximize2, Minimize2, Minus, Plus, RotateCcw, Network } from 'lucide-vue-next'
import { state as s, type Task } from '../../stores/workspace'

import Structure from './Structure.vue'
import NodeDetail from './NodeDetail.vue'
import { structure, type Model, type Point } from './structure'
import Graph from './Graph.vue'
import CapabilityMap from './CapabilityMap.vue'
import LiveFeatureMap from './LiveFeatureMap.vue'
import { projectLabel } from '../home/home'
import { useKnowledge } from '../knowledge/knowledge'
import KnowledgeSource from '../knowledge/KnowledgeSource.vue'
import { panorama } from './panorama'

const props = defineProps<{ project: string; items: Task[]; busy:boolean; model:Model; lens: string; initial: string; initialTask?: string }>()
const emit = defineEmits<{
  lens: [name: string, id?: string]
  edit: [task?: Task]
  view: [task: Task]
  link: [from: string, to: string]
  diagram: []
  bind: [project:string,lens:string,path:string,id:string,bind:boolean]
  document: [task:Task]
  move: [offsets:Record<string,Point>]
  rename: [path: string, name: string, automatic: boolean]
}>()
const lenses = [
  ['product','产品全景'], ['function','功能架构'], ['technical','技术架构'],
  ['process','业务流程'], ['dependencies','任务依赖'],
]
const label = computed(() => projectLabel(props.project, s.plans, s.projects))
const capabilities = ref<InstanceType<typeof CapabilityMap>>()
const featureMap = ref<InstanceType<typeof LiveFeatureMap>>()
const reader = ref<InstanceType<typeof KnowledgeSource>>()
const knowledge = useKnowledge(() => props.lens === 'product' && props.model.text ? props.project : '')
const domains = computed(() => panorama(props.project, props.items).groups)
const domainName = computed(() => {
  if (!node.value || props.lens !== 'product') return ''
  const domain = JSON.parse(node.value).slice(0,2)
  if (domain.length < 2) return ''
  return props.model.sourceNames?.[JSON.stringify(domain)] || domain[1]
})
const scale = ref(1)
const full = ref(false)
const viewport = ref<HTMLElement>()
const shown = ref(12)
const modules = computed(() => s.modules[props.project] || [])

const features = computed(() => modules.value.map(name => ({ name, tasks: props.items.filter(t => t.modules.includes(name)) })))
function zoom(delta: number) {
  scale.value = Math.min(2,Math.max(.5,Math.round((scale.value+delta)*10)/10))
  nextTick(() => featureMap.value ? featureMap.value.reveal() : revealNode())
}
function reset() {
  scale.value = 1
  nextTick(() => featureMap.value?.reveal())
  viewport.value?.scrollTo(0,0)
  viewport.value?.querySelector('.graph')?.scrollTo(0,0)
}
const picked = ref(props.initial)
const locatedTask = ref(props.initialTask || '')
function selectNode(path: string) {
  if (picked.value !== path) locatedTask.value = ''
  picked.value = path
}
const node = computed(() => {
  if (!picked.value || !['product','process'].includes(props.lens)) return ''
  return structure(props.model.text, props.lens==='process', props.project).points
    .find(n=>n.path===picked.value)?.path || ''
})
const detailY = () => viewport.value?.parentElement?.querySelector('.nodeDetail,.capDrawer')
function revealNode() {
  const canvas = viewport.value
  const target = canvas?.querySelector('g[data-node][aria-pressed=true],.capNode[aria-expanded=true]')
  if (!canvas || !target) return
  const box = canvas.getBoundingClientRect()
  const rect = target.getBoundingClientRect()
  const x = rect.left < box.left + 8 || rect.right > box.right - 8
  const y = rect.top < box.top + 8 || rect.bottom > box.bottom - 8
  if (x) canvas.scrollLeft += rect.left + rect.width/2 - box.left - box.width/2
  if (y) canvas.scrollTop += rect.top + rect.height/2 - box.top - box.height/2
}
let restored = false
// Loading the chapter inserts a toolbar above the SVG after the initial layout.
watch(() => knowledge.busy, busy => {
  if (!busy && !restored && node.value === props.initial) revealNode()
}, {flush:'post', once:true})
onMounted(async () => {
  const map = capabilities.value
  if (map && props.initial) {
    let target: unknown
    try { target = JSON.parse(props.initial) } catch { return }
    if (Array.isArray(target) && target[0] === 'capability' && typeof target[1] === 'string')
      map.locate(target[1], target[2] || '')
  }
  await nextTick()
  if (restored) return
  if (map?.selected) map.reveal()
  if (node.value) {
    revealNode()
    const button = detailY()?.querySelector<HTMLElement>('[data-located=true] [data-action=view-task]')
    button?.closest('article')?.scrollIntoView({ block:'start', inline:'nearest' })
    button?.focus({ preventScroll:true })
  }
})
watch(node, value => {
  if (value) nextTick(revealNode)
  else if (['product','process'].includes(props.lens)) picked.value=''
})
function snapshot() {
  const map = capabilities.value
  const overview = map && {selected: map.selected, filter: map.filter, limit: map.limit, expanded: map.expanded, locatedTask: map.locatedTask}
  return { overview, feature: featureMap.value?.snapshot(), nodeY: detailY()?.scrollTop || 0, picked: picked.value, locatedTask:locatedTask.value, scale: scale.value, shown: shown.value, full: full.value,
    graphX: viewport.value?.querySelector('.graph')?.scrollLeft || 0,
    detailY: viewport.value?.querySelector('.inspector')?.scrollTop || 0,
    x: viewport.value?.scrollLeft || 0, y: viewport.value?.scrollTop || 0 }
}
function restore(saved: ReturnType<typeof snapshot>) {
  restored = true
  if (saved.feature) featureMap.value?.restore(saved.feature)
  locatedTask.value = saved.locatedTask
  if (saved.overview && capabilities.value) Object.assign(capabilities.value, saved.overview)
  scale.value = saved.scale
  shown.value = saved.shown
  full.value = saved.full
  nextTick(() => {
    viewport.value?.scrollTo(saved.x, saved.y)
    detailY()?.scrollTo(0,saved.nodeY)
    viewport.value?.querySelector('.graph')?.scrollTo(saved.graphX,0)
    viewport.value?.querySelector('.inspector')?.scrollTo(0,saved.detailY)
  })
}
defineExpose({ snapshot, restore })
let start: { x: number; y: number; horizontal: Element } | undefined
function pan(e: PointerEvent) {
  if (e.button!==0 || (e.target as Element).closest('button,select,input,summary,[role=button],.inspector,.capInspector')) return
  const v = viewport.value!
  const horizontal = props.lens==='dependencies' ? v.querySelector('.graph') || v : v
  start = { x:e.clientX+horizontal.scrollLeft, y:e.clientY+v.scrollTop, horizontal }
  v.setPointerCapture(e.pointerId)
}
function endPan() { start = undefined }
function drag(e: PointerEvent) {
  if (start && viewport.value?.hasPointerCapture(e.pointerId)) {
    start.horizontal.scrollLeft = start.x-e.clientX
    viewport.value.scrollTop = start.y-e.clientY
  }
}
</script>
<template>
  <div class="atlas" :class="{ expanded:full }" :data-project="project" :data-view="lens" @keydown.esc="full=false">
    <div class="lensBar">
      <button v-for="[id,label] of lenses" :key="id" :data-lens="id" :aria-pressed="id===lens || (id==='function' && lens==='modules')" @click="emit('lens',id)">{{ label }}</button>
      <div class="zoom">
        <button title="缩小" @click="zoom(-.1)"><Minus /></button>{{ Math.round(scale*100) }}%
        <button title="放大" @click="zoom(.1)"><Plus /></button>
        <button title="复位画布" @click="reset"><RotateCcw /></button>
        <button :title="full?'退出放大':'展开画布'" @click="full=!full"><Minimize2 v-if="full"/><Maximize2 v-else /></button>
      </div>
    </div>
    <LiveFeatureMap v-if="lens==='function'" ref="featureMap" :key="project" :project="project" :label="label"
      :tasks="items" :scale="scale" :initial="initial" :initial-task="initialTask"
      @view="emit('view',$event)" @modules="emit('lens','modules')" />
    <div v-else class="atlasBody">
    <div class="panArea" ref="viewport" @pointerdown="pan" @pointermove="drag" @lostpointercapture="endPan">
      <div class="canvasInner" :class="{ generated: lens==='product' && !model.text }" :style="{zoom:lens==='dependencies'?1:scale, '--magnification':scale}">
        <template v-if="lens==='product' || lens==='process'">
          <div class="hubTitle">
            <h3>{{ label }}{{ lens==='product' ? (model.text ? ' · 产品全景' : '') : ' · 业务流程' }}</h3>
            <button v-if="Object.keys(model.offsets).length" :disabled="busy" @click="emit('move',{})">恢复自动布局</button>
            <button class="outline" data-action="diagram" @click="emit('diagram')">{{ model.text?'编辑结构':'录入结构' }}</button>
          </div>
          <KnowledgeSource v-if="model.text && lens==='product'" ref="reader" :project="project" :groups="domains" :knowledge="knowledge"
            :target="knowledge.byName.has(domainName) ? domainName : ''" @task="emit('view',$event)" />
          <p v-if="model.text">按手工登记的{{ lens==='product'?'领域层级':'业务路径' }}绘制。点击节点查看任务，拖动调整位置。</p>
          <Structure v-if="model.text" :key="lens" :selected="node" @pick="selectNode" :model="model" :project="project" :project-label="label" :process="lens==='process'" :scale="scale" :busy="busy" @move="emit('move',$event)"
            :changes="knowledge.changes.map(row=>row.name)" />
          <CapabilityMap v-else-if="lens==='product'" ref="capabilities" :project="project" :tasks="items" atlas :busy="busy"
            @rename="(key,name)=>emit('rename',key,name,true)"
            @task="emit('view',$event)" @document="emit('document',$event)" @route="emit('lens','road')" />
          <div v-else class="empty">尚未登记业务流程。可录入本项目结构或在编辑框中试填示例。</div>
        </template>
        <template v-else-if="lens==='modules'">
          <div class="hubTitle"><h2><Network />{{ label }} · 模块视图</h2>
            <button class="outline" @click="emit('lens','function')">返回功能图</button>
          </div>
          <p>按任务实际关联的功能模块分组，点击模块查看技术关系。</p>
          <div class="atlasGrid">
            <article v-for="node in features.slice(0,shown)" :key="node.name">
              <button class="nodeTitle" @click="emit('lens','technical',node.name)">{{ node.name }} <small>{{ node.tasks.length }}</small></button>
              <button v-for="t in node.tasks.slice(0,shown)" data-action="view-task" :data-id="t.id" :key="t.id" @click="emit('view',t)">{{ t.id }} · {{ t.title }}<small>{{ t.status }}</small></button>
              <button v-if="node.tasks.length>shown" @click="shown+=24">更多任务</button>
              <p v-if="!node.tasks.length">暂无关联任务</p>
            </article>
          </div>
          <button v-if="features.length>shown" @click="shown+=12">显示更多分组</button>
          <div class="empty" v-if="!features.length">暂无功能模块，在任务详情中可添加模块。
            <button @click="emit('edit',items[0])">{{ items.length?'编辑任务':'新建任务' }}</button>
          </div>
        </template>
        <p v-else-if="lens==='technical'">依据项目模块和手工维护的调用连线展示，未扫描源码。</p>
        <Graph v-if="lens==='technical' || lens==='dependencies'" :key="lens+initial" :kind="lens==='technical'?2:3" :project="project" :items="items" :initial="initial"
          @view="emit('view',$event)" @select="picked=$event" :modules="modules" :links="s.links[project] || []" @link="(a,b)=>emit('link',a,b)"
          @edit="emit('edit',$event)" @switch="(kind,id)=>emit('lens',kind===2?'technical':'dependencies',id)" />
      </div>
    </div>
    <NodeDetail v-if="node" :key="node" :path="node" :process="lens==='process'" :project="project"
      :items="items" :ids="model.nodeTasks?.[node] || []" :busy="busy" @close="selectNode('')"
      :located-task="locatedTask" :project-label="label" :original="model.sourceNames?.[node]" @rename="emit('rename',node,$event,false)"
      @view="emit('view',$event)" @document="emit('document',$event)"
      @bind="(id,bind)=>emit('bind',project,lens,node,id,bind)">
      <button v-if="knowledge.byName.has(domainName)" data-action="view-original" :title="'查看原文 · '+domainName"
        :aria-label="'查看原文 · '+domainName" :disabled="knowledge.busy" @click="reader?.open(domainName)"><BookOpen /></button>
    </NodeDetail>
    </div>
  </div>
</template>

<style scoped>
.canvasInner.generated { min-width: min(520px, 100%); background: var(--bg); padding-block: 6px 24px }
.generated > .hubTitle { border: 0 }
</style>
