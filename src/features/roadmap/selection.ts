import { computed } from 'vue'
import { pickupPosition, pickup } from '../home/home'
import { projectPlans } from '../../stores/tasks'
import { state as s, type Task } from '../../stores/workspace'
import { project, planId } from '../../stores/view'
import { findPosition } from './roadmap'
import { chosen } from '../task/queue'

const anchor = computed(() => pickupPosition(projectPlans.value, pickup(s.tasks, s.engineering, project.value)))
export const plan = computed(
  () =>
    projectPlans.value.find((p) => p.id === planId.value) ||
    anchor.value?.plan ||
    projectPlans.value.find((p) => p.id === s.lastPlan) ||
    projectPlans.value[0],
)
export const displayPlan = computed(() =>
  plan.value && anchor.value?.plan.id === plan.value.id
    ? { ...plan.value, cursor: anchor.value.step.taskId }
    : plan.value,
)
export const planned = (t: Task) => findPosition(s.plans, t.id)
export const position = computed(() => chosen.value && planned(chosen.value))
