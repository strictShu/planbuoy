<script setup lang="ts">
import { computed, ref, nextTick } from 'vue'
import { Box, Network, GitFork, ArrowRight, Plus } from 'lucide-vue-next'
import { statuses, type Task } from '../../stores/workspace'
const props = defineProps<{
  kind: number
  project: string
  items: Task[]
  initial: string
  modules: string[]
  links: string[][]
}>()
const emit = defineEmits<{
  link: [from: string, to: string]
  edit: [item?: Task]
  view: [item:Task]
  select: [id: string]
  switch: [kind: number, id: string]
}>()
const arch = props.kind === 2
const target = ref('')
function selectNode(id: string) {
  chosen.value = id
  emit('select', id)
  target.value = ''
}
const emitLink = () => {
  if (target.value) {
    emit('link', selected.value.id, target.value)
    target.value = ''
  }
}
function reaches(id: string, goal: string, seen = new Set<string>()): boolean {
  if (seen.has(id)) return false
  seen.add(id)
  return id === goal || props.links.filter(p=>p[0]===id).some(p=>reaches(p[1],goal,seen))
}
// Page large dependency maps without losing the selected task or cross-page edges.
const pageSize = 36
// Keep cross-page navigation independent of the SVG layout. Index once
// per project and only materialise the visible page's paths and nodes.
const dependencies = computed(() => {
  const positions = new Map<string, number>()
  const children = new Map<string, string[]>()
  props.items.forEach((task, position) => {
    positions.set(task.id, position)
    for (const id of task.deps) {
      const list = children.get(id)
      if (list) list.push(task.id)
      else children.set(id, [task.id])
    }
  })
  return { positions, children }
})
const chosen = ref(props.initial)
const page = computed(() => arch ? 0 : Math.floor((dependencies.value.positions.get(chosen.value) ?? 0) / pageSize))
const query = ref('')
const matches = computed(() => {
  const q = query.value.trim().toLowerCase()
  return q ? props.items.filter(t=>(t.id+' '+t.title).toLowerCase().includes(q)) : []
})
const graph = ref<HTMLElement>()
function locate(id:string) {
  // A focused offscreen input can pull WebKit back to the search field
  // when the SVG page changes again. Move focus only for graph navigation.
  const search = graph.value?.closest('.canvasInner')?.querySelector<HTMLInputElement>('.graphPages input')
  const fromSearch = !!search && document.activeElement === search
  if (fromSearch) search.blur()
  selectNode(id)
  query.value=''
  // Reposition only for explicit jumps. History owns its saved viewport.
  nextTick(() => {
    const node = graph.value?.querySelector('.picked rect')
    const pane = graph.value?.closest('.panArea')
    if (!node || !pane) return
    if (fromSearch && document.hasFocus() && document.activeElement === document.body)
      node.closest<SVGElement>('g')?.focus({preventScroll:true})
    const inspector = graph.value?.parentElement?.querySelector('.inspector')
    inspector?.scrollTo(0,0)
    const a = node.getBoundingClientRect(), b = pane.getBoundingClientRect()
    const box = graph.value!.getBoundingClientRect()
    graph.value!.scrollBy((a.left + a.right - box.left - box.right) / 2, 0)
    pane.scrollBy(-pane.scrollLeft, (a.top + a.bottom - b.top - b.bottom) / 2)
  })
}
const sorted = computed(() => {
  const start = page.value * pageSize
  const items = arch ? [] : props.items.slice(start, start + pageSize)
  const keys = arch ? props.modules : items.map(t => t.id)
  const nodes = new Set(keys)
  const links = arch
    ? props.links.filter(([from,to]) => nodes.has(from) && nodes.has(to))
    : items.flatMap(t => t.deps.filter(id => nodes.has(id)).map(id => [id, t.id]))
  const parents = new Map<string,string[]>()
  for(const [from,to] of links) {
    if(!parents.has(to)) parents.set(to,[])
    parents.get(to)!.push(from)
  }
  const levels = new Map<string,number>()
  function depth(id:string): number {
    if(levels.has(id)) return levels.get(id)!
    levels.set(id,0)
    const level=Math.max(0,...(parents.get(id)||[]).map(e=>depth(e)+1))
    levels.set(id,level)
    return level
  }
  const columns = Array.from({ length: Math.max(0,...keys.map(depth))+1 },()=>[] as string[])
  for(const k of keys) columns[depth(k)].push(k)
  let rows = 0
  const starts = columns.map(column => {
    const first = rows
    rows += Math.ceil(column.length / 3)
    return first
  })
  const grid = columns.flatMap((col, i) =>
    col.map((id, j) => {
      const row = col.slice(Math.floor(j / 3) * 3, Math.floor(j / 3) * 3 + 3)
      const related = arch ? props.items.filter(t=>t.modules.includes(id)) : [props.items[dependencies.value.positions.get(id)!]]
      const item = related[0]
      const state = arch ? (related.find((t) => t.status !== '已完成') || item)?.status : item.status
      return {
        id,
        label: arch ? id : item.title,
        related,
        state,
        level: i,
        x: 360 + ((j % 3) - (row.length - 1) / 2) * 232,
        y: starts[i] * 119 + 62 + Math.floor(j / 3) * 119,
      }
    }),
  )
  const paths = links.map(([from, to]) => {
    const f = grid.find((n) => n.id === from)!,
      t = grid.find((n) => n.id === to)!
    const mid = (f.y + t.y) / 2
    const d =
      t.level - f.level > 1
        ? 'M' +
          f.x +
          ' ' +
          (f.y + 35) +
          ' V' +
          (f.y + 48) +
          ' H15 V' +
          (t.y - 50) +
          ' H' +
          t.x +
          ' V' +
          (t.y - 39)
        : 'M' +
          f.x +
          ' ' +
          (f.y + 35) +
          ' C' +
          f.x +
          ' ' +
          mid +
          ' ' +
          t.x +
          ' ' +
          mid +
          ' ' +
          t.x +
          ' ' +
          (t.y - 39)
    return { from, to, d }
  })
  return { grid, paths, height: Math.max(...grid.map((n) => n.y), 65) + 65 }
})
const selected = computed(
  () =>
    sorted.value.grid.find((n) => n.id === chosen.value) ||
    sorted.value.grid[0],
)
const adjacent = computed(() => {
  const task = selected.value?.related[0]
  if (!task) return []
  const { positions, children } = dependencies.value
  const neighbors = new Map<number, string>()
  function add(id: string, role: string) {
    const position = positions.get(id)
    if (position !== undefined) neighbors.set(position, role)
  }
  for (const id of task.deps) add(id, '前置')
  for (const id of children.get(task.id) || []) add(id, '后续')
  return [...neighbors].sort(([a],[b]) => a - b)
    .map(([position, role]) => ({ task: props.items[position], role }))
})
</script>
<template>
  <div class="graphhead">
    <span>{{ arch ? '模块调用关系 · 选中模块查看任务' : '从上到下，先完成前置任务' }}</span
    ><button class="plain" @click="$emit('switch', arch ? 3 : 2, '')">
      <GitFork v-if="arch" /><Network v-else />{{ arch ? '任务依赖' : '技术架构' }}
    </button>
  </div>
  <template v-if="!arch && items.length>pageSize">
    <div class="graphPages">
      <input v-model="query" placeholder="定位任务名称或编号" @keydown.enter.prevent="!$event.isComposing && matches.length && locate(matches[0].id)" />
      <button :disabled="!page" @click="locate(items[(page-1)*pageSize].id)">上一页</button>
      {{ page+1 }} / {{ Math.ceil(items.length/pageSize) }} · {{ items.length }} 项
      <button :disabled="(page+1)*pageSize>=items.length" @click="locate(items[(page+1)*pageSize].id)">下一页</button>
    </div>
    <div v-if="query.trim()" class="graphMatches">
      <button v-for="t in matches.slice(0,8)" :key="t.id" @click="locate(t.id)">{{ t.title }} · {{ t.id }}</button>
      <small v-if="!matches.length">未找到任务</small>
      <small v-if="matches.length>8">共 {{ matches.length }} 项，请细化搜索。</small>
    </div>
    <small>画布显示本页连线。选中任务后可在右侧跳转跨页前置与后续。</small>
  </template>
  <div class="graphlayout" v-if="selected">
    <div class="graph" ref="graph">
      <svg :viewBox="'0 0 720 ' + sorted.height" width="100%" role="group">
        <defs>
          <marker id="end" markerWidth="8" markerHeight="8" refX="6" refY="4" orient="auto">
            <path d="M1 1L6 4L1 7" stroke="currentColor" stroke-width="1.5" fill="none" />
          </marker>
        </defs>
        <path
          v-for="p of sorted.paths"
          :d="p.d"
          fill="none"
          :stroke="[p.from, p.to].includes(selected.id) ? 'var(--accent)' : 'var(--muted)'"
          stroke-width="2"
          marker-end="url(#end)"
        />
        <g
          v-for="n in sorted.grid"
          :transform="'translate(' + n.x + ' ' + n.y + ')'"
          role="button"
          :aria-label="n.label"
          tabindex="0"
          @click="selectNode(n.id)"
          @keydown.enter="selectNode(n.id)"
          :class="{ picked: n.id === selected.id }"
        >
          <title>{{ n.label }}</title>
          <rect x="-102" y="-35" width="204" height="70" rx="13" stroke-width="2" />
          <text y="-4" text-anchor="middle" font-size="16" font-weight="600">
            {{ n.label.length > 11 ? n.label.slice(0, 10) + '…' : n.label }}
          </text>
          <text y="20" text-anchor="middle" font-size="14" :class="'c' + statuses.indexOf(n.state)">
            {{ arch ? n.related.length + ' 项任务' : n.state + ' · ' + n.related[0].agent.slice(0, 7) }}
          </text>
        </g>
      </svg>
    </div>
    <div class="inspector">
      <small>{{ arch ? '架构模块' : '任务节点' }}</small>
      <h3>{{ selected.label }}</h3>
      <p v-if="!selected.related.length">还没有任务关联到这里。</p>
      <template v-for="t of selected.related" :key="t.id">
        <button v-if="arch" data-action="view-task" :data-id="t.id" @click="emit('view',t)">查看任务 · {{ t.id }}</button>
        <button v-if="arch" class="rel" @click="$emit('switch', 3, t.id)">
          <b>{{ t.title }}</b
          ><small :class="'c' + statuses.indexOf(t.status)"
            >{{ t.status }} · {{ t.agent }} <ArrowRight
          /></small>
        </button>
        <template v-else
          ><span :class="'badge c' + statuses.indexOf(t.status)">{{ t.status }}</span>
          <p>{{ t.note || '尚未填写进展' }}</p>
          <b>下一步</b>
          <p>{{ t.next || '待确认' }}</p>
          <div class="chips">
            <button v-for="m of t.modules" @click="$emit('switch', 2, m)"><Box />{{ m }}</button>
          </div>
          <button class="primary" @click="$emit('edit', t)">打开任务 <ArrowRight /></button
        ></template>
      </template>
      <template v-if="!arch && items.length>pageSize">
        <button v-for="item in adjacent" class="rel" :key="item.task.id" @click="locate(item.task.id)">{{ item.role }} · {{ item.task.title }}</button>
      </template>
      <div class="linkTool" v-if="arch && modules.length > 1">
        <b>下游模块</b>
        <select v-model="target" aria-label="选择下游模块">
          <option value="">选择模块</option>
          <option v-for="m in modules.filter((m) => !reaches(m, selected!.id))" :value="m">{{ m }}</option>
        </select>
        <button v-if="target" class="ghost" @click="emitLink">
          {{ links.some((e) => e[0] === selected!.id && e[1] === target) ? '移除连线' : '添加连线' }}
        </button>
        <small>仅展示单向依赖，已排除会形成循环的模块。</small>
      </div>
    </div>
  </div>
  <div v-else class="empty">
    <Network />
    <h3>{{ arch ? '为任务关联模块，即可在这里查看' : '项目里还没有任务' }}</h3>
    <button class="ghost" @click="$emit('edit')"><Plus />新建任务</button>
  </div>
</template>
