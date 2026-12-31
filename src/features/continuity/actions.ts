import { type Task, state as s, continueTask } from '../../stores/workspace'
import { change, record, message, syncWorkspace } from '../../stores/transactions'
import { viewProjectTask, showTask } from '../workspace/navigation'
import { watch } from 'vue'
import { page, session, lastViewed, busy, interruption, selection } from '../../stores/view'
import { chosen } from '../task/queue'
import { native, saveLocal } from '../../services/desktop'
import { task, focus } from '../../stores/tasks'
import { planned } from '../roadmap/selection'

export async function switchMain(t: Task) {
  if (
    await change(() => {
      pin(t)
      s.continuity!.current = t.id
      s.continuity!.stack = []
      record(t, '切换并继续')
    }, '已切换个人主线')
  )
    viewProjectTask(t)
}
watch(
  () => page.value === 0 && chosen.value?.id,
  (id) => {
    if (session.trackBrowse && id) lastViewed.value = id
    if (native && session.trackBrowse && id) saveLocal('', id).catch(() => message('浏览位置未保存'))
  },
)
export async function continueWork(op: string, title: string, selected = chosen.value) {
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
    session.refreshPending = true
    message(String(e))
  } finally {
    busy.value = false
    if (session.refreshPending) void syncWorkspace()
  }
}
export function pin(t: Task) {
  const previous = focus.value
  s.continuity ??= { projects: {}, current: s.focus, stack: [] }
  const c = s.continuity
  if (previous?.project && !c.projects[previous.project]) c.projects[previous.project] = previous.id
  if (t.project && !c.projects[t.project]) c.projects[t.project] = t.id
  if (!c.current) c.current = t.id
  c.stack = c.stack.filter((id) => id !== c.current)
  s.focus = t.id
  const pos = planned(t)
  if (pos) {
    pos.plan.cursor = t.id
    s.lastPlan = pos.plan.id
  }
}
export function roleFor(t: Task) {
  const current = s.continuity?.current || s.focus
  if (t.id === s.focus) return current === t.id ? '主线且当前' : '主线'
  return t.id === current ? (s.continuity?.stack.length ? '当前插单' : '当前关注') : '仅浏览'
}
