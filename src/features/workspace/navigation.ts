import type Atlas from '../structure/Atlas.vue'
import { plan, planned } from '../roadmap/selection'
import {
  project,
  lens,
  filter,
  selection,
  lastViewed,
  fromPanel,
  planId,
  routeVisit,
  page,
  graphSelect,
  logProject,
  pendingOnly,
  rendered,
  showFilters,
  modal,
  confirm,
  panel,
} from '../../stores/view'
import { type Task, state as s } from '../../stores/workspace'
import { focus, task, current } from '../../stores/tasks'
import { native } from '../../services/desktop'
import { message } from '../../stores/transactions'
import { nextTick, ref } from 'vue'
import { reveal, chosen } from '../task/queue'

export function projectTab(i: number) {
  if (i === 5) return toRoute(plan.value?.id)
  go(i, project.value)
}
export function setLens(name: string, id = '') {
  if (name === 'road') return projectTab(5)
  go(name === 'dependencies' ? 3 : 2, project.value, id)
  lens.value = name
}
export function viewProjectTask(t: Task) {
  go(0, t.project)
  if (t.status === '已完成') filter.value = '全部'
  selection.value = t.id
}
export function locateMain() {
  const pos = focus.value && planned(focus.value)
  if (pos && !native) return toRoute(pos.plan.id, pos.step.code)
  go(0)
  if (focus.value?.status === '已完成') filter.value = '全部'
  selection.value = s.focus
}
function viewQueue() {
  const target = task(lastViewed.value) || task(s.continuity?.current || '') || focus.value
  if (target) showTask(target)
  else go(0)
}
export function navigate(i: number) {
  if (i === 0) return viewQueue()
  if (i === 5) return toRoute()
  go(i, i === 2 || i === 3 ? current.value : '')
}
export function waitingQueue() {
  go(0)
  fromPanel.value = true
  filter.value = '等我确认'
}
export function toRoute(id = '', code = '') {
  const target = id ? s.plans.find((p) => p.id === id) : plan.value
  if (!target && !project.value) return message('没有可显示的项目路线')
  go(5, target?.project || project.value, code)
  planId.value = target?.id || ''
  routeVisit.value++
}
export function showTask(t: Task) {
  go(0)
  if (t.status === '已完成') filter.value = '全部'
  selection.value = t.id
  nextTick(() => reveal())
}
export const atlas = ref<InstanceType<typeof Atlas>>()
export const visit = ref(0)
export function snapshotPage() {
  const canvas = atlas.value?.snapshot()
  return {
    page: page.value,
    project: project.value,
    filter: filter.value,
    selected: page.value === 0 ? chosen.value?.id : selection.value,
    scope: fromPanel.value,
    canvas,
    graph: canvas?.picked || graphSelect.value,
    lens: lens.value,
    plan: planId.value,
    logs: logProject.value,
    pending: pendingOnly.value,
  }
}
export const trail = ref<ReturnType<typeof snapshotPage>[]>([])
export function back() {
  const prev = trail.value.pop()
  if (!prev) return
  go(prev.page, prev.project, prev.graph, false)
  filter.value = prev.filter
  fromPanel.value = prev.scope
  selection.value = prev.selected || ''
  lens.value = prev.lens
  planId.value = prev.plan
  logProject.value = prev.logs
  pendingOnly.value = prev.pending
  const destination = visit.value
  nextTick(() => {
    if (destination !== visit.value) return
    if (prev.canvas) atlas.value?.restore(prev.canvas)
    reveal()
  })
}
export function go(i: number, p = '', selected = '', remember = true) {
  if (
    remember &&
    rendered.value &&
    (page.value !== i || project.value !== p || i === 2 || i === 3 || i === 5 || i === 0)
  ) {
    trail.value.push(snapshotPage())
    if (trail.value.length > 60) trail.value.shift()
  }
  if (i === 4) {
    logProject.value = p
    pendingOnly.value = false
    p = ''
  }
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
