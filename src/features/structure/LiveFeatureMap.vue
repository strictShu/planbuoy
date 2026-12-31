<script setup lang="ts">
import { computed, nextTick, ref, watch, onScopeDispose } from 'vue'
import { ArrowRight, ChevronRight, Crosshair, Info, Layers, ListChecks, Network, PanelRight, Search, X, BookOpen, Folder } from 'lucide-vue-next'
import type { Task } from '../../shared/models'
import { useLiveMap } from './liveMap'
import { featurePaths, featureTree, taskProgress, type FeatureNode } from './featureTree'
import FeatureCanvas from './FeatureCanvas.vue'
import FeatureStatus from './FeatureStatus.vue'
import ArchitectureReports from './ArchitectureReports.vue'

const props = defineProps<{ project:string; label:string; tasks:Task[]; scale:number; initial:string; initialTask?:string }>()
const emit = defineEmits<{ view:[task:Task]; modules:[] }>()
const { map, loading, unavailable } = useLiveMap(()=>props.project,()=>props.tasks)
const tree = computed(()=>featureTree(map.value,props.label))
const current = computed(()=>map.value.current.length ? tree.value.nodes.get(JSON.stringify(map.value.current)) : undefined)
const picked = ref(props.initial)
const located = ref(props.initialTask || '')
const selected = computed(()=>tree.value.nodes.get(picked.value) || current.value || tree.value.root)
const crumbs = computed(()=>selected.value.path.map((_,i)=>tree.value.nodes.get(JSON.stringify(selected.value.path.slice(0,i+1)))!))
const canvas = ref<InstanceType<typeof FeatureCanvas>>()
const inspector = ref<HTMLElement>()
const list = ref(false)
const showPane = ref(true)
const explaining = ref(false)
const reports = ref<HTMLDetailsElement>()
function dismissReports(event:Event) {
  if (reports.value?.open && !reports.value.contains(event.target as Node)) reports.value.open = false
}
function closeReports(){
  if (!reports.value) return
  reports.value.open = false
  reports.value.querySelector('summary')?.focus()
}
document.addEventListener('pointerdown',dismissReports,true)
document.addEventListener('focusin',dismissReports)
onScopeDispose(()=>{
  document.removeEventListener('pointerdown',dismissReports,true)
  document.removeEventListener('focusin',dismissReports)
})
const query = ref('')
const limit = ref(20)
const tasks = computed(()=>props.tasks.filter(t=>t.project===props.project && !t.demo))
const tasksById = computed(()=>new Map(tasks.value.map(task=>[task.id,task])))
const assignments = computed(()=>new Map(map.value.round.filter(row=>row.taskId).map(row=>[row.taskId,row])))
const linked = computed(()=>selected.value.taskIds.flatMap(id=>tasksById.value.get(id) || []))
const routeTask = computed(()=>tasksById.value.get(selected.value.operation?.routeTaskId || ''))
const groupOnly = computed(()=>{
  if(!selected.value.operation)return []
  const parent = crumbs.value[1]
  const direct = new Set(parent.children.flatMap(child=>child.taskIds))
  if(routeTask.value) direct.add(routeTask.value.id)
  return parent.taskIds.filter(id=>!direct.has(id)).flatMap(id=>tasksById.value.get(id) || [])
})
const legend = ['验证通过','已完成','已实现待验','待复验','待核实','仅规划','受阻']
const stats = computed(()=>{
  const counts = new Map<string,number>()
  for (const item of selected.value.items) counts.set(item.state,(counts.get(item.state) || 0)+1)
  return [...counts].map(([state,count])=>({state,count}))
})
const term = computed(()=>query.value.trim().toLowerCase())
const matches = computed(()=>term.value ? [...tree.value.nodes.values()].filter(node=>node.path.length &&
  node.path.join(' ').toLowerCase().includes(term.value)) : [])
const results = computed(()=>tasks.value.filter(task=>!term.value || [task.title,task.id,assignments.value.get(task.id)?.title]
  .some(field=>field?.toLowerCase().includes(term.value))))
const showingTasks = computed(()=>list.value || !!term.value)
const cards = computed(()=>showingTasks.value?results.value:linked.value)
const paths = computed(()=>new Map(results.value.slice(0,limit.value).map(task=>[task.id,featurePaths(map.value,task.id)])))
function progress(task:Task) {
  return taskProgress(task,assignments.value.get(task.id))
}
function scope(id:string) {
  const role=assignments.value.get(id)?.role
  return role==='step'?'单步':role==='delivery'?'整项交付':''
}
function reveal() { canvas.value?.reveal() }
function select(node:FeatureNode,id='') {
  picked.value=node.key
  located.value=id
  list.value=false
  query.value=''
  showPane.value=true
  limit.value=Math.max(20,node.taskIds.indexOf(id)+1)
  nextTick(()=>{
    reveal()
    const target=inspector.value?.querySelector<HTMLElement>('[data-located=true]')
    if(target)target.scrollIntoView({block:'nearest'})
    else inspector.value?.scrollTo(0,0)
  })
}
function locate(path:string[],id:string) {
  const node=tree.value.nodes.get(JSON.stringify(path))
  if(node)select(node,id)
}
function taskList(show:boolean) {
  list.value=show
  showPane.value=true
  query.value=''
  limit.value=20
  inspector.value?.scrollTo(0,0)
}
function search() {
  showPane.value=true
  limit.value=20
  inspector.value?.scrollTo(0,0)
}
function snapshot(){
  return { picked:picked.value,located:located.value, list:list.value, query:query.value, limit:limit.value,
    pane:showPane.value, detail:inspector.value?.scrollTop || 0, scroll:canvas.value?.snapshot() }
}
let pending: ReturnType<typeof snapshot> | undefined
function restore(saved:ReturnType<typeof snapshot>) {
  picked.value=saved.picked
  located.value=saved.located
  list.value=saved.list
  showPane.value=saved.pane
  query.value=saved.query
  limit.value=saved.limit
  pending=saved
  nextTick(restorePosition)
}
function restorePosition() {
  if (!canvas.value) return
  if (pending) {
    if(pending.scroll)canvas.value.restore(pending.scroll)
    inspector.value?.scrollTo(0,pending.detail)
    pending=undefined
  } else {
    reveal()
    if(located.value)inspector.value?.querySelector<HTMLElement>('[data-located=true]')?.scrollIntoView({block:'nearest'})
  }
}
watch(canvas,()=>nextTick(restorePosition),{flush:'post'})
watch(()=>map.value.groups.length>0,ready=>{
  if(!ready)return
  if(!pending && located.value)limit.value=Math.max(limit.value,selected.value.taskIds.indexOf(located.value)+1)
})
defineExpose({snapshot,restore,reveal})
</script>

<template>
  <section class="fm" aria-label="功能架构图">
    <div class="fm-tools">
      <h2>功能架构图</h2>
      <small v-if="map.groups.length">{{tree.root.children.length}} 个能力 · {{map.groups.length}} 个分组 · {{tree.root.items.length}} 项操作</small>
      <label v-if="map.groups.length" class="fm-search">
        <Search/><input type="search" placeholder="查找功能或任务" aria-label="查找功能或任务"
          v-model="query" @input="search" @keydown.esc.stop="taskList(false)" />
      </label>
      <button v-if="map.groups.length" class="fm-tasks" :aria-pressed="showingTasks" @click="taskList(!showingTasks)">
        <ListChecks/>任务进度 <span>{{tasks.length}}</span>
      </button>
      <button class="fm-modules" @click="emit('modules')"><Layers/>模块视图</button>
      <details class="fm-reports" ref="reports" @keydown.esc.stop="closeReports">
        <summary><BookOpen/>架构报告</summary>
        <ArchitectureReports :project="project" />
      </details>
    </div>
    <div v-if="!map.groups.length" class="empty" role="status">
      {{loading?'正在读取功能架构…':unavailable?'暂时无法读取功能图，可先查看项目模块。':'暂无关联的功能分组。'}}
      <button class="outline" @click="emit('modules')">查看模块视图</button>
    </div>
    <div v-else class="fm-frame">
      <div class="fm-stage">
        <div class="fm-trail">
          <button :title="label" :aria-label="label" class="fm-project" @click="select(tree.root)"><Folder/><span>{{label}}</span></button>
          <template v-for="node in crumbs" :key="node.key">
            <ChevronRight/><button :title="node.label" @click="select(node)">{{node.label}}</button>
          </template>
          <button class="fm-current" :disabled="!current?.path.length" @click="current && select(current)">
            <Crosshair/>{{current?.path.length?'回到当前':'暂无定位'}}
          </button>
          <button class="fm-toggle" :aria-expanded="showPane" title="切换详情" @click="showPane=!showPane"><PanelRight/></button>
        </div>
        <FeatureCanvas ref="canvas" :root="tree.root" :selected="selected" :current="current?.key || ''"
          :scale="scale" @select="select" />
        <div class="fm-legend">
          <FeatureStatus v-for="state in legend" :state="state" :key="state" />
          <button @click="explaining=!explaining" :aria-expanded="explaining"><Info/>统计口径</button>
        </div>
        <p v-if="explaining" class="fm-explain">按操作统计验证通过与已完成，含历史及模拟环境记录，每项只计一次。路线归属、分组关联和单步通过均不代表整项验收。</p>
      </div>
      <section v-show="showPane" class="fm-detail" ref="inspector" aria-label="功能详情">
        <div class="fm-context">
          <Network/>{{showingTasks?(term?'查找结果':'项目任务'):['项目概览','能力分支','功能组','具体操作'][selected.path.length]}}
          <strong v-if="!showingTasks && selected.key===current?.key && current.path.length">当前关注</strong>
          <button v-if="showingTasks" title="返回功能详情" @click="taskList(false)"><X/></button>
        </div>
        <template v-if="!showingTasks">
          <h2>{{selected.label}}</h2>
          <template v-if="selected.operation">
            <FeatureStatus :state="selected.operation.state"/>
            <h3>进度依据</h3>
            <p v-if="selected.operation.source">{{selected.operation.source}}</p>
            <p>{{selected.operation.finding || '暂无操作级验证依据'}}</p>
            <p v-if="selected.operation.state==='验证通过'">通过范围限所列环境，单项验收另计。</p>
            <template v-if="selected.operation.follow"><h3>下一步</h3><p>{{selected.operation.follow}}</p></template>
            <template v-if="routeTask && !selected.taskIds.includes(routeTask.id)">
              <h3>所属路线任务</h3>
              <article :data-located="located===routeTask.id">
                <button data-action="view-task" class="fm-task fm-route" :data-id="routeTask.id" @click="emit('view',routeTask)">
                  <span>{{routeTask.status}}<ArrowRight/></span><b>{{routeTask.title}}</b>
                </button>
              </article>
            </template>
          </template>
          <template v-else-if="selected.items.length">
            <div class="fm-metric"><strong>{{selected.passed}} / {{selected.items.length}}</strong>通过或验收</div>
            <div class="fm-stack"><i v-for="part in stats" :key="part.state" :data-state="part.state" :style="{flex:part.count}"/></div>
            <div class="fm-stats"><span v-for="part in stats" :key="part.state" :data-state="part.state">{{part.state}} {{part.count}}</span></div>
          </template>
          <p v-else>操作待细化</p>
        </template>
        <template v-if="term && matches.length">
          <h3>功能 · {{matches.length}}</h3>
          <button class="fm-result" v-for="node in matches.slice(0,limit)" :key="node.key" @click="select(node)">
            {{node.path.join(' › ')}}<ChevronRight/>
          </button>
        </template>
        <h3>{{showingTasks?'任务':selected.operation?'操作关联任务':'关联任务'}} · {{cards.length}}</h3>
        <p v-if="!cards.length">{{showingTasks?'未找到匹配任务':selected.operation?'暂无直接关联此操作的任务':'暂无明确关联的任务'}}</p>
        <article v-for="task in cards.slice(0,limit)" :key="task.id" :data-located="located===task.id">
          <button data-action="view-task" :data-id="task.id" class="fm-task" @click="emit('view',task)">
            <span><em v-if="!showingTasks && task.id===routeTask?.id">所属路线任务</em><em v-if="scope(task.id)">{{scope(task.id)}}</em>{{progress(task)}}<ArrowRight/></span>
            <b>{{task.title}}</b>
            <span class="fm-note" v-if="task.note && !showingTasks">{{task.note}}</span>
          </button>
          <template v-if="showingTasks">
            <button class="fm-result" v-for="path in paths.get(task.id)" :key="JSON.stringify(path)" @click="locate(path,task.id)">
              <Crosshair/>{{path.join(' › ')}}
            </button>
            <small v-if="!paths.get(task.id)?.length">暂无明确关联</small>
          </template>
        </article>
        <button v-if="cards.length>limit || matches.length>limit" @click="limit+=30">显示更多</button>
        <template v-if="!showingTasks && groupOnly.length">
          <h3>仅关联到所属组</h3>
          <button v-for="task in groupOnly.slice(0,limit)" class="fm-result" :key="task.id" @click="emit('view',task)">
            {{task.title}}<ArrowRight/>
          </button>
          <button v-if="groupOnly.length>limit" @click="limit+=30">显示更多</button>
        </template>
      </section>
    </div>
  </section>
</template>

<style src="./featureMap.css"></style>
