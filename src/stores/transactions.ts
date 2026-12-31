import { toast, busy, ready, session } from './view'
import { state as s, publishEdits, persist, type Task, refreshCommitted } from './workspace'
import { native } from '../services/desktop'

let timer = 0
export function message(m: string) {
  toast.value = m
  clearTimeout(timer)
  timer = window.setTimeout(() => (toast.value = ''), 3000)
}
export async function change(fn: () => void, ok = '') {
  if (busy.value || !ready.value || session.closing) return false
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
    session.refreshPending = native
    message('未保存，请核对最新进展后重试')
    console.error(e)
    return false
  } finally {
    busy.value = false
    if (session.refreshPending) void syncWorkspace()
  }
}
export function record(t: Task, action: string) {
  s.logs.unshift({ id: t.id, project: t.project, title: t.title, date: Date.now(), action, note: t.note, next: t.next })
  s.logs = s.logs.slice(0, 400)
}
// Never replace an optimistic local change while Save is in flight.

let refreshing = false
export async function syncWorkspace() {
  if (!native) return
  session.refreshPending = true
  if (!ready.value || busy.value || refreshing) return
  refreshing = true
  try {
    while (session.refreshPending && !busy.value) {
      session.refreshPending = false
      const changed = await refreshCommitted(() => !busy.value)
      if (changed === undefined) session.refreshPending = true
    }
  } catch (e) {
    message('未能刷新进度，请重新聚焦工作台重试')
    console.error(e)
  } finally {
    refreshing = false
  }
}
