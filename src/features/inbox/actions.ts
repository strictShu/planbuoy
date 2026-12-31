import { type Task, state as s } from '../../stores/workspace'
import { assigning, destination } from './assignment'
import { open, close } from '../workspace/dialogs'
import { task } from '../../stores/tasks'
import { message, change, record } from '../../stores/transactions'
import { activeProjectPage, project, draft } from '../../stores/view'
import { edit } from '../task/editor'

export function assign(t: Task) {
  assigning.value = { ...t }
  destination.value = ''
  open('assign')
}
export async function moveInbox() {
  const selected = assigning.value
  if (!selected) return
  const t = task(selected.id)
  if (!t || t.date !== selected.date || t.project) return message('任务已更新，请重新核对')
  if (destination.value && (t.deps.length || s.tasks.some((x) => x.deps.includes(t.id))))
    return message('请先解除关联的前置任务')
  if (
    await change(() => {
      t.project = destination.value
      t.organized = true
      t.date = Math.max(t.date + 1, Date.now())
      record(t, t.project ? '移入项目' : '整理为个人待办')
    }, '已整理，个人主线保持不变')
  )
    close(true)
}
export function quickCapture() {
  if (activeProjectPage.value) return edit(undefined, project.value)
  edit(undefined, '')
  if (draft.value && s.quickTodo) draft.value.organized = true
}
