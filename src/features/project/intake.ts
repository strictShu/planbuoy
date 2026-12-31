import { intake, source, sourceVersion, sourceBefore } from './draft'
import { open, close } from '../workspace/dialogs'
import { name, project } from '../../stores/view'
import { state as s, type Task } from '../../stores/workspace'
import { message, change, record } from '../../stores/transactions'
import { pin } from '../continuity/actions'
import { go } from '../workspace/navigation'
import { task } from '../../stores/tasks'

export function beginProject(existing = true) {
  intake.value = { existing, summary: '', source: '', main: '', next: '' }
  open('project')
}
export async function addProject() {
  const p = name.value.trim()
  if (!p || s.projects.includes(p) || p in Object.prototype) return message('请填写不重复的项目名称')
  const form = intake.value
  const title = form.main.trim(),
    next = form.next.trim()
  if (form.existing && (!title || !next || !form.source.trim())) return message('请核对来源、项目主线和下一步')
  if (
    await change(() => {
      s.projects.push(p)
      s.modules[p] = []
      s.links[p] = []
      s.projectInfo = { ...s.projectInfo, [p]: { summary: form.summary.trim(), source: form.source.trim() } }
      if (title) {
        const date = Date.now()
        const t: Task = {
          id: 'P' + date,
          project: p,
          title,
          next,
          agent: '我',
          status: '进行中',
          note: '',
          modules: [],
          deps: [],
          date,
        }
        s.tasks.unshift(t)
        s.continuity ??= { projects: {}, current: s.focus, stack: [] }
        const c = s.continuity
        c.projects[p] = t.id
        if (!s.focus) pin(t)
        record(t, '接入项目 · 保存项目主线')
      }
    }, '项目已保存')
  )
    go(8, p)
}
export function selectSource(id: string) {
  const item = task(id)
  if (id && item?.project !== project.value) return
  source.value = {
    task: id,
    reference: item?.reference || (!id && s.projectInfo?.[project.value]?.source) || '',
    summary: s.projectInfo?.[project.value]?.summary || '',
  }
  sourceVersion.value = item?.date || 0
  sourceBefore.value = JSON.stringify(source.value)
}
export function editSource(item?: Task) {
  selectSource(item?.id || '')
  open('source')
}
export async function saveSource() {
  const form = source.value
  if (form.task) {
    const item = task(form.task)
    if (!item || item.project !== project.value || item.date !== sourceVersion.value)
      return message('任务已变化，请复制引用后重新核对')
    if (
      await change(() => {
        item.reference = form.reference.trim()
        item.date = Math.max(Date.now(), item.date + 1)
        record(item, '更新资料引用')
      }, '任务引用已保存')
    )
      close(true)
  } else if (
    await change(() => {
      s.projectInfo = {
        ...s.projectInfo,
        [project.value]: { source: form.reference.trim(), summary: form.summary.trim() },
      }
    }, '项目资料已保存')
  )
    close(true)
}
