import { markRaw, reactive } from 'vue'
import type { State } from '../shared/models'
export { statuses, type Task, type DocumentLink, type Status, type Log, type Binding } from '../shared/models'
import { native, desktop, connect } from '../services/desktop'
export const state = reactive<State>({
  tasks: [],
  projects: [],
  plans: [],
  logs: [],
  links: {},
  modules: {},
  focus: '',
  theme: 'system',
})
// Task lists are committed as a unit. Avoid thousands of per-field Vue
// subscriptions on read. Local edits publish new identities before rendering.
function applySnapshot(data: string) {
  const next = JSON.parse(data)
  if (next.tasks) markRaw(next.tasks)
  Object.assign(state, next)
  return next
}
export function publishEdits() {
  if (native) state.tasks = markRaw(state.tasks.map((t) => ({ ...t })))
}
let revision = 0
export async function load() {
  if (native) {
    await connect()
    const snap = await desktop.load()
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
  const snap = await desktop.loadAfter(revision)
  if (snap.version <= revision) return false
  if (!canApply()) return undefined
  applySnapshot(snap.data)
  revision = snap.version
  return true
}
export async function persist() {
  const s = JSON.stringify(state)
  if (native) {
    if (state.engineering) state.engineering = JSON.parse(await desktop.saveBound(s, revision))
    else await desktop.save(s, revision)
    revision++
  } else localStorage.pb = s
}
export async function continueTask(op: string, id: string, title: string) {
  const snap = await desktop.continue(op, id, title, revision)
  applySnapshot(snap.data)
  revision = snap.version
}
