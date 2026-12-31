import { type Task, type Status, state as s } from '../../stores/workspace'
import {
  dependencyQuery,
  originalDeps,
  proofForm,
  routeDraft,
  advanced,
  proofDetails,
  proofText,
  detailNext,
  depends,
  withEvidence,
} from './draft'
import {
  newMod,
  project,
  create,
  draft,
  busy,
  input,
  modal,
  session,
  selection,
  filter,
  confirm,
} from '../../stores/view'
import { open, close } from '../workspace/dialogs'
import { nextTick } from 'vue'
import { type Check as Verification, checks } from '../evidence/evidence'
import { chosen } from './queue'
import { task, blocked, focus } from '../../stores/tasks'
import { message, change, record } from '../../stores/transactions'
import { linkedNodes } from '../structure/structure'
import { planned } from '../roadmap/selection'
import { pin } from '../continuity/actions'
import { locateMain } from '../workspace/navigation'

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
export function edit(t?: Task, proj?: string) {
  if (busy.value) return
  prepareDraft(t, proj)
  open('edit')
  if (t) nextTick(() => input.value?.blur())
}
export function editDetail(status?: Status, recheck?: Verification) {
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
export function completeDetail() {
  const t = chosen.value
  if (!t || t.status !== '等我确认' || busy.value || modal.value) return
  prepareDraft(t)
  draft.value!.status = '已完成'
  return save()
}
export function submitTitle(event: KeyboardEvent) {
  if (event.isComposing || session.composing || event.keyCode === 229) return
  // Focus may return to a button before the browser runs Enter's default click.
  event.preventDefault()
  void save()
}
export async function save(setFocus = false) {
  const d = draft.value!
  if (!create.value && task(d.id)?.date !== d.date)
    return message('进度已变化，草稿仍保留。请复制修改后重新打开任务核对')
  const committed = task(d.id)
  if (committed && d.project !== committed.project && linkedNodes(s.diagrams, committed).length)
    return message('请先从任务详情进入架构节点，解除关联后再移出项目')
  if (d.deps.some((id) => task(id)?.project !== d.project || depends(id, d.id)))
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
          const dest = linkedPlan.phases.flatMap((p) => p.steps).find((x) => x.code === routeDraft.value!.step.code)!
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
        ? setFocus
          ? '已保存断点并设为主线'
          : '断点已保存，个人主线保持不变'
        : setFocus
          ? '已设为主线'
          : create.value
            ? t.project
              ? '任务已创建'
              : t.organized
                ? '已加入个人待办'
                : '已记入收集箱，主线保持不变'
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
export async function remove(t: Task) {
  if (task(t.id)?.date !== t.date) return message('任务已变化，请重新打开核对')
  if (linkedNodes(s.diagrams, task(t.id)!).length) return message('请先从任务详情进入架构节点，解除关联后再删除')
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
        c.stack = c.stack.filter((id) => id !== t.id)
        if (c.current === t.id) c.current = c.stack.shift() || s.focus
        for (const [project, id] of Object.entries(c.projects)) if (id === t.id) delete c.projects[project]
      }
      record(t, '删除任务')
    }, '已删除')
  )
    close(true)
}
