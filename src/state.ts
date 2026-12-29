import { type Plan } from './roadmap'
import { markRaw, reactive } from 'vue'
export const statuses = ['待办', '进行中', '等我确认', '已阻塞', '已完成'] as const
export type Status = (typeof statuses)[number]
export type DocumentLink = {
  location: string
  section: string
  state: '未核对' | '已核对' | '变化待核实' | '不可用'
  checkedAt: number
  digest?: string
  pending?: string
}
export type Task = {
  document?: DocumentLink
  organized?: boolean
  question?: string
  reference?: string
  intent?: string
  id: string
  title: string
  project: string
  status: Status
  agent: string
  note: string
  next: string
  modules: string[]
  deps: string[]
  date: number
  evidence?: import('./evidence').Evidence[]
  demo?: boolean
}
export type Log = { project?: string; id: string; title: string; action: string; date: number; note?: string; next?: string }
export type Binding = {project:string; continuation?:{version:number; current:string; stack:{task:string;version:number}[];from?:string;leftVersion?:number}}
type State = {
  engineering?: Record<string,Binding>
  quickTodo?: boolean
  diagrams?: Record<string,import("./structure").Model>
  projectInfo?: Record<string, { summary: string; source: string }>
  allowCLI?: boolean
  allowTasks?: boolean
  sampleStartedAt?: number
  continuity?: { current: string; stack: string[]; projects: Record<string,string> }
  plans: Plan[]
  lastPlan?: string
  links: Record<string, string[][]>
  tasks: Task[]
  focus: string
  logs: Log[]
  projects: string[]
  modules: Record<string, string[]>
  theme: 'system' | 'light' | 'dark'
}
export const state = reactive<State>({
  tasks: [], projects: [], plans: [], logs: [], links: {}, modules: {}, focus: '', theme: 'system',
})
declare global {
  interface Window {
    wails: any
  }
}
export const native = location.protocol === 'wails:'
const call = (method: string, ...args: any[]) => window.wails.Call.ByName('main.Store.' + method, ...args)
// Task lists are committed as a unit. Avoid thousands of per-field Vue
// subscriptions on read. Local edits publish new identities before rendering.
function applySnapshot(data: string) {
  const next = JSON.parse(data)
  if (next.tasks) markRaw(next.tasks)
  Object.assign(state, next)
  return next
}
export function publishEdits() {
  if (native) state.tasks = markRaw(state.tasks.map(t => ({ ...t })))
}
let revision = 0
export async function load() {
  if (native) {
    const runtime = new URL('/wails/runtime.js', location.href).href
    if (!window.wails?.Call) await import(/* @vite-ignore */ runtime)
    const snap = await call('Load')
    revision = snap.version
    if (snap.data) {
      const prev = applySnapshot(snap.data)
      if (!prev.theme) state.theme = 'system'
      delete (state as any).dark
    } else await persist()
  } else if (localStorage.pb) Object.assign(state, JSON.parse(localStorage.pb))
}
// The editor's draft is a separate copy. Only committed snapshots enter state.
export async function refreshCommitted(canApply: () => boolean) {
  const snap = await call('LoadAfter', revision)
  if (snap.version <= revision) return false
  if (!canApply()) return undefined
  applySnapshot(snap.data)
  revision = snap.version
  return true
}
export function editing(id: string) {
  return call('Editing', id)
}
export async function persist() {
  const s = JSON.stringify(state)
  if (native) {
    if (state.engineering) state.engineering = JSON.parse(await window.wails.Call.ByName('main.Desktop.SaveBound',s,revision))
    else await window.wails.Call.ByName('main.Desktop.Save', s, revision)
    revision++
  } else localStorage.pb = s
}
export async function copy(s: string) {
  if (native) {
    if (!(await call('Copy', s))) throw Error('无法写入剪贴板')
  } else await navigator.clipboard.writeText(s)
}

// Keep failed writes outside the reactive workspace. A failed draft must
// survive switching tasks and must never be serialized into an agent reply.
let localQueue = Promise.resolve()
const failed = new Map<string, string>()
export function saveLocal(id: string, text: string): Promise<void> {
  const write = localQueue.then(async () => {
    try {
      await call('SavePrivate', id, text)
      failed.delete(id)
    } catch (e) {
      if (id) failed.set(id, text)
      throw e
    }
  })
  localQueue = write.catch(() => {})
  return write
}
export async function flushLocal() {
  do {
    const pending = localQueue
    await pending
    if (pending === localQueue) break
  } while (true)
  for (const [id, text] of failed) {
    await saveLocal(id, text)
  }
}
export async function readLocal(id: string): Promise<string> {
  await localQueue
  return failed.get(id) ?? call('Private', id)
}
export async function continueTask(op: string, id: string, title: string) {
  const snap = await window.wails.Call.ByName('main.Desktop.Continue', op, id, title, revision)
  applySnapshot(snap.data)
  revision = snap.version
}
