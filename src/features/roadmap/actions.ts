import { type Plan, serializePlan, parsePlan, retainLinks, type Phase, type Step } from './roadmap'
import { planError, planForm, initialPlan } from './draft'
import { project, busy, draft } from '../../stores/view'
import { open } from '../workspace/dialogs'
import { state as s } from '../../stores/workspace'
import { change, message } from '../../stores/transactions'
import { toRoute } from '../workspace/navigation'
import { plan } from './selection'
import { task } from '../../stores/tasks'
import { edit } from '../task/editor'
import { routeDraft } from '../task/draft'
import { copy } from '../../services/desktop'

export function editPlan(p?: Plan) {
  planError.value = ''
  planForm.value = {
    id: p?.id || '',
    title: p?.title || '',
    goal: p?.goal || '',
    project: p?.project || project.value,
    source: p ? serializePlan(p) : '',
  }
  initialPlan.value = JSON.stringify(planForm.value)
  open('plan')
}
export async function savePlan() {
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
export function editStep(phase: Phase, step: Step) {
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
export async function copyRequest(text: string) {
  try {
    await copy(text)
    message('已复制路线和核对请求，可粘贴到新会话')
  } catch {
    message('复制失败，请核对任务版本和剪贴板')
  }
}
