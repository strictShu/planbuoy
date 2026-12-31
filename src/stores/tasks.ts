import { computed } from 'vue'
import { type Task, state as s, statuses } from './workspace'
import { page, project } from './view'

// Reuse the sidebar pass for lookup, project lists and completion totals.
export const index = computed(() => {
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
    if (t.status !== '已完成' && (t.project || !t.organized)) pending.set(t.project, (pending.get(t.project) || 0) + 1)
  }
  return { tasks, projects, pending }
})
export const task = (id: string) => index.value.tasks.get(id)
export const focus = computed(() => task(s.focus))
export const current = computed(() =>
  page.value === 3 ? project.value : project.value || focus.value?.project || s.projects[0],
)
export const projectTasks = computed(() => index.value.projects.get(current.value) || [])
export const projectPlans = computed(() => s.plans.filter((p) => p.project === project.value))
export const blocked = (t: Task) => t.deps.filter((id) => task(id)?.status !== '已完成')
export const status = (t: Task) => statuses.indexOf(t.status)
