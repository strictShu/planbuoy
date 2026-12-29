import type { Task } from './state'
import { state } from './state'
import { currentPhase, type Plan } from './roadmap'

export function projectMain(name: string, tasks: Task[]) {
  return tasks.find(t => t.id === state.continuity?.projects[name]) || tasks.find(t => t.id === state.focus)
}

export function stage(plan?: Plan) {
  const phase = plan && currentPhase(plan)
  return phase ? phase.code + ' · ' + phase.title : '尚无开发路线'
}
