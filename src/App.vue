<script setup lang="ts">
import { computed, ref, nextTick, onMounted, watch } from 'vue'
import {
  House, Folders, LayoutDashboard, Files, ArrowLeft, ListTodo, FolderPlus,
  Route,
  Compass,
  Inbox,
  Network,
  GitFork,
  History,
  Search,
  Plus,
  Check,
  ChevronRight,
  ArrowUpRight,
  Copy,
  Box,
  Settings2,
  Sun,
  Moon,
  SquarePen,
  Trash2,
  Clock3,
  PanelLeft,
  Pin,
  LoaderCircle,
  Circle,
  PauseCircle,
  CircleCheck,
  X,
} from 'lucide-vue-next'
import {
  state as s,
  publishEdits,
  statuses,
  load,
  persist,
  editing,
  refreshCommitted,
  continueTask,
  readLocal,
  saveLocal,
  native,
  copy,
  flushLocal,
  type Task,
  type DocumentLink,
  type Status,
} from './state'
import TaskBrief from './TaskBrief.vue'
import EvidenceList from './EvidenceList.vue'
import { panelScope } from './panel'
import { checks, evidenceText, updateEvidence, type EvidenceInput, type Check as Verification } from './evidence'
import Roadmap from './Roadmap.vue'
import {
  findPosition,
  context,
  parsePlan,
  serializePlan,
  retainLinks,
  type Plan,
  type Phase,
  type Step,
  type Position,
} from './roadmap'
import ProjectHub from './ProjectHub.vue'
import Atlas from './Atlas.vue'
import InboxPage from './InboxPage.vue'
import Structure from './Structure.vue'
import { panorama } from './panorama'
import { renameNode, renameCapability, linkedNodes, linkNode, pathLabel, reviewStructure, structureRequest, type Point, type Model } from './structure'
import Agent from './Agent.vue'
import Continuity from './Continuity.vue'
import { pickup, pickupPosition, projectLabel } from './home'
import WorkHome from './WorkHome.vue'
import {
  Layers,
  SlidersHorizontal,
  RotateCcw,
  ChevronDown,
  Waypoints,
  Monitor,
  HardDrive,
} from 'lucide-vue-next'
const themes = [
  { value: 'system', title: '跟随系统', icon: Monitor },
  { value: 'light', title: '浅色', icon: Sun },
  { value: 'dark', title: '深色', icon: Moon },
] as const
const sys = window.matchMedia('(prefers-color-scheme: dark)')
const sysDark = ref(sys.matches)
sys.addEventListener('change', (e) => (sysDark.value = e.matches))
const dark = computed(() => (s.theme === 'system' ? sysDark.value : s.theme === 'dark'))
const themeInfo = computed(() => themes.find((t) => t.value === s.theme) || themes[0])
const showTheme = ref(false)
const advanced = ref(false)
const themeSet = (value: typeof s.theme) => {
  showTheme.value = false
  change(() => (s.theme = value))
}
const pages = ['我的任务', '收集箱', '架构视图', '任务依赖', '工作记录', '开发路线', '我的工作', '我的项目', '项目概览', '关联资料']
const icons = [Layers, Inbox, Network, GitFork, History, Route, House, Folders, LayoutDashboard, Files]
const statusIcons = [Circle, LoaderCircle, Clock3, PauseCircle, CircleCheck]
const page = ref(6),
  project = ref(''),
  filter = ref('未完成'),
  modal = ref(''),
  query = ref(''),
  name = ref(''),
  newMod = ref(''),
  toast = ref(''),
  fatal = ref(''),
  busy = ref(false),
  ready = ref(false),
  rendered = ref(false),
  collapse = ref(false),
  graphSelect = ref(''),
  confirm = ref('')
const input = ref<HTMLInputElement>(),
  draft = ref<Task>(),
  create = ref(false),
  panel = ref<HTMLElement>()
// Reuse the sidebar pass for lookup, project lists and completion totals.
const index = computed(() => {
  const tasks = new Map<string, Task>()
  const projects = new Map<string, Task[]>()
  const pending = new Map<string, number>()
  for (const t of s.tasks) {
    tasks.set(t.id, t)
    let list = projects.get(t.project)
    if (!list) {
      list = []
      projects.set(t.project, list)
    }
    list.push(t)
    if (t.status !== '已完成' && (t.project || !t.organized))
      pending.set(t.project, (pending.get(t.project) || 0) + 1)
  }
  return { tasks, projects, pending }
})
const task = (id: string) => index.value.tasks.get(id)
const focus = computed(() => task(s.focus))
const current = computed(() => page.value === 3 ? project.value : project.value || focus.value?.project || s.projects[0])
const projectTasks = computed(() => index.value.projects.get(current.value) || [])
const fromPanel = ref(false)
const basis = computed(() =>
  fromPanel.value ? panelScope(s.tasks) : project.value ? projectTasks.value : s.tasks,
)
const filters = ['未完成', '进行中', '等我确认', '已阻塞', '已完成', '全部']
const matchesFilter = (t: Task, filter: string) =>
  filter === '全部' || (filter === '未完成' ? t.status !== '已完成' : t.status === filter)
const filterCounts = computed(() => {
  const counts = new Map<string, number>()
  for (const t of basis.value) counts.set(t.status, (counts.get(t.status) || 0) + 1)
  counts.set('全部', basis.value.length)
  counts.set('未完成', basis.value.length - (counts.get('已完成') || 0))
  return counts
})
const selection = ref('')
const showFilters = ref(false)
const peek = ref<HTMLElement>()
const clock = ref(Date.now())
const activeProjectPage = computed(() => !!project.value && page.value !== 4)
const projectNames = computed(()=>new Map(s.projects.map(key=>[key,projectLabel(key,s.plans,s.projects)])))
function displayProject(key:string) {
  return projectNames.value.get(key) ?? projectLabel(key,s.plans,s.projects)
}
const projectPlans = computed(() => s.plans.filter(p => p.project === project.value))
const projectTabs = [
  { id: 'overview', page: 8, icon: LayoutDashboard, title: '项目概览' },
  { id: 'road', page: 5, icon: Route, title: '开发路线' },
  { id: 'tasks', page: 0, icon: ListTodo, title: '任务清单' },
  { id: 'map', page: 2, icon: Network, title: '架构视图' },
  { id: 'docs', page: 9, icon: Files, title: '关联资料' },
]
const lens = ref('product')
const logProject = ref('')
const pendingOnly = ref(false)
const logs = computed(() => s.logs.filter(l =>
  (!logProject.value || (l.project ?? task(l.id)?.project) === logProject.value) &&
  (!pendingOnly.value || task(l.id)?.status === '等我确认')))
const assigning = ref<Task>()
const destination = ref('')
function assign(t: Task) {
  assigning.value = {...t}
  destination.value = ''
  open('assign')
}
async function moveInbox() {
  const selected = assigning.value
  if (!selected) return
  const t = task(selected.id)
  if (!t || t.date!==selected.date || t.project) return message('任务已更新，请重新核对')
  if (destination.value && (t.deps.length || s.tasks.some(x=>x.deps.includes(t.id))))
    return message('请先解除关联的前置任务')
  if (await change(() => {
    t.project=destination.value
    t.organized=true
    t.date=Math.max(t.date+1,Date.now())
    record(t,t.project?'移入项目':'整理为个人待办')
  },'已整理，个人主线保持不变')) close(true)
}
function quickCapture() {
  if(activeProjectPage.value) return edit(undefined,project.value)
  edit(undefined,'')
  if(draft.value && s.quickTodo) draft.value.organized=true
}
const diagramKey = computed(() => JSON.stringify([project.value,lens.value]))
const model = computed<Model>(() => s.diagrams?.[diagramKey.value] || { text:'', offsets:{} })
const diagramText = ref('')
const exampleText = computed(() => lens.value==='product'
  ? '工作接续 > 讨论与插单\n工作接续 > 个人草稿\n项目管理 > 路线和任务\n项目管理 > 资料'
  : '收到请求 → 核对需求 → 接受办理 → 反馈结果\n收到请求 → 核对需求 → 退回补充 → 再次提交')
let diagramBefore = ''
let diagramOriginalText = ''
const confirmUnlink = ref(false)
watch(diagramText, () => { confirmUnlink.value = false },{flush:'sync'})
async function bindNode(p:string, view:string, path:string, id:string, bind:boolean) {
  const t = task(id)
  if (!t || p !== project.value || view !== lens.value || atlas.value?.snapshot().picked !== path) return
  const next = linkNode(model.value,p,view,path,t,bind)
  if (!next) return
  const key = diagramKey.value
  await change(() => {
    s.diagrams = {...s.diagrams,[key]:next}
  },bind?'已关联任务':'已解除关联')
}
function locateNode(t:Task, view:string, path:string) {
  go(2,t.project,path)
  selection.value=t.id
  lens.value=view
}
const renameDraft = ref({key:'', path:'', oldName:'', value:'', automatic:false, before:''})
const renameError = ref('')
function beginRename(path:string, name:string, automatic:boolean) {
  if (busy.value || modal.value || !project.value || !['product','process'].includes(lens.value)) return
  if (automatic ? lens.value!=='product' : atlas.value?.snapshot().picked!==path) return
  renameDraft.value = {key:diagramKey.value, path, oldName:name, value:name, automatic, before:JSON.stringify(model.value)}
  renameError.value = ''
  open('rename')
  nextTick(()=>input.value?.select())
}
async function saveRename() {
  if (busy.value || composing || modal.value!=='rename') return
  const edit = renameDraft.value
  if (diagramKey.value!==edit.key || JSON.stringify(model.value)!==edit.before) {
    renameError.value='结构已变化，请重新选择节点。'
    return
  }
  const canvas = atlas.value?.snapshot()
  let next:Model
  let moved:ReturnType<typeof renameNode> | undefined
  try {
    if (edit.automatic) {
      const groups = panorama(project.value,projectTasks.value).groups
      next=renameCapability(model.value,groups,edit.path,edit.oldName,edit.value)
    } else {
      moved=renameNode(model.value,project.value,lens.value==='process',edit.path,edit.oldName,edit.value)
      next=moved.model
    }
  } catch (error) {
    renameError.value=(error as Error).message
    return
  }
  const saved=await change(()=>{
    s.diagrams={...s.diagrams,[edit.key]:next}
  },'名称已保存')
  if (!saved) renameError.value='保存失败，请核对最新结构后重试。'
  if (moved && canvas && diagramKey.value===edit.key) {
    // An optimistic save can temporarily remove the selected path even when
    // persistence fails. Reopen the original selection on rollback.
    graphSelect.value=saved ? moved.target : edit.path
    if (saved) {
      for (const item of trail.value) {
        if (item.page!==2 || item.project!==project.value || item.lens!==lens.value) continue
        item.graph=moved.migration.get(item.graph) ?? item.graph
        if (item.canvas) item.canvas.picked=item.graph
      }
    }
    visit.value++
    await nextTick()
    atlas.value?.restore({...canvas,picked:graphSelect.value})
  }
  if (saved) close(true)
}
function editDiagram() {
  confirmUnlink.value=false
  diagramBefore = JSON.stringify(model.value)
  diagramOriginalText = diagramText.value = model.value.text
  open('diagram')
}
const diagramReview = computed(() => {
  try {
    return { result: reviewStructure(model.value, diagramText.value, lens.value === 'process', project.value) }
  } catch (error) {
    return { error: (error as Error).message }
  }
})
const needsRemoval = computed(()=>{
  const review=diagramReview.value.result
  return !!review && !!(review.lost.length || review.removedMetadata.length)
})
async function copyStructureRequest() {
  try {
    await copy(structureRequest(lens.value === 'process'))
    message('已复制整理请求，可粘贴给智能体。未附带项目内容')
  } catch {
    message('复制失败，请检查剪贴板')
  }
}
async function saveDiagram(offsets?: Record<string,Point>) {
  const key = diagramKey.value
  if (!offsets && JSON.stringify(model.value) !== diagramBefore) return message('结构已变化，请复制文字后重新核对')
  if (!offsets && needsRemoval.value && !confirmUnlink.value) return
  const next = offsets ? {...model.value, offsets} : diagramReview.value.result?.model
  if (!next || (!offsets && !diagramReview.value.result?.changed)) return
  if (await change(() => {
    s.diagrams = { ...s.diagrams, [key]: next }
  },offsets?'位置已保存':'结构已保存') && !offsets) close(true)
}
function projectTab(i: number) {
  if (i === 5) return toRoute(plan.value?.id)
  go(i, project.value)
}
function setLens(name: string, id = '') {
  if (name === 'road') return projectTab(5)
  go(name === 'dependencies' ? 3 : 2, project.value, id)
  lens.value = name
}
function viewProjectTask(t: Task) {
  go(0, t.project)
  if (t.status === '已完成') filter.value = '全部'
  selection.value = t.id
}
async function switchMain(t: Task) {
  if (await change(() => {
    pin(t)
    s.continuity!.current = t.id
    s.continuity!.stack = []
    record(t, '切换并继续')
  }, '已切换个人主线')) viewProjectTask(t)
}
const groups = computed(() => {
  const buckets = new Map<string, Task[]>()
  for (const t of basis.value) {
    if (!matchesFilter(t, filter.value)) continue
    const key = t.id === s.focus ? '个人主线' : t.status
    if (!buckets.has(key)) buckets.set(key, [])
    buckets.get(key)!.push(t)
  }
  return ['个人主线', '等我确认', '进行中', '已阻塞', '待办', '已完成']
    .filter(title => buckets.has(title))
    .map(title => ({ title, list: buckets.get(title)! }))
})
const rows = computed(() => groups.value.flatMap((g) => g.list))
const chosen = computed(() => rows.value.find((t) => t.id === selection.value) || rows.value[0])
// Keep navigation on the full list. Spacer heights preserve the native scrollbar.
const top = ref(0)
const viewport = ref(810)
const compactRows = ref(false)
function measureQueue() {
  if (!panel.value) return
  top.value = panel.value.scrollTop
  viewport.value = panel.value.clientHeight
  const compact = window.matchMedia('(max-height: 680px)').matches
  if (compact === compactRows.value) return
  const prior = document.activeElement
  compactRows.value = compact
  if (!(prior instanceof HTMLButtonElement) || !prior.matches('.taskrow.picked') || !document.hasFocus()) return
  const id = prior.dataset.taskId
  nextTick(() => {
    if (!prior.isConnected && id === chosen.value?.id && document.activeElement === document.body && document.hasFocus())
      panel.value?.querySelector<HTMLButtonElement>('.taskrow.picked')?.focus({ preventScroll: true })
  })
}
watch(panel, (node, _, cleanup) => {
  if (!node) return
  const observer = new ResizeObserver(measureQueue)
  observer.observe(node)
  cleanup(() => observer.disconnect())
  measureQueue()
}, { flush: 'post' })
const pitch = computed(() => compactRows.value ? 62 : 71)
const layout = computed(() => {
  let offset = 0
  return groups.value.map(g => {
    offset += compactRows.value ? 39 : 45
    const start = offset
    offset += g.list.length * pitch.value
    return { ...g, start }
  })
})
type VisibleGroup = (typeof layout.value)[number] & { before: number; after: number; visible: Task[] }
const visibleGroups = computed<VisibleGroup[]>((previous) => {
  const groups = layout.value
  const result: VisibleGroup[] = []
  let same = previous?.length === groups.length
  for (const [index, g] of groups.entries()) {
    const step = pitch.value
    const first = Math.min(g.list.length, Math.max(0, Math.floor((top.value - g.start) / step) - 4))
    const end = Math.min(g.list.length, Math.max(first, Math.ceil((top.value + viewport.value - g.start) / step) + 4))
    const before = first * step, after = (g.list.length - end) * step
    const old = previous?.[index]
    if (old && old.list === g.list && old.before === before && old.after === after && old.start === g.start) {
      result.push(old)
    } else {
      same = false
      result.push({ ...g, before, after, visible: g.list.slice(first, end) })
    }
  }
  return same && previous ? previous : result
})
function reveal(focusRow = false) {
  const node = panel.value
  if (!node || !chosen.value) return
  for (const g of layout.value) {
    const i = g.list.indexOf(chosen.value)
    if (i < 0) continue
    const y = g.start + i * pitch.value
    if (y < node.scrollTop) node.scrollTop = i ? y : y - (compactRows.value ? 39 : 45)
    else if (y + pitch.value > node.scrollTop + node.clientHeight)
      node.scrollTop = y + pitch.value - node.clientHeight
    measureQueue()
    if (focusRow) {
      const id = chosen.value.id, prior = document.activeElement
      nextTick(() => {
        if (!document.hasFocus() || modal.value || id !== chosen.value?.id || node !== panel.value) return
        if (document.activeElement === prior || document.activeElement === document.body)
          node.querySelector<HTMLButtonElement>('.taskrow.picked')?.focus({ preventScroll: true })
      })
    }
    return
  }
}
watch([() => page.value === 0 && chosen.value?.id, () => page.value === 0 && rows.value.indexOf(chosen.value), panel, compactRows, filter, project], () => reveal(), { flush: 'post' })
const related = computed(() => index.value.projects.get(chosen.value?.project || '') || [])
const chosenLinks = computed(() => {
  const t=chosen.value
  if (!t?.project) return []
  const links=linkedNodes(s.diagrams,t).map(link=>{
    const parts:string[]=JSON.parse(link.path)
    if (link.lens==='product') parts[0]=displayProject(t.project)
    return {...link,label:parts.join(link.lens==='process'?' → ':' > '),automatic:false}
  })
  if (s.diagrams?.[JSON.stringify([t.project,'product'])]?.text.trim()) return links
  const map=panorama(t.project,related.value)
  for (const group of map.groups) {
    if (!group.items.some(row=>row.task?.id===t.id)) continue
    const path=JSON.stringify(['capability',group.name,t.id])
    const label=group.displayName || group.name
    links.push({lens:'product',path,label,automatic:true})
  }
  return links
})
const historyOpen = ref(false)
const connectionsOpen = ref(false)
function toggleDetails(event: Event, section: 'history' | 'connections') {
  const details = event.currentTarget
  // A queued toggle may arrive after a different task has replaced the reader.
  if (!(details instanceof HTMLDetailsElement) || !details.isConnected || !peek.value?.contains(details)) return
  if (section === 'history') historyOpen.value = details.open
  else connectionsOpen.value = details.open
}
watch(() => page.value === 0 && chosen.value?.id, () => {
  historyOpen.value = connectionsOpen.value = false
})
const history = computed(() => {
  const t = chosen.value
  if (!t) return []
  const saved = s.logs.filter((l) => l.id === t.id && l.note !== undefined && l.action !== '设为主线')
  const list = saved.map((l) => ({
    agent: l.action,
    details: l.note || l.next || '已保存状态',
    time: l.date,
  }))
  if (!list.length) list.push({ agent: t.agent, details: t.note || '任务已创建。', time: t.date })
  return list
})
// The fixture's small optimistic version numbers are not Unix timestamps.
const demoStart = Date.now()
const displayDate = (n: number) =>
  [10, 20, 30].includes(n) ? (s.sampleStartedAt ?? demoStart) - (40 - n) * 60000 : n
function timeAgo(n: number) {
  const d = Math.max(0, Math.floor((clock.value - displayDate(n)) / 60000))
  return d < 1
    ? '刚刚'
    : d < 60
      ? d + ' 分钟前'
      : d < 1440
        ? Math.floor(d / 60) + ' 小时前'
        : Math.floor(d / 1440) + ' 天前'
}
function applyFilter(f: string) {
  fromPanel.value = false
  filter.value = f
  showFilters.value = false
  selection.value = ''
}
function move(delta: number) {
  const nodes = rows.value
  const index = nodes.findIndex((t) => t.id === chosen.value?.id)
  const target = nodes[Math.max(0, Math.min(nodes.length - 1, index + delta))]
  if (target) selection.value = target.id
  nextTick(() => reveal(true))
}
function locateMain() {
  const pos = focus.value && planned(focus.value)
  if (pos && !native) return toRoute(pos.plan.id, pos.step.code)
  go(0)
  if (focus.value?.status === '已完成') filter.value = '全部'
  selection.value = s.focus
}
const interruption = ref('')
const lastViewed = ref('')
function viewQueue() {
  const target = task(lastViewed.value) || task(s.continuity?.current || '') || focus.value
  if (target) showTask(target)
  else go(0)
}
function navigate(i: number) {
  if (i === 0) return viewQueue()
  if (i === 5) return toRoute()
  go(i, i === 2 || i === 3 ? current.value : '')
}
function waitingQueue() {
  go(0)
  fromPanel.value = true
  filter.value = '等我确认'
}
let trackBrowse = false
watch(() => page.value === 0 && chosen.value?.id, (id) => {
  if (trackBrowse && id) lastViewed.value = id
  if (native && trackBrowse && id) saveLocal('', id).catch(() => message('浏览位置未保存'))
})

async function continueWork(op: string, title: string, selected = chosen.value) {
  if (!selected || busy.value) return
  busy.value = true
  try {
    await continueTask(op, selected.id, title)
    if ((op === 'interrupt' || op === 'capture') && title === interruption.value) interruption.value = ''
    if (op === 'capture') {
      if (chosen.value?.id !== selected.id) selection.value = selected.id
      message('已记入收集箱，当前关注不变')
    } else if (op === 'project') message('已更新项目主线，个人主线不变')
    else {
      const current = task(s.continuity!.current)
      if (current) showTask(current)
    }
  } catch (e) {
    refreshPending = true
    message(String(e))
  } finally {
    busy.value = false
    if (refreshPending) void syncWorkspace()
  }
}

watch(() => page.value === 0 && chosen.value?.id, () => {
  peek.value?.scrollTo(0, 0)
  clock.value = Date.now()
})

const searchTerm = computed(() => query.value.trim().toLowerCase())
const results = computed(() =>
  !searchTerm.value ? s.tasks : s.tasks.filter((t) =>
    [t.title, t.project, t.agent, t.note, t.next, t.id, ...t.modules]
      .join(' ')
      .toLowerCase()
      .includes(searchTerm.value),
  ),
)
// Keep the full match set for lookup, but mount more rows only near the edge.
const searchBatch = 40
const searchLimit = ref(searchBatch)
const searchBody = ref<HTMLElement>()
watch(searchTerm, () => {
  searchLimit.value = searchBatch
  searchBody.value?.scrollTo(0, 0)
})
function moreResults() {
  const box = searchBody.value
  if (box && box.scrollHeight - box.scrollTop - box.clientHeight < 400)
    searchLimit.value = Math.min(results.value.length, searchLimit.value + searchBatch)
}
function lastResult(e: KeyboardEvent) {
  if (!(e.target instanceof HTMLButtonElement) || !results.value.length) return
  e.preventDefault()
  searchLimit.value = results.value.length
  nextTick(() => {
    if (document.hasFocus() && document.activeElement === e.target)
      searchBody.value?.querySelector<HTMLButtonElement>('[role=listitem]:last-child > .result')?.focus()
  })
}
const relatedDone = computed(() => related.value.length - (index.value.pending.get(chosen.value?.project || '') || 0))

const when = (n: number) =>
  new Date(displayDate(n)).toLocaleString('zh-CN', {
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })

const blocked = (t: Task) => t.deps.filter((id) => task(id)?.status !== '已完成')
const status = (t: Task) => statuses.indexOf(t.status)
const proofForm = ref<EvidenceInput>({})
const hasProofInput = computed(() => Object.values(proofForm.value).some((v) => v?.trim()))
function withEvidence(t: Task, input: EvidenceInput) {
  const evidence = updateEvidence(t.evidence, input, t.agent, t.date)
  if (!evidence) return t
  return { ...t, evidence }
}
function comparableTask(t?: Task) {
  return t && JSON.stringify({ ...t, deps: [...t.deps].sort(), modules: [...t.modules].sort() })
}
const dirty = computed(
  () =>
    hasProofInput.value ||
    (!create.value && draft.value && comparableTask(task(draft.value.id)) !== comparableTask(draft.value)),
)
let timer = 0
function message(m: string) {
  toast.value = m
  clearTimeout(timer)
  timer = window.setTimeout(() => (toast.value = ''), 3000)
}
async function change(fn: () => void, ok = '') {
  if (busy.value || !ready.value || closing) return false
  busy.value = true
  const snapshot = JSON.stringify(s)
  try {
    fn()
    publishEdits()
    await persist()
    if (ok) message(ok)
    return true
  } catch (e) {
    const previous = JSON.parse(snapshot)
    for (const key of Object.keys(s)) if (!(key in previous)) Reflect.deleteProperty(s, key)
    Object.assign(s, previous)
    refreshPending = native
    message('未保存，请核对最新进展后重试')
    console.error(e)
    return false
  } finally {
    busy.value = false
    if (refreshPending) void syncWorkspace()
  }
}
function record(t: Task, action: string) {
  s.logs.unshift({ id: t.id, project: t.project, title: t.title, date: Date.now(), action, note: t.note, next: t.next })
  s.logs = s.logs.slice(0, 400)
}
const routeVisit = ref(0)
const planId = ref('')
const anchor = computed(()=>pickupPosition(projectPlans.value,pickup(s.tasks,s.engineering,project.value)))
const plan = computed(() => projectPlans.value.find(p => p.id === planId.value)
  || anchor.value?.plan || projectPlans.value.find(p => p.id === s.lastPlan) || projectPlans.value[0])
const displayPlan = computed(()=>plan.value && anchor.value?.plan.id===plan.value.id
  ? {...plan.value,cursor:anchor.value.step.taskId} : plan.value)
const planned = (t: Task) => findPosition(s.plans, t.id)
const position = computed(() => chosen.value && planned(chosen.value))
const detailNext = ref<HTMLTextAreaElement>()
const proofDetails = ref<HTMLDetailsElement>()
const proofText = ref<HTMLTextAreaElement>()
const routeDraft = ref<Position>()
const planForm = ref({ id: '', project: '', title: '', goal: '', source: '' })
const planError = ref('')
function toRoute(id = '', code = '') {
  const target = id ? s.plans.find(p => p.id === id) : plan.value
  if (!target && !project.value) return message('没有可显示的项目路线')
  go(5, target?.project || project.value, code)
  planId.value = target?.id || ''
  routeVisit.value++
}
function showTask(t: Task) {
  go(0)
  if (t.status === '已完成') filter.value = '全部'
  selection.value = t.id
  nextTick(() => reveal())
}
let initialPlan = ''
function planChanged() {
  return JSON.stringify(planForm.value) !== initialPlan
}
function editPlan(p?: Plan) {
  planError.value = ''
  planForm.value = {
    id: p?.id || '',
    title: p?.title || '',
    goal: p?.goal || '',
    project: p?.project || project.value,
    source: p ? serializePlan(p) : '',
  }
  initialPlan = JSON.stringify(planForm.value)
  open('plan')
}
async function savePlan() {
  const f = planForm.value
  const title = f.title.trim(),
    goal = f.goal.trim()
  if (!title || !goal) return (planError.value = '请填写计划名称和验收目标')
  if (s.plans.some((p) => p.id !== f.id && p.title === title && p.project === f.project))
    return (planError.value = '这个项目中已有同名路线')
  try {
    const prev = s.plans.find((p) => p.id === f.id)
    const phases = parsePlan(f.source, prev)
    if (prev) retainLinks(phases, prev)
    const start = phases.find((p) => p.code === prev?.start)?.code || phases.find((p) => p.steps.length)!.code
    const updated: Plan = { ...prev, id: f.id || 'route-' + Date.now(), project: f.project, title, goal, phases, start }
    if (
      await change(() => {
        if (prev) Object.assign(prev, updated)
        else s.plans.push(updated)
        s.lastPlan = updated.id
      }, '路线已保存，主线保持不变')
    )
      toRoute(updated.id)
  } catch (e) {
    planError.value = String((e as Error).message)
  }
}
function editStep(phase: Phase, step: Step) {
  if (busy.value || !plan.value) return
  const t = step.taskId ? task(step.taskId) : undefined
  edit(t, plan.value.project)
  routeDraft.value = { plan: plan.value, phase, step }
  if (!t) {
    draft.value!.title = step.title
    draft.value!.demo = !!plan.value.demo
    draft.value!.status = '进行中'
  }
}
function pin(t: Task) {
  const previous = focus.value
  s.continuity ??= { projects: {}, current: s.focus, stack: [] }
  const c = s.continuity
  if (previous?.project && !c.projects[previous.project]) c.projects[previous.project] = previous.id
  if (t.project && !c.projects[t.project]) c.projects[t.project] = t.id
  if (!c.current) c.current = t.id
  c.stack = c.stack.filter(id => id !== c.current)
  s.focus = t.id
  const pos = planned(t)
  if (pos) {
    pos.plan.cursor = t.id
    s.lastPlan = pos.plan.id
  }
}
async function copyRequest(text: string) {
  try {
    await copy(text)
    message('已复制路线和核对请求，可粘贴到新会话')
  } catch {
    message('复制失败，请核对任务版本和剪贴板')
  }
}

const atlas = ref<InstanceType<typeof Atlas>>()
const visit = ref(0)
function snapshotPage() {
  const canvas = atlas.value?.snapshot()
  return { page: page.value, project: project.value, filter: filter.value, selected: page.value === 0 ? chosen.value?.id : selection.value,
    scope: fromPanel.value, canvas, graph: canvas?.picked || graphSelect.value, lens: lens.value, plan: planId.value, logs: logProject.value, pending:pendingOnly.value }
}
const trail = ref<ReturnType<typeof snapshotPage>[]>([])
function back() {
  const prev = trail.value.pop()
  if (!prev) return
  go(prev.page, prev.project, prev.graph, false)
  filter.value = prev.filter
  fromPanel.value = prev.scope
  selection.value = prev.selected || ''
  lens.value = prev.lens
  planId.value = prev.plan
  logProject.value = prev.logs
  pendingOnly.value=prev.pending
  const destination = visit.value
  nextTick(() => {
    if (destination !== visit.value) return
    if (prev.canvas) atlas.value?.restore(prev.canvas)
    reveal()
  })
}
function go(i: number, p = '', selected = '', remember = true) {
  if (remember && rendered.value && (page.value !== i || project.value !== p || i===2 || i===3 || i===5 || i===0)) {
    trail.value.push(snapshotPage())
    if (trail.value.length > 60) trail.value.shift()
  }
  if (i === 4) { logProject.value = p; pendingOnly.value = false; p = '' }
  if (i === 2 || i === 3) lens.value = i === 3 ? 'dependencies' : selected ? 'technical' : 'product'
  if (p !== project.value) planId.value = ''
  fromPanel.value = false
  page.value = i
  selection.value = ''
  showFilters.value = false
  project.value = p
  filter.value = '未完成'
  visit.value++
  graphSelect.value = selected
  modal.value = ''
  confirm.value = ''
  panel.value?.scrollTo(0, 0)
}
// Partition once per draft, not on every checkbox change.
const originalDeps = ref(new Set<string>())
const eligibleDependencies = computed(() => {
  const item = draft.value
  if (!item) return []
  const prior: Task[] = [], rest: Task[] = []
  for (const t of s.tasks) {
    if (t.project !== item.project || depends(t.id, item.id)) continue
    if (originalDeps.value.has(t.id)) prior.push(t)
    else rest.push(t)
  }
  return prior.concat(rest)
})
const dependencyLimit = ref(40)
const dependencyQuery = ref('')
watch(dependencyQuery, () => { dependencyLimit.value = Math.max(40, originalDeps.value.size) })
const dependencyResults = computed(() => {
  const term = dependencyQuery.value.trim().toLowerCase()
  const selected = new Set(draft.value?.deps)
  const rows: Task[] = []
  let matches = 0
  let more = false
  for (const t of eligibleDependencies.value) {
    const match = !term || t.id.toLowerCase().includes(term) || t.title.toLowerCase().includes(term)
    if (match) matches++
    if (selected.has(t.id) || (match && matches <= dependencyLimit.value)) rows.push(t)
    else if (match) more = true
  }
  return {rows, matches, more}
})
let returnFocus: HTMLElement | null = null
function open(type: string) {
  dependencyLimit.value = Math.max(40, originalDeps.value.size)
  if (busy.value) return
  if (!modal.value) returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
  searchLimit.value = searchBatch
  modal.value = type
  query.value = ''
  name.value = ''
  newMod.value = ''
  confirm.value = ''
  nextTick(() => input.value?.focus())
}
function close(force = false) {
  if (busy.value) return
  if (
    !force &&
    hasEdits() &&
    confirm.value !== 'cancel'
  ) {
    confirm.value = 'cancel'
    message('有未保存的内容，再次关闭将放弃修改')
    return
  }
  modal.value = ''
  confirm.value = ''
  const origin = returnFocus
  returnFocus = null
  nextTick(() => {
    if (!modal.value && origin?.isConnected && document.hasFocus() && document.activeElement === document.body)
      origin.focus({ preventScroll: true })
  })
}
function prepareDraft(t?: Task, proj?: string) {
  dependencyQuery.value = ''
  originalDeps.value = new Set(t?.deps)
  newMod.value = ''
  proofForm.value = {}
  routeDraft.value = undefined
  advanced.value = !!t || !!(proj ?? project.value)
  create.value = !t
  draft.value = t
    ? JSON.parse(JSON.stringify(t))
    : {
        id: 'P' + Date.now(),
        title: '',
        project: proj ?? project.value,
        status: '待办',
        agent: '我',
        note: '',
        next: '',
        modules: [],
        deps: [],
        date: Date.now(),
      }
}
function edit(t?: Task, proj?: string) {
  if (busy.value) return
  prepareDraft(t, proj)
  open('edit')
  if (t) nextTick(() => input.value?.blur())
}
function editDetail(status?: Status, recheck?: Verification) {
  const t = chosen.value
  if (!t || busy.value) return
  edit(t)
  if (status) draft.value!.status = status
  if (recheck) {
    const { module, revision, environment } = recheck
    proofForm.value = { module, revision, environment }
    nextTick(() => {
      if (proofDetails.value) proofDetails.value.open = true
      proofText.value?.focus()
    })
  } else if (t.status === '等我确认' && status === '进行中') {
    nextTick(() => detailNext.value?.select())
  }
}
function completeDetail() {
  const t = chosen.value
  if (!t || t.status !== '等我确认' || busy.value || modal.value) return
  prepareDraft(t)
  draft.value!.status = '已完成'
  return save()
}
function submitTitle(event: KeyboardEvent) {
  if (event.isComposing || composing || event.keyCode === 229) return
  // Focus may return to a button before the browser runs Enter's default click.
  event.preventDefault()
  void save()
}
async function save(setFocus = false) {
  const d = draft.value!
  if (!create.value && task(d.id)?.date !== d.date)
    return message('进度已变化，草稿仍保留。请复制修改后重新打开任务核对')
  const committed = task(d.id)
  if (committed && d.project !== committed.project && linkedNodes(s.diagrams,committed).length)
    return message('请先从任务详情进入架构节点，解除关联后再移出项目')
  if (d.deps.some(id => task(id)?.project !== d.project || depends(id,d.id)))
    return message('前置任务已变化，请检查项目归属或循环依赖')
  const pos = routeDraft.value || planned(d)
  if (pos && d.status === '已完成' && !d.note.trim()) return message('请记录完成或验收的依据')
  if (pos && d.status !== '已完成' && !d.next.trim()) return message('请写下回来时的下一步')
  if (routeDraft.value && !s.focus) setFocus = true
  if (newMod.value.trim()) return message('请先添加或清空模块名称')
  if (!d.title.trim()) return message('请填写任务标题')
  if (d.status === '已完成' && blocked(d).length) return message('请先完成前置任务')
  if (d.status !== '已完成' && s.tasks.some((t) => t.deps.includes(d.id) && t.status === '已完成'))
    return message('请先重新打开已完成的后续任务')
  if (!create.value && task(d.id)?.project !== d.project && s.tasks.some((t) => t.deps.includes(d.id)))
    return message('请先解除后续任务的依赖')
  let t: Task
  try {
    t = withEvidence(
      { ...d, title: d.title.trim(), date: Math.max(Date.now(), d.date + 1), agent: d.agent.trim() || '我' },
      proofForm.value,
    )
  } catch (e) {
    return message((e as Error).message)
  }
  if (t.status === '已完成' && checks(t.evidence).some((x) => x.state === '待复验'))
    return message('请先补充当前版本的复验依据')
  if (
    await change(
      () => {
        if (routeDraft.value) {
          const linkedPlan = s.plans.find((p) => p.id === routeDraft.value!.plan.id)!
          const dest = linkedPlan.phases.flatMap((p) => p.steps)
            .find((x) => x.code === routeDraft.value!.step.code)!
          dest.taskId = t.id
          linkedPlan.cursor = t.id
          s.lastPlan = linkedPlan.id
        }
        if (pos) {
          const link = planned(t)
          if (link) link.step.title = t.title
        }
        if (s.continuity) {
          for (const [project, id] of Object.entries(s.continuity.projects))
            if (id === t.id && project !== t.project) delete s.continuity.projects[project]
        }
        if (setFocus) pin(t)
        if (t.project) s.modules[t.project] = [...new Set([...(s.modules[t.project] || []), ...t.modules])]
        if (create.value) s.tasks.unshift(t)
        else Object.assign(task(t.id)!, t)
        record(
          t,
          routeDraft.value
            ? '保存断点 · ' + routeDraft.value.step.code + ' · ' + t.status
            : setFocus
              ? '设为主线'
              : create.value
                ? '新建任务'
                : '保存进度 · ' + t.status,
        )
      },
      routeDraft.value
        ? (setFocus ? '已保存断点并设为主线' : '断点已保存，个人主线保持不变')
        : setFocus
          ? '已设为主线'
          : create.value
            ? t.project
              ? '任务已创建'
              : t.organized ? '已加入个人待办' : '已记入收集箱，主线保持不变'
            : '进度已保存',
    )
  ) {
    close(true)
    if (setFocus) locateMain()
    else if (create.value && t.project === project.value && t.project) {
      selection.value = t.id
      filter.value = '全部'
    }
    if (!create.value && focus.value?.id === t.id && t.status === '已完成') message('主线已完成，可以选择下一项任务')
  }
}
async function remove(t: Task) {
  if (task(t.id)?.date !== t.date) return message('任务已变化，请重新打开核对')
  if (linkedNodes(s.diagrams,task(t.id)!).length) return message('请先从任务详情进入架构节点，解除关联后再删除')
  if (s.tasks.some((x) => x.deps.includes(t.id))) return message('这项任务仍有后续依赖，请先解除关联')
  if (confirm.value !== t.id) {
    confirm.value = t.id
    return
  }
  if (
    await change(() => {
      const link = planned(t)
      if (link) {
        delete link.step.taskId
        if (link.plan.cursor === t.id) delete link.plan.cursor
      }
      s.tasks = s.tasks.filter((x) => x.id !== t.id)
      if (s.focus === t.id) s.focus = ''
      const c = s.continuity
      if (c) {
        c.stack = c.stack.filter(id => id !== t.id)
        if (c.current === t.id) c.current = c.stack.shift() || s.focus
        for (const [project, id] of Object.entries(c.projects)) if (id === t.id) delete c.projects[project]
      }
      record(t, '删除任务')
    }, '已删除')
  )
    close(true)
}
function depends(id: string, root: string, seen = new Set<string>()): boolean {
  if (id === root) return true
  if (seen.has(id)) return false
  seen.add(id)
  return task(id)?.deps.some((d) => depends(d, root, seen)) ?? false
}
function toggle(list: string[], v: string) {
  const i = list.indexOf(v)
  if (i < 0) list.push(v)
  else list.splice(i, 1)
}
function clearDependencies() {
  dependencyQuery.value = ''
  draft.value!.modules = []
  draft.value!.deps = []
}
function addMod() {
  const m = newMod.value.trim()
  if (m && !draft.value!.modules.includes(m)) draft.value!.modules.push(m)
  newMod.value = ''
}
const intake = ref({ existing: false, summary: '', source: '', main: '', next: '' })
const source = ref({ task: '', summary: '', reference: '' })
let sourceBefore = ''
function beginProject(existing = true) {
  intake.value = { existing, summary: '', source: '', main: '', next: '' }
  open('project')
}
async function addProject() {
  const p = name.value.trim()
  if (!p || s.projects.includes(p) || p in Object.prototype) return message('请填写不重复的项目名称')
  const form = intake.value
  const title = form.main.trim(), next = form.next.trim()
  if (form.existing && (!title || !next || !form.source.trim())) return message('请核对来源、项目主线和下一步')
  if (await change(() => {
    s.projects.push(p)
    s.modules[p] = []
    s.links[p] = []
    s.projectInfo = { ...s.projectInfo, [p]: { summary: form.summary.trim(), source: form.source.trim() } }
    if (title) {
      const date = Date.now()
      const t: Task = { id: 'P'+date, project:p, title, next, agent:'我', status:'进行中',
        note:'', modules:[], deps:[], date }
      s.tasks.unshift(t)
      s.continuity ??= { projects:{}, current:s.focus, stack:[] }
      const c = s.continuity
      c.projects[p] = t.id
      if (!s.focus) pin(t)
      record(t,'接入项目 · 保存项目主线')
    }
  }, '项目已保存')) go(8,p)
}
function selectSource(id: string) {
  const item = task(id)
  if (id && item?.project !== project.value) return
  source.value = { task:id, reference:item?.reference || (!id && s.projectInfo?.[project.value]?.source) || '',
    summary:s.projectInfo?.[project.value]?.summary || '' }
  sourceVersion.value = item?.date || 0
  sourceBefore = JSON.stringify(source.value)
}
function editSource(item?: Task) {
  selectSource(item?.id || '')
  open('source')
}
function sourceDirty() { return JSON.stringify(source.value) !== sourceBefore }
async function saveSource() {
  const form = source.value
  if (form.task) {
    const item = task(form.task)
    if (!item || item.project !== project.value || item.date !== sourceVersion.value)
      return message('任务已变化，请复制引用后重新核对')
    if (await change(() => {
      item.reference = form.reference.trim()
      item.date = Math.max(Date.now(), item.date + 1)
      record(item,'更新资料引用')
    },'任务引用已保存')) close(true)
  } else if (await change(() => {
    s.projectInfo = { ...s.projectInfo, [project.value]: { source:form.reference.trim(), summary:form.summary.trim() } }
  },'项目资料已保存')) close(true)
}
const sourceVersion = ref(0)
function roleFor(t: Task) {
  const current = s.continuity?.current || s.focus
  if (t.id === s.focus) return current === t.id ? '主线且当前' : '主线'
  return t.id === current ? (s.continuity?.stack.length ? '当前插单' : '当前关注') : '仅浏览'
}
const docID = ref('')
const docTask = computed(() => task(docID.value))
const docPath = ref(''), docSection = ref(''), docVersion = ref(0)
const docDirty = computed(() => docPath.value !== (docTask.value?.document?.location || '') ||
  docSection.value !== (docTask.value?.document?.section || ''))
function selectDocument(t: Task) {
  docID.value = t.id
  docVersion.value = t.date
  docPath.value = t.document?.location || ''
  docSection.value = t.document?.section || ''
  confirm.value = ''
}
function openDocument(t: Task) {
  selectDocument(t)
  open('document')
}
async function updateDocument(op: 'save' | 'remove' | 'check' | 'confirm') {
  const t = docTask.value
  if (!t || busy.value) return
  if (t.date !== docVersion.value) return message('任务已变化，请重新打开文档核对')
  const location = docPath.value.trim(), section = docSection.value.trim()
  let result: DocumentLink | undefined
  if (op === 'remove') {
    if (confirm.value !== 'remove') {confirm.value='remove';return}
  } else if (op === 'save') {
    if (!location || !section) return message('请填写文档位置和章节')
    if (location === t.document?.location && section === t.document?.section) return selectDocument(t)
    result = { location, section, state:'未核对', checkedAt:0 }
  } else {
    if (docDirty.value || !t.document) return
    if (!native) return message('请在 Mac 工作台核对本地资料')
    busy.value = true
    try {
      result = await window.wails.Call.ByName('main.Store.VerifyDocument', t.id, t.date, location, section, op === 'confirm')
      if (!result || result.location !== location || result.section !== section) throw Error()
    } catch {
      message('未能核对，请重新打开任务')
      return
    } finally {
      busy.value = false
    }
  }
  const action = result ? '任务文档 · ' + result.state : '解除文档关联'
  if (await change(() => {
    t.document = result
    t.date = Math.max(Date.now(), t.date + 1)
    record(t, action)
  }, action)) {
    selectDocument(t)
    if (!result) close(true)
  }
}
function summary(t: Task) {
  const pos = planned(t)
  const text = [
    pos
      ? context(
          pos.plan,
          pos.phase,
          s.tasks.map((item) => (item.id === t.id ? t : item)),
        )
      : '',
    pos ? '交接任务　' + pos.step.code + ' · ' + pos.step.priority : '',
    pos ? '' : t.project,
    t.title,
    '状态　' + t.status,
    '最近进展　' + (t.note || '未记录'),
    evidenceText(t.evidence),
    t.intent && '意图　' + t.intent,
    t.question && '待定问题　' + t.question,
    t.reference && '资料　' + t.reference,
    '下一步　' + (t.next || '待确认'),
    t.modules.length ? '相关模块　' + t.modules.join('、') : '',
    blocked(t).length
      ? '尚需完成　' +
        blocked(t)
          .map((x) => task(x)?.title)
          .join('、')
      : '',
    t.demo ? '（PlanBuoy 示例任务）' : '',
  ]
    .filter(Boolean)
    .join('\n')
  return text
}
async function handoff(t: Task) {
  try {
    const text = native ? await window.wails.Call.ByName('main.Store.Handoff', t.id, t.date)
      : [t.id + ' · 版本 ' + t.date + ' · ' + roleFor(t), summary(t),
          t.document && [t.document.location,t.document.section,t.document.state].join(' · ')].filter(Boolean).join('\n')
    await copy(text)
    message('已复制交接摘要，可以粘贴到新会话')
  } catch {
    message('复制失败，请核对任务版本和剪贴板')
  }
}
function updateLink(from: string, to: string) {
  const list = s.links[current.value] || []
  const index = list.findIndex((e) => e[0] === from && e[1] === to)
  change(
    () => {
      s.links[current.value] = index === -1 ? [...list, [from, to]] : list.filter((_, i) => i !== index)
    },
    index === -1 ? '已添加模块连线' : '已移除模块连线',
  )
}
function keydown(e: KeyboardEvent) {
  if (closing || e.isComposing || e.keyCode === 229) return
  if (!modal.value && !e.metaKey && !e.ctrlKey && !e.altKey && !(e.target as Element)?.closest?.('input,textarea,select,[contenteditable]')) {
    if (e.key==='[') { collapse.value=!collapse.value; return }
    if (/^[1-5]$/.test(e.key)) {
      e.preventDefault()
      if(e.key==='5') open('settings')
      else navigate([6,1,7,4][Number(e.key)-1])
      return
    }
  }
  if (!modal.value && e.altKey && e.key === 'ArrowLeft' && !(e.target as Element)?.closest?.('input,textarea,select')) {
    e.preventDefault()
    back()
    return
  }
  if ((e.target as Element)?.closest?.('.continuity input, .continuity textarea, header select')) return
  if (e.key === 'Escape' && showTheme.value) {
    showTheme.value = false
    return
  }
  if (e.key === 'Escape' && showFilters.value) {
    showFilters.value = false
    return
  }
  if (!modal.value && page.value === 0 && !e.altKey && !e.isComposing && !showFilters.value && !showTheme.value) {
    if (!e.metaKey && !e.ctrlKey && ['Home', 'End'].includes(e.key)) {
      e.preventDefault()
      move(e.key === 'End' ? rows.value.length : -rows.value.length)
      return
    }
    if (!e.metaKey && !e.ctrlKey && ['j', 'k', 'ArrowUp', 'ArrowDown'].includes(e.key)) {
      e.preventDefault()
      move(['j', 'ArrowDown'].includes(e.key) ? 1 : -1)
      return
    }
    if (e.key === 'Enter' && chosen.value && (e.metaKey || e.ctrlKey)) {
      e.preventDefault()
      handoff(chosen.value)
      return
    }
    if (
      e.key === 'Enter' &&
      chosen.value &&
      !document.activeElement?.closest('.reading summary') &&
      (!(document.activeElement instanceof HTMLButtonElement) || document.activeElement.closest('.taskrow'))
    ) {
      e.preventDefault()
      edit(chosen.value)
      return
    }
  }
  if (e.key === 'Escape') {
    close()
    return
  }
  if (!(e.metaKey || e.ctrlKey)) return
  if (e.key === 'Enter' && modal.value === 'edit') {
    e.preventDefault()
    save()
    return
  }
  if (modal.value) return
  if (['k', 'n'].includes(e.key.toLowerCase())) {
    e.preventDefault()
    if (e.key.toLowerCase() === 'n') quickCapture()
    else open('search')
  }
}
async function cliGuide() {
  try {
    const path: string = await window.wails.Call.ByName('main.Store.CLIPath')
    const quoted = "'" + path.replaceAll("'", "'\\''") + "'"
    await copy(
      [
        '只处理已明确授权的工程。使用接入端提供的稳定工程键，不推断授权，不记录对话原文。没有工程键时先停止。',
        quoted + ' resume --key KEY',
        '仅在确认新工程或另开独立任务时，用稳定会话键创建。原会话恢复用 resume --key KEY --session SESSION，临时插单另加 --interrupt SIDE，返回原讨论时去掉插单参数。',
        quoted + ' start --key KEY --project PROJECT --session SESSION --title TITLE --agent Codex',
        '使用上次读取的 task 与 version，保留相同的定位参数。由接入端处理编号、版本和 shell 引用，冲突时先读回核对。',
        quoted + ' report --key KEY --session SESSION --task TASK --version VERSION --agent Codex --status 进行中 --note 摘要 --next 下一步',
        '改动代码请加 --module "模块" --revision "代码版本"。验证通过后再加 --environment "模拟或实机等环境" --proof "通过依据"。复验使用相同的模块与环境。失败写在 note，保留待复验状态。',
        '状态可选进行中、等我确认、已阻塞。汇报成功后保留返回的新 version。如果被拒绝，先核查差异，不要直接覆盖。不要在记录中写入密钥、令牌或个人隐私。',
      ].join('\n'),
    )
    message('已复制接入说明，粘贴给智能体即可')
  } catch {
    message('复制失败，请核对任务版本和剪贴板')
  }
}

// Never replace an optimistic local change while Save is in flight.
let refreshPending = false
let refreshing = false
async function syncWorkspace() {
  if (!native) return
  refreshPending = true
  if (!ready.value || busy.value || refreshing) return
  refreshing = true
  try {
    while (refreshPending && !busy.value) {
      refreshPending = false
      const changed = await refreshCommitted(() => !busy.value)
      if (changed === undefined) refreshPending = true
    }
  } catch (e) {
    message('未能刷新进度，请重新聚焦工作台重试')
    console.error(e)
  } finally {
    refreshing = false
  }
}

let editorQueue = Promise.resolve()
watch(
  () => modal.value === 'document' ? docID.value : modal.value === 'assign' ? assigning.value?.id || '' : modal.value === 'source' ? source.value.task : modal.value === 'edit' ? draft.value?.id || '' : '',
  (id) => {
    if (native) editorQueue = editorQueue.then(() => editing(id)).catch(console.error)
  },
  { flush: 'sync' },
)

const generation = Number(new URLSearchParams(location.search).get('desk'))
let closing = false
let composing = false
function hasEdits() {
  return (modal.value === 'document' && docDirty.value) ||
    (modal.value === 'rename' && renameDraft.value.value !== renameDraft.value.oldName) ||
    (modal.value === 'diagram' && diagramText.value !== diagramOriginalText) ||
    (modal.value === 'plan' && planChanged()) ||
    (modal.value === 'project' && !!(name.value || intake.value.summary || intake.value.source || intake.value.main || intake.value.next)) ||
    (modal.value === 'assign' && !!destination.value) ||
    (modal.value === 'source' && sourceDirty()) ||
    (modal.value === 'edit' && (dirty.value || !!newMod.value || (create.value && !!(
      draft.value?.title || draft.value?.next || draft.value?.note || draft.value?.reference ||
      draft.value?.intent || draft.value?.question || draft.value?.agent !== '我' || draft.value?.modules.length || draft.value?.deps.length))))
}
async function prepareClose(id: number) {
  if (id !== generation || closing) return
  closing = true
  const root = document.querySelector<HTMLElement>('.app')!
  let problem = ''
  if (busy.value) problem = '正在保存，已取消关闭。请保存完成后重试'
  else if (composing || hasEdits() || interruption.value)
    problem = '已取消关闭，请先保存或明确放弃还没提交的文字'
  else {
    root.inert = true
    try {
      await nextTick()
      await editorQueue
      await flushLocal()
    } catch {
      problem = '草稿未能写入，已取消关闭。请复制备份或重试'
    }
  }
  try {
    await window.wails.Call.ByName('main.Desktop.FinishClose', generation, !problem)
  } catch {
    problem = '未能确认关闭，文字已保留，请重试'
  }
  if (problem) {
    root.inert = false
    closing = false
    message(problem)
  }
}

function trayRoute({ kind, value }: { kind: string; value: string }) {
  if (kind === 'restore' || closing) return
  if (busy.value || hasEdits() || composing || interruption.value) {
    message('请先保存或取消当前编辑')
    return
  }
  if (kind === 'capture') return quickCapture()
  if (kind === 'search') return open('search')
  if (kind === 'home' || kind === 'open' || (kind === 'task' && !value)) return go(6)
  if (kind === 'route') return toRoute(value)
  if (kind === 'settings') {
    open('settings')
    return
  }
  if (kind === 'status') {
    go(0)
    fromPanel.value = true
    filter.value = value
    return
  }
  const target = task(value)
  if (!target) return message('任务已变更，请重新打开菜单栏')
  showTask(target)
  nextTick(() => peek.value?.scrollTo(0, 0))
}
onMounted(async () => {
  try {
    await load()
    ready.value = true
    // Browsing history is only used by the explicit task-list entry.
    if (native) lastViewed.value = await readLocal('').catch(() => '')
    trackBrowse = true
    if (native) {
      window.wails.Events.On('workspace-changed', syncWorkspace)
      window.addEventListener('focus', syncWorkspace)
      await editing('')
      window.wails.Events.On('prepare-close', (e: { data: number }) => prepareClose(e.data))
      window.wails.Events.On('cancel-close', () => {
        closing = false
        document.querySelector<HTMLElement>('.app')!.inert = false
      })
      window.wails.Events.On('tray-route', (e: { data: { kind: string; value: string } }) => trayRoute(e.data))
      document.addEventListener('compositionstart', () => (composing = true))
      document.addEventListener('compositionend', () => (composing = false))
      const initial = await window.wails.Call.ByName('main.Desktop.Ready', generation)
      await syncWorkspace()
      rendered.value = true
      trayRoute(initial)
      await nextTick()
      document.documentElement.dataset.deskReady = String(generation)
    } else rendered.value = true
    window.addEventListener('focus', () => (clock.value = Date.now()))
    document.addEventListener('click', (e) => {
      if (!(e.target as Element).closest('.filters')) showFilters.value = false
      if (!(e.target as Element).closest('.themePicker')) showTheme.value = false
    })

    document.addEventListener('keydown', keydown)
  } catch (e) {
    fatal.value = String(e)
  }
})
</script>
<template>
  <div class="app" :class="{ dark, compact: collapse }">
    <div v-if="fatal" class="fatal">未能打开本地工作区<br />{{ fatal }}</div>
    <template v-else-if="rendered">
      <aside class="sidebar">
        <div class="handle">
          <button title="切换侧栏" @click="collapse = !collapse"><PanelLeft /></button>
        </div>
        <button class="brand" title="返回我的工作" @click="go(6)">
          <strong>PlanBuoy</strong>
        </button>
        <button class="navSearch" title="搜索任务" @click="open('search')">
          <Search /><span>搜索任务</span><kbd>⌘ K</kbd>
        </button>
        <nav>
          <button
            v-for="i in [6, 1, 7, 4, 0]"
            :key="i"
            :class="{ selected: (page === i && !project) || (i===7 && !!project) }"
            @click="navigate(i)"
            :title="pages[i]"
          >
            <component :is="icons[i]" /><span>{{ pages[i] }}</span
            ><em v-if="i === 1">{{ index.pending.get('') || '' }}</em>
          </button>
        </nav>
        <div class="sideTitle">
          项目
        </div>
        <nav class="projects">
          <button
            v-for="p of s.projects"
            :title="p"
            :key="p"
            :class="{ selected: project === p }"
            @click="go(8, p)"
          >
            <Box /><span :class="{ namedProject: displayProject(p)!==p }">{{ displayProject(p) }}</span
            ><em>{{ index.pending.get(p) || 0 }}</em>
          </button>
        </nav>
        <div class="local"><HardDrive /><span>{{ native ? '0.9.2 隔离预览' : '本地工作区' }}</span><i></i></div>
        <div class="foot">
          <button @click="open('settings')" title="偏好设置"><Settings2 /><span>偏好设置</span></button>
          <div class="themePicker">
            <button
              :title="'外观 · ' + themeInfo.title"
              aria-label="切换主题"
              :aria-expanded="showTheme"
              @click="showTheme = !showTheme"
            >
              <component :is="themeInfo.icon" />
            </button>
            <div class="filterMenu" v-if="showTheme">
              <button v-for="t of themes" :aria-pressed="s.theme === t.value" @click="themeSet(t.value)">
                <component :is="t.icon" />{{ t.title }}<Check v-if="t.value === s.theme" />
              </button>
            </div>
          </div>
        </div>
      </aside>
      <main>
        <header>
          <div class="crumb">
            <button v-if="collapse" @click="collapse = false"><PanelLeft /></button>
            <button title="返回上一页" :disabled="!trail.length" @click="back"><ArrowLeft /></button>
            <template v-if="project">
              <button @click="go(7)"><Folders />我的项目</button><ChevronRight />
              <select aria-label="切换项目" :title="project" :value="project" @change="go(8, ($event.target as HTMLSelectElement).value)">
                <option v-for="p of s.projects" :key="p" :value="p" :title="p">{{ displayProject(p) }}</option>
              </select>
            </template>
            <template v-else>
              <component :is="icons[page]" /><b>{{ pages[page] }}</b>
              <template v-if="page === 0 && chosen"><ChevronRight /><span>{{ displayProject(chosen.project) || '收集箱' }}</span></template>
            </template>
          </div>
          <div class="tools">
            <button class="focusBtn" v-if="page !== 6 && focus && (page > 0 || project || chosen?.id !== s.focus)" @click="locateMain">
              <RotateCcw />回到主线
            </button>
            <button :class="page === 6 ? 'add' : 'plain'" title="手动记录 (⌘ N)" aria-label="手动记录" @click="quickCapture()">
              <Plus /><template v-if="page === 6">快速记录 <kbd>⌘ N</kbd></template>
            </button>
          </div>
        </header>
        <div class="projectTabs" v-if="project" :data-project="project">
          <button v-for="tab in projectTabs" :key="tab.id" :data-tab="tab.id"
            :aria-current="page===tab.page || (tab.page===2 && page===3) ? 'page' : undefined" @click="projectTab(tab.page)">
            <component :is="tab.icon" />{{ tab.title }}
          </button>
        </div>
        <ProjectHub v-if="[7,8,9].includes(page)" :key="page+project" :page="page" :project="project" :tasks="projectTasks"
          :plans="projectPlans" :plan="displayPlan" @go="go" @intake="beginProject" @task="viewProjectTask" @source="editSource" @document="openDocument"
          @route="toRoute" @edit="edit(undefined,project)" @switch-main="switchMain" @lens="setLens" />
        <WorkHome
          v-else-if="page === 6"
          :busy="busy"
          :ago="timeAgo"
          @view="showTask" @document="openDocument"
          @back="continueWork('return','',$event)"
          @resume="continueWork('return-main', '', $event)"
          @waiting="waitingQueue"
          @tasks="go(0)"
          @capture="edit()"
          @route="toRoute"
          @overview="go(8,$event)"
        />
        <InboxPage v-else-if="page===1" :busy="busy" @view="viewProjectTask" @assign="assign"
          @capture="edit(undefined,'')" @now="continueWork('now','',$event)" />
        <div v-else-if="page === 0" class="studio">
          <section class="queue">
            <div class="qhead">
              <h1>
                {{ displayProject(project) || '任务列表' }}<em>{{ rows.length }}</em>
              </h1>
              <div class="filters">
                <button class="filterBtn" @click="showFilters = !showFilters" aria-label="筛选任务">
                  <SlidersHorizontal />{{ filter }}<ChevronDown />
                </button>
                <div class="filterMenu" v-if="showFilters">
                  <button v-for="opt in filters" @click="applyFilter(opt)">
                    <Check v-if="opt === filter" />{{ opt }}<em>{{ filterCounts.get(opt) || 0 }}</em>
                  </button>
                </div>
              </div>
            </div>
            <div class="scrollQueue" ref="panel" :data-total="rows.length" @scroll="measureQueue">
              <div v-for="g in visibleGroups" :key="g.title" class="group">
                <div class="grouphead">
                  <Pin v-if="g.title === '个人主线'" /><span
                    v-else
                    class="dot"
                    :class="'c' + statuses.indexOf(g.title as Status)"
                  ></span
                  >{{ g.title }}<em v-if="g.title !== '个人主线'">{{ g.list.length }}</em>
                </div>
                <div :style="{ paddingTop: g.before + 'px', paddingBottom: g.after + 'px' }" class="groupRows">
                  <button
                    v-for="t in g.visible"
                    :data-task-id="t.id"
                    class="taskrow"
                    :class="{ picked: chosen?.id === t.id }"
                    :key="t.id"
                    @click="selection = t.id"
                    @dblclick="edit(t)"
                    :aria-pressed="chosen?.id === t.id"
                  >
                    <div class="taskline">
                      <component :is="statusIcons[status(t)]" :class="'c' + status(t)" /><b>{{ t.title }}</b>
                    </div>
                    <div class="metaline">
                      <span>{{ displayProject(t.project) || '收集箱' }}</span
                      ><i></i><Agent :name="t.agent" />{{ t.agent }}<time>{{ timeAgo(t.date) }}</time>
                    </div>
                  </button>
                </div>
              </div>
              <div class="empty" v-if="!rows.length">
                <Inbox />
                <h3>这里暂时没有任务</h3>

              </div>
            </div>
            <div class="queuebottom"><kbd>↑</kbd><kbd>↓</kbd> 切换任务 <span></span><kbd>↵</kbd> 编辑</div>
          </section>
          <section v-if="chosen" class="reading" :data-desk-task="chosen.id" ref="peek" :key="chosen.id">
            <div class="topmeta">
              <button
                v-if="position"
                class="routeShortcut"
                :title="position.plan.title + ' · ' + chosen.id"
                @click="toRoute(position.plan.id, position.step.code)"
              >
                <Route /><span>{{ position.plan.title }}</span> / {{ position.step.code }} · {{ position.step.priority
                }}<ArrowUpRight />
              </button>
              <template v-else
                ><Box /><span>{{ displayProject(chosen.project) || '收集箱' }}</span
                ><code>{{ chosen.id }}</code></template
              >
              <small v-if="chosen.demo">示例</small>
              <div class="metaTools">
                <button data-action="handoff" title="复制交接摘要 (⌘ ↵)" @click="handoff(chosen)"><Copy />复制交接</button>
                <button
                  :title="chosen.id === s.focus ? '个人主线' : '设为个人主线'"
                  :class="{ pinned: chosen.id === s.focus }"
                  @click="
                    chosen.id === s.focus
                      ? message('这是当前主线')
                      : change(() => {
                          const target = chosen!
                          pin(target)
                          record(target, '设为主线')
                        }, '已设为主线')
                  "
                >
                  <Pin />
                </button>
                <button title="编辑任务" @click="edit(chosen)"><SquarePen /></button>
              </div>
            </div>
            <h2>{{ chosen.title }}</h2>
            <div class="facts">
              <span :class="'badge c' + status(chosen)">
                <component :is="statusIcons[status(chosen)]" />{{ chosen.status }}
              </span>
              <span class="taskRole">{{ position ? chosen.id + ' · ' : '' }}{{ roleFor(chosen) }}</span>
              <span class="agent"><Agent :name="chosen.agent" />{{ chosen.agent }}</span>
              <span :title="when(chosen.date)">{{ timeAgo(chosen.date) }}更新</span>
            </div>
            <TaskBrief
              :key="chosen.date"
              :task="chosen"
              :planned="!!position"
              :prerequisites="blocked(chosen).map((id) => task(id)?.title || id)"
              :busy="busy"
              @edit="editDetail"
              @complete="completeDetail"
              @dependencies="go(3, chosen.project, chosen.id)"
            />
            <button v-if="chosen.document" data-action="document" class="docLine" @click="openDocument(chosen)">
              <Files /><span :title="chosen.document.location">{{ chosen.document.section }} · {{ chosen.document.location }}</span>
              <small v-if="chosen.document" :data-document-state="chosen.document.state">{{ chosen.document.state }}</small>
              <ChevronRight />
            </button>
            <button v-for="link in chosenLinks" :key="link.lens+link.path" class="docLine" data-action="locate-node" :title="link.label" :data-automatic="link.automatic"
              :data-node="link.path" :data-lens="link.lens" @click="locateNode(chosen,link.lens,link.path)">
              <Network /><span>{{ link.lens==='product'?'产品全景':'业务流程' }} · {{ link.label }}</span><ChevronRight />
            </button>
            <Continuity v-if="native" v-model="interruption" :task="chosen" :busy="busy" @act="continueWork" @view="showTask" />
            <div class="disclosures">
              <details v-if="chosen.evidence?.length" class="versions">
                <summary>
                  <CircleCheck />版本与验证<small>{{ chosen.evidence.length }} 条记录</small><ChevronRight />
                </summary>
                <EvidenceList :history="chosen.evidence" />
              </details>
              <details class="progress" @toggle="toggleDetails($event, 'history')">
                <summary><History />进展历史<ChevronRight /></summary>
                <div v-if="historyOpen" class="trail">
                  <div v-if="chosen.next" class="fullNext">
                    <b>下一步原文</b>
                    <p>{{ chosen.next }}</p>
                  </div>
                  <div v-for="(event, index) of history" :key="index" class="event">
                    <div class="symbol"><Agent :name="event.agent.split(' · ')[0]" /></div>
                    <div>
                      <b>{{ event.agent }}</b
                      ><time :title="when(event.time)">{{ timeAgo(event.time) }}</time>
                      <p>{{ event.details }}</p>
                    </div>
                  </div>
                  <button class="plain" @click="go(4)">全部工作记录<ArrowUpRight /></button>
                </div>
              </details>
              <details v-if="chosen.project" class="connections" @toggle="toggleDetails($event, 'connections')">
                <summary><Waypoints />关联关系<ChevronRight /></summary>
                <template v-if="connectionsOpen">
                  <button v-if="!chosen.document" data-action="document" class="docLine" @click="openDocument(chosen)"><Files />关联任务文档</button>
                  <div class="sectionhead">
                    <h3>关联模块</h3>
                    <button @click="go(2, chosen.project, chosen.modules[0])">项目架构<ArrowUpRight /></button>
                  </div>
                  <div class="mapline" v-if="chosen.modules.length">
                    <template v-for="(m, i) in chosen.modules">
                      <span class="join" v-if="i"></span><button :data-module-slot="(s.modules[chosen.project]?.indexOf(m) ?? -1) % 3" @click="go(2, chosen.project, m)"><Box />{{ m }}</button>
                    </template>
                  </div>
                  <button class="plain" v-else @click="edit(chosen)"><Plus />关联模块</button>
                  <button class="prereq" @click="go(3, chosen.project, chosen.id)">
                    <GitFork />任务依赖
                    <span v-if="chosen.deps.length" :class="{ ok: !blocked(chosen).length }"
                      >{{ chosen.deps.length - blocked(chosen).length }} / {{ chosen.deps.length }} 前置已完成</span
                    ><span v-else>无前置任务</span><ChevronRight />
                  </button>
                  <div class="projectBar">
                    <span>项目进度</span>
                    <div class="bars" :title="relatedDone + ' / ' + related.length + ' 项完成'">
                      <i
                        v-for="i in Math.min(related.length, 40)"
                        :class="{
                          filled: i <= Math.round((relatedDone / related.length) * Math.min(related.length, 40)),
                        }"
                      ></i>
                    </div>
                    <small>{{ relatedDone }} / {{ related.length }} 已完成</small>
                  </div>
                  <div class="detailId">任务编号　{{ chosen.id }}</div>
                </template>
              </details>
              <details v-else><summary><Waypoints />关联关系</summary>
                <button v-if="!chosen.document" data-action="document" class="docLine" @click="openDocument(chosen)"><Files />关联任务文档</button>
                <button class="prereq" @click="edit(chosen)"><Box />移入项目<ChevronRight /></button></details>
            </div>
          </section>
          <section v-else class="quiet">
            <h2>{{ filter === '未完成' ? '没有未完成的任务' : '没有符合条件的任务' }}</h2>
            <p>{{ filter === '未完成' ? '新的工作进展会显示在这里。' : '换个筛选条件看看。' }}</p>
            <button v-if="focus" class="ghost" @click="locateMain"><RotateCcw />回到主线</button>
          </section>
        </div>
        <div v-else-if="page===5 && !plan" class="noRoad empty">
          <Route /><h2>{{ displayProject(project) }} 尚无开发路线</h2>
          <p>未关联的步骤会显示为待核实。</p>
          <button class="primary" @click="editPlan()"><Plus />导入计划</button>
        </div>
        <Roadmap
          v-else-if="page === 5 && displayPlan"
          :plan="displayPlan"
          :key="routeVisit"
          :initial="graphSelect"
          :when="when"
          @plan="editPlan"
          @switch="toRoute"
          @edit="editStep"
          @copy="copyRequest"
          @handoff="handoff"
          @task="viewProjectTask"
        />
        <Atlas v-else-if="page===2 || page===3" ref="atlas" :key="visit" :project="current" :items="projectTasks"
          :busy="busy" :initial="graphSelect" :initial-task="selection" :lens="lens" :model="model" @lens="setLens" @edit="edit($event,current)"
          @view="viewProjectTask" @rename="beginRename" @bind="bindNode" @document="openDocument" @link="updateLink" @diagram="editDiagram" @move="saveDiagram" />
        <section class="content workLog" v-else>
          <div class="heading">
            <h1>工作记录</h1>
            <div class="segments">
              <button :aria-pressed="!pendingOnly" @click="pendingOnly=false">全部</button>
              <button data-action="pending" :aria-pressed="pendingOnly" @click="pendingOnly=true">仍待确认</button>
            </div>
            <select aria-label="记录所属项目" v-model="logProject">
              <option value="">全部项目</option>
              <option v-for="p of s.projects" :key="p" :value="p" :title="p">{{ displayProject(p) }}</option>
            </select>
          </div>
          <template v-if="logs.length">
            <button class="history" v-for="l of logs" :data-task-id="l.id" @click="task(l.id) ? viewProjectTask(task(l.id)!) : message('任务已删除')">
              <span>{{ when(l.date) }}</span
              ><i></i>
              <div>
                <b>{{ l.title || task(l.id)?.title || l.id }}</b
                ><small>{{ displayProject(l.project ?? task(l.id)?.project ?? '已移除') || '收集箱' }} · {{ l.action }} {{ task(l.id)?.demo ? '· 示例' : '' }}</small>
                <p v-if="l.note">{{ l.note }}</p>
                <p v-if="l.next">下一步　{{ l.next }}</p>
              </div>
            </button>
          </template>
          <p v-else class="empty">{{ pendingOnly ? '没有仍待确认的记录' : '暂无工作记录。' }}</p>
        </section>
      </main>
      <div v-if="modal" class="shade" @click.self="close()">
        <section class="modal" role="dialog" aria-modal="true" :class="{ drawer: modal === 'edit' && !create, diagramDialog: modal === 'diagram' }">
          <div class="mhead">
            <strong>{{
              modal === 'plan'
                ? planForm.id
                  ? '编辑路线'
                  : '导入计划'
                : modal === 'edit' && routeDraft
                  ? '记录断点 · ' + routeDraft.step.code + ' · ' + routeDraft.step.priority
                  : modal === 'edit'
                    ? create
                      ? '记录任务'
                      : '任务详情'
                    : modal === 'search'
                      ? '搜索任务'
                      : modal === 'project'
                        ? (intake.existing ? '接入已有项目' : '新建项目')
                        : modal==='rename' ? '节点改名' : modal==='assign' ? '整理收集箱' : modal === 'document' ? '任务文档' : modal === 'source' ? '关联资料' : modal==='diagram' ? (lens==='product'?'产品全景':'业务流程') : '偏好设置'
            }}</strong
            ><small v-if="modal === 'edit' && draft?.demo">示例数据</small
            ><button @click="close()" title="关闭"><X /></button>
          </div>
          <form v-if="modal==='assign'" class="body assignForm" @submit.prevent="moveInbox">
            <h3>{{ assigning?.title }}</h3>
            <label>整理到<select v-model="destination"><option value="">个人待办</option><option v-for="p in s.projects" :key="p" :value="p" :title="p">{{ displayProject(p) }}</option></select></label>
            <p>只整理归属，保留状态、当前关注和个人主线。</p>
            <button type="submit" class="primary" :disabled="busy">{{ destination?'移入项目':'加入个人待办' }}</button>
          </form>
          <div class="body preferences" v-if="modal === 'settings'">
            <h3>外观与记录</h3>
            <p>Mac 隔离预览 0.9.2 · 独立本机工作区。默认允许本机 CLI 接入。</p>
            <div class="themes">
              <button
                v-for="t of themes"
                :class="'t-' + t.value"
                :aria-pressed="s.theme === t.value"
                @click="themeSet(t.value)"
              >
                <div class="thumb"><i></i><i></i><i></i></div>
                <span><component :is="t.icon" />{{ t.title }}</span>
              </button>
            </div>
            <div class="line">个人快速记录默认存入
              <div class="segments">
                <button :aria-pressed="!s.quickTodo" @click="change(()=>s.quickTodo=false)">收集箱</button>
                <button :aria-pressed="!!s.quickTodo" @click="change(()=>s.quickTodo=true)">我的待办</button>
              </div>
            </div>
            <h3>智能体接入</h3>
            <button
              class="line"
              v-if="native"
              :aria-pressed="!!s.allowCLI"
              @click="change(() => (s.allowCLI = !s.allowCLI))"
            >
              <Route />允许本机 CLI 读写主线<span style="margin-left: auto">{{
                s.allowCLI ? '已开启' : '已关闭'
              }}</span>
            </button>
            <small v-if="native">开启后，本机同一用户的程序可读取主线交接摘要和汇报进度。完成须由你确认。</small>
            <button class="line" v-if="native && s.allowCLI" :aria-pressed="!!s.allowTasks"
              @click="change(() => (s.allowTasks = !s.allowTasks))">
              <Layers />允许按任务接入<span style="margin-left:auto">{{ s.allowTasks ? '已开启' : '已关闭' }}</span>
            </button>
            <small v-if="native && s.allowCLI">允许本机程序按工程键创建项目和任务、读取交接与待确认清单、汇报进度。私有草稿除外。</small>
            <button class="line" v-if="native && s.allowCLI" @click="cliGuide"><Copy />复制智能体接入说明</button>
            <h3>键盘操作</h3>
            <div class="line">切换主导航<kbd>1 – 5</kbd></div>
            <div class="line">折叠或展开侧栏<kbd>[</kbd></div>
            <div class="line">返回上一页<kbd>⌥ ←</kbd></div>
            <div class="line">关闭弹层或取消<kbd>Esc</kbd></div>
            <div class="line">菜单栏速览<kbd>⌘ ⇧ J</kbd></div>
            <div class="line"><SquarePen />快速记录<kbd>⌘ N</kbd></div>
            <div class="line"><Search />搜索任务<kbd>⌘ K</kbd></div>
            <p>关窗后释放工作台，可从菜单栏或程序坞重新打开。按 ⌘ Q 完全退出。</p>
          </div>
          <form v-if="modal === 'plan'" class="body" @submit.prevent="savePlan">
            <label
              >所属项目<select v-model="planForm.project" :disabled="!!planForm.id || !!project">
                <option v-for="p in s.projects" :key="p" :value="p" :title="p">{{ displayProject(p) }}</option>
              </select></label
            >
            <label
              >计划名称<input
                ref="input"
                v-model="planForm.title"
                placeholder="例如 首期商品刊登"
                maxlength="80"
                required
            /></label>
            <label
              >验收目标<input v-model="planForm.goal" placeholder="怎样才算完成？" maxlength="180" required
            /></label>
            <label
              >阶段与任务<textarea
                v-model="planForm.source"
                rows="7"
                required
                :placeholder="'B 选款与加工草稿\nB1 选款与类目确认 P0\nB2 云端保存与恢复 P0\nC 属性与定价'"
              ></textarea>
            </label>
            <small
              >每行一项。支持粘贴「顺序 | 开发内容 | 优先级」三列 Markdown 表格。保留原顺序，不自动判定进度。</small
            >
            <p v-if="planError" role="alert" class="c3">{{ planError }}</p>
            <div class="bottom"><button type="submit" class="primary" :disabled="busy">保存路线</button></div>
          </form>
          <form v-if="modal==='rename'" class="body" @submit.prevent="saveRename">
            <label>新名称
              <input ref="input" data-action="rename-input" v-model="renameDraft.value" required maxlength="48"
                :disabled="busy" @input="renameError=''" />
            </label>
            <small>{{ renameDraft.automatic ? '仅修改全景显示名，沿用原能力的任务和资料。' : '同步更新子节点路径，保留关联任务、原文定位和手调位置。' }}</small>
            <p v-if="renameError" role="alert">{{ renameError }}</p>
            <div class="bottom">
              <button type="button" data-action="cancel-rename" :disabled="busy" @click="close(true)">取消</button>
              <button type="submit" data-action="save-rename" class="primary"
                :disabled="busy || !renameDraft.value.trim() || renameDraft.value.trim()===renameDraft.oldName">保存名称</button>
            </div>
          </form>
          <form v-if="modal==='diagram'" class="body diagramForm" @submit.prevent="saveDiagram()">
            <div class="diagramTools">
              <strong>{{ displayProject(project) }}</strong>
              <button type="button" data-action="copy-request" @click="copyStructureRequest"><Copy />复制整理请求</button>
              <button type="button" :disabled="!!diagramText" @click="diagramText=exampleText">填入演示示例</button>
            </div>
            <label>结构 · 每行 2–8 项，用 {{ lens==='product'?' > ':' → ' }} 分隔，每项最多 48 字
              <textarea v-model="diagramText" rows="5" :placeholder="exampleText" :aria-invalid="!!diagramReview.error" />
            </label>
            <p v-if="diagramReview.error" role="alert">{{ diagramReview.error }}</p>
            <template v-else-if="diagramReview.result">
              <div class="diagramPreview">
                <Structure v-if="diagramReview.result.model.text" :model="diagramReview.result.model"
                  :project="project" :process="lens==='process'" :scale="1" busy readonly />
                <p v-else>{{ model.text?'保存后将清空本视图的结构与位置':'粘贴路径后在这里预览' }}</p>
              </div>
              <div class="diagramDiff" aria-live="polite">
                <strong v-if="!diagramReview.result.changed">结构未变化</strong>
                <template v-else>
                  <strong>新增 {{ diagramReview.result.added.length }} 条 · 移除 {{ diagramReview.result.removed.length }} 条</strong>
                  <div v-for="line in diagramReview.result.added" :key="'+'+line" data-change="added">＋ 新增　{{ line }}</div>
                  <div v-for="line in diagramReview.result.removed" :key="'-'+line" data-change="removed">− 移除　{{ line }}</div>
                </template>
              </div>
              <div v-if="needsRemoval" class="lostLinks" role="alert">
                <strong>以下节点将移除，相关任务链接、原文定位和手调位置将清除。</strong>
                <p>只想改名？请取消编辑，在图上选中原节点，使用「改名」保留关联。</p>
                <p v-for="path in diagramReview.result.removedMetadata" :key="path">{{ pathLabel(path,lens==='process') }}</p>
                <p v-for="[path,ids] in diagramReview.result.lost" :key="path">
                  {{ pathLabel(path,lens==='process') }} · {{ ids.map(id=>task(id)?.title || '任务已失联').join('、') }}
                </p>
                <label><input v-model="confirmUnlink" type="checkbox" data-action="confirm-unlink" />确认移除上述节点和关联，保留任务</label>
              </div>
            </template>
            <div class="diagramTools">
              <small>节点改名请在图上选中节点后操作</small>
              <button type="button" data-action="cancel-diagram" @click="close(true)">取消</button>
              <button type="submit" class="primary" :disabled="busy || !diagramReview.result?.changed || (needsRemoval && !confirmUnlink)">{{ diagramText.trim() || !model.text ? '保存结构' : '清空结构' }}</button>
            </div>
          </form>
          <form v-if="modal==='document' && docTask" class="body documentForm" @submit.prevent="updateDocument('save')">
            <b>{{ displayProject(docTask.project) || '收集箱' }} · {{ docTask.id }} · 版本 {{ docVersion }}</b>
            <label v-if="page===9">关联到<select :value="docID" :disabled="busy || docDirty" @change="selectDocument(task(($event.target as HTMLSelectElement).value)!)">
              <option v-for="item of projectTasks" :key="item.id" :value="item.id">{{ item.title }} · {{ item.id }}</option>
            </select></label>
            <h3 v-else>{{ docTask.title }}</h3>
            <label>文档位置<textarea name="location" rows="2" v-model="docPath" :disabled="busy" maxlength="1024" placeholder="本地绝对路径或链接"></textarea></label>
            <label>章节<input name="section" v-model="docSection" :disabled="busy" maxlength="160" placeholder="填写完整标题，省略开头的 #"/></label>
            <p>保存后，位置与章节会进入交接。点击核对只读取这一个本地文件，不访问链接。支持 4 MiB 以内的 UTF-8 Markdown 标题或 TXT 独立行，需唯一匹配。</p>
            <div class="docState" v-if="docTask.document && !docDirty" :data-document-state="docTask.document.state">
              <b>{{ docTask.document.state }}</b>
              <small v-if="docTask.document.checkedAt">{{ new Date(docTask.document.checkedAt).toLocaleString() }}</small>
              <p v-if="docTask.document.state==='不可用'">无法读取或找不到唯一章节。请检查位置、格式和标题后重试。</p>
              <p v-else-if="docTask.document.state==='变化待核实'">文件已变化。请先自行查看原文，确认时将重新读取这篇文档。</p>
              <p v-else>仅记录上次核对结果，不自动检查变化，也不代表任务验收。</p>
            </div>
            <div class="docActions">
              <button v-if="docTask.document && !docDirty" data-action="remove-document" type="button" :disabled="busy" @click="updateDocument('remove')">{{ confirm==='remove'?'确认解除':'解除关联' }}</button>
              <button v-if="docTask.document && !docDirty" data-action="check-document" type="button" class="outline" :disabled="busy" @click="updateDocument('check')">核对这篇资料</button>
              <button v-if="!docDirty && docTask.document?.state==='变化待核实'" type="button" class="primary" data-action="confirm-document" :disabled="busy" @click="updateDocument('confirm')">确认变化</button>
              <button v-if="docDirty || !docTask.document" class="primary" data-action="save-document" :disabled="busy || !docPath.trim() || !docSection.trim()">保存关联</button>
            </div>
          </form>
          <form v-if="modal==='source'" class="body sourceForm" @submit.prevent="saveSource">
            <label>关联到<select :value="source.task" :disabled="sourceDirty()" @change="selectSource(($event.target as HTMLSelectElement).value)">
              <option value="">{{ displayProject(project) }} · 项目来源</option>
              <option v-for="t in projectTasks" :key="t.id" :value="t.id">{{ t.title }} · {{ t.id }}</option>
            </select></label>
            <label v-if="!source.task">项目简介<input v-model="source.summary" maxlength="180" /></label>
            <label>资料引用<textarea v-model="source.reference" maxlength="500" rows="4" placeholder="文档名称、章节、链接或路径"></textarea></label>
            <p>只保存文字，不读取文件。任务引用会进入已授权的交接内容。</p>
            <button type="submit" class="primary" :disabled="busy || !sourceDirty()">保存关联</button>
          </form>
          <form v-if="modal==='project'" class="body intake" @submit.prevent="addProject">
            <p v-if="intake.existing">请手工核对项目与来源。只记录填写的内容，不读取目录，也不调用智能体。</p>
            <label>项目名称<input ref="input" name="project" v-model="name" maxlength="48" required /></label>
            <label>项目简介<input name="summary" v-model="intake.summary" maxlength="180" /></label>
            <template v-if="intake.existing">
              <label>项目来源<input name="source" v-model="intake.source" maxlength="500" placeholder="文档、链接或本地路径" required /></label>
              <label>项目主线<input name="main" v-model="intake.main" maxlength="140" required /></label>
              <label>下一步<input name="next" v-model="intake.next" maxlength="500" required /></label>
              <small>{{ s.focus ? '保留当前个人主线，仅登记此项目的主线。' : '首次接入会将该任务设为个人主线。' }}</small>
            </template>
            <div class="bottom"><button type="submit" class="primary" :disabled="busy || !name.trim()">{{ intake.existing?'确认接入':'创建项目' }}</button></div>
          </form>
          <div class="body" v-if="modal === 'search'" ref="searchBody" @scroll="moreResults" @keydown.end="lastResult">
            <input
              ref="input"
              v-model="query"
              placeholder="搜索标题、进展、模块或智能体"
              @keydown.enter="!$event.isComposing && results.length && edit(results[0])"
            />
            <div class="empty" v-if="!results.length">没有匹配的任务</div>
            <div v-else role="list" aria-label="搜索结果">
              <div v-for="(t,i) of results.slice(0, searchLimit)" :key="t.id"
                role="listitem" :aria-posinset="i+1" :aria-setsize="results.length">
                <button class="result" @focus="i >= searchLimit - 2 && (searchLimit += searchBatch)" @click="edit(t)">
                  <component :is="statusIcons[status(t)]" :class="'c' + status(t)" />{{ t.title
                  }}<small>{{ displayProject(t.project) || '收集箱' }}</small>
                </button>
              </div>
            </div>
          </div>
          <template v-if="modal === 'edit' && draft">
            <div class="body">
              <input
                ref="input"
                class="titleInput"
                aria-label="任务标题"
                placeholder="记下你要做的事…"
                maxlength="140"
                v-model="draft.title"
                @keydown.enter.stop="submitTitle"
              />
              <button v-if="create && !routeDraft" class="disclose" @click="advanced = !advanced">
                <ChevronDown :class="{ flip: advanced }" />{{ advanced ? '收起详情' : '添加项目、执行者或下一步'
                }}<span>{{ displayProject(draft.project) || '收集箱' }}</span>
              </button>
              <div v-show="advanced" class="extra">
                <div class="fields">
                  <label
                    >归属<select
                      v-model="draft.project"
                      :disabled="!!routeDraft || !!planned(draft)"
                      @change="clearDependencies()"
                    >
                      <option value="">收集箱</option>
                      <option v-for="p in s.projects" :key="p" :value="p" :title="p">{{ displayProject(p) }}</option>
                    </select></label
                  >
                  <label
                    >状态<select v-model="draft.status">
                      <option v-for="st of statuses">{{ st }}</option>
                    </select></label
                  >
                  <label
                    >执行者<input v-model="draft.agent" maxlength="30" list="agents" /><datalist id="agents">
                      <option>我</option>
                      <option>Codex</option>
                      <option>Claude</option>
                      <option>WorkBuddy</option>
                    </datalist></label
                  >
                </div>
                <div class="quick" v-if="!create && !routeDraft">
                  <button
                    class="plain"
                    @click="dirty ? message('请先保存修改，再复制交接') : handoff(task(draft.id)!)"
                  >
                    <Copy />复制交接</button
                  ><button v-if="draft.id !== s.focus" class="plain" @click="save(true)"><Pin />设为个人主线</button
                  ><span v-else class="label"><Compass />个人主线</span>
                </div>
                <label
                  >进展与验收依据<textarea
                    v-model="draft.note"
                    rows="3"
                    placeholder="已做了什么，在哪里验证的？"
                  ></textarea>
                </label>
                <label
                  >下一步<textarea ref="detailNext" v-model="draft.next" rows="2" placeholder="回来时从哪里继续？"></textarea>
                </label>
                <label>意图<input v-model="draft.intent" maxlength="80" placeholder="例如，只讨论" /></label>
                <label>待定问题<input v-model="draft.question" maxlength="500" /></label>
                <label>资料引用<input v-model="draft.reference" maxlength="500" placeholder="文档章节或链接" /></label>
                <EvidenceList :history="draft.evidence" />
                <details class="addEvidence" ref="proofDetails">
                  <summary>记录代码版本与验证</summary>
                  <div class="proofFields">
                    <label
                      >改动模块<input
                        list="proofModules"
                        v-model="proofForm.module"
                        maxlength="60"
                        placeholder="如 任务与断点"
                    /></label>
                    <datalist id="proofModules">
                      <option
                        v-for="m in new Set([
                          ...draft.modules,
                          ...(draft.evidence || []).map((x) => x.module),
                          ...(s.modules[draft.project] || []),
                        ])"
                        :value="m"
                      />
                    </datalist>
                    <label
                      >代码版本<input v-model="proofForm.revision" placeholder="提交号或版本名" maxlength="100"
                    /></label>
                  </div>
                  <label
                    >验证环境<input
                      list="envOptions"
                      v-model="proofForm.environment"
                      maxlength="40"
                      placeholder="仅验证通过后填写"
                  /></label>
                  <datalist id="envOptions">
                    <option
                      v-for="env in new Set([
                        '模拟',
                        '实机',
                        ...(draft.evidence || []).map((x) => x.environment).filter(Boolean),
                      ])"
                      :value="env"
                    />
                  </datalist>
                  <label
                    >通过依据<textarea
                      ref="proofText"
                      v-model="proofForm.proof"
                      rows="2"
                      maxlength="800"
                      placeholder="通过的测试或验收结果"
                    />
                  </label>
                  <small>只填模块和版本记录实现。验证通过后再填环境和依据。复验时请沿用原模块名和环境名。</small>
                </details>
                <p v-if="routeDraft">{{ s.focus ? '保存路线断点，保留个人主线。' : '保存后将此项设为主线。' }}</p>
                <template v-if="draft.project && !routeDraft">
                  <div class="subhead">
                    关联模块<button
                      v-if="!create && draft.modules.length"
                      @click="hasEdits() ? message('请先保存修改，再查看架构') : go(2, draft.project, draft.modules[0])"
                    >
                      查看架构<ArrowUpRight />
                    </button>
                  </div>
                  <div class="chips">
                    <button
                      v-for="m of new Set([...(s.modules[draft.project] || []), ...draft.modules])"
                      @click="toggle(draft.modules, m)"
                      :class="{ on: draft.modules.includes(m) }"
                    >
                      {{ m }}
                    </button>
                  </div>
                  <div class="addmod">
                    <input
                      placeholder="添加模块"
                      maxlength="25"
                      v-model="newMod"
                      @keydown.enter.prevent="!$event.isComposing && addMod()"
                    /><button class="ghost" @click="addMod">关联</button>
                  </div>
                  <div class="subhead">
                    前置任务<button
                      v-if="!create"
                      @click="hasEdits() ? message('请先保存修改，再查看依赖') : go(3, draft.project, draft.id)"
                    >
                      查看依赖<ArrowUpRight />
                    </button>
                  </div>
                  <input type="search" data-testid="dependency-search" aria-label="搜索前置任务"
                    placeholder="搜索本项目编号或标题" v-model="dependencyQuery" />
                  <small v-if="dependencyQuery">匹配 {{ dependencyResults.matches }} 项 · 已选 {{ draft.deps.length }} 项</small>
                  <p v-if="!dependencyResults.matches">没有符合条件的前置任务</p>
                  <button
                    v-for="t in dependencyResults.rows" :key="t.id"
                    class="dependency" :data-id="t.id" :aria-pressed="draft.deps.includes(t.id)"
                    @click="toggle(draft.deps, t.id)"
                  >
                    <span :class="{ on: draft.deps.includes(t.id) }"><Check v-if="draft.deps.includes(t.id)" /></span
                    >{{ t.id }} · {{ t.title }}<small>{{ t.status }}</small>
                  </button>
                  <button v-if="dependencyResults.more" @click="dependencyLimit+=40">显示更多前置任务</button>
                </template>
              </div>
            </div>
            <div class="bottom fixed">
              <button class="delete" v-if="!create" @click="remove(draft)">
                <Trash2 />{{ confirm === draft.id ? '再次点击删除' : '删除' }}</button
              ><button class="ghost" @click="close()">取消</button
              ><button class="primary" :disabled="busy || !draft.title.trim()" @click="save()">
                {{ routeDraft ? (s.focus ? '保存断点' : '保存断点并设为主线') : create ? '记录' : '保存进度' }}<kbd>⌘ ↵</kbd>
              </button>
            </div>
          </template>
        </section>
      </div>
      <div v-if="toast" class="toast">{{ toast }}</div>
    </template>
  </div>
</template>

<style scoped>
.app .projects button .namedProject {
  white-space: normal;
  overflow-wrap: anywhere;
  line-height: 1.25;
  text-align: left;
}
.app:not(.compact) .projects button:has(.namedProject) {
  height: auto;
  min-height: 36px;
  padding-block: 4px;
}
</style>
