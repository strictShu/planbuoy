import type { Task } from '../../stores/workspace'

export function homeGroups(tasks: Task[], main: string, current: string, interrupted = false, explicit = false) {
  const groups: Record<'current'|'waiting'|'blocked'|'owed',Task[]> = {
    current: [], waiting: [], blocked: [], owed: [],
  }
  const seen = new Set<string>()
  let interruption: Task | undefined
  for (const t of tasks) {
    if (t.demo || t.status === '已完成' || seen.has(t.id)) continue
    seen.add(t.id)
    const group = t.status === '进行中' ? 'current' : t.status === '等我确认' ? 'waiting'
      : t.status === '已阻塞' ? 'blocked' : 'owed'
    groups[group].push(t)
    if (group === 'current' && t.id === current && (explicit || (current !== main &&
        (interrupted || t.intent === '临时插单')))) interruption = t
  }
  for (const rows of Object.values(groups)) rows.sort((a,b) => b.date-a.date)
  if (interruption) {
    groups.current.splice(groups.current.indexOf(interruption),1)
    groups.current.unshift(interruption)
  }
  return groups
}

export function confirmation(t: Task) {
  return t.question?.trim() || t.next?.trim() || '未注明确认内容'
}

export function homePreview(rows: Task[], main: string) {
  const focus = rows.find(t => t.id === main)
  return focus && rows[0] !== focus ? [rows[0], focus] : rows.slice(0,2)
}

// Only explicit engineering references can identify a return target.
export function pickup(tasks:Task[], bindings:Record<string,import('../../stores/workspace').Binding> | undefined, project:string) {
  const c = Object.values(bindings ?? {}).find(b=>b.project===project)?.continuation
  if (!c || !Number.isSafeInteger(c.version) || c.version<1 || !Array.isArray(c.stack)) return
  const local = new Map(tasks.filter(t=>!t.demo && t.project===project).map(t=>[t.id,t]))
  const current = local.get(c.current)
  if (!current) return
  const stack:Task[]=[]
  const seen = new Set([current.id])
  for (const frame of c.stack) {
    const t=local.get(frame.task)
    if (!t || seen.has(t.id) || !Number.isSafeInteger(frame.version) || frame.version<=0 || frame.version>t.date) return
    seen.add(t.id)
    stack.push(t)
  }
  const from = c.from ? local.get(c.from) : undefined
  if ((c.from || c.leftVersion!==undefined) && (!from || seen.has(from.id) || !c.leftVersion || c.leftVersion<1 || c.leftVersion>current.date)) return
  return {current,stack,from,changed:!!from && !!c.leftVersion && c.leftVersion<current.date}
}

export function pickupPosition(plans:import('../roadmap/roadmap').Plan[], point:ReturnType<typeof pickup>) {
  if (!point) return
  const order = point.current.status==='已完成' && point.stack.length ? point.stack : [point.current,...point.stack]
  for (const task of order) {
    let match: import('../roadmap/roadmap').Position | undefined
    for (const plan of plans) {
      if (plan.demo || plan.project!==task.project) continue
      for (const phase of plan.phases) {
        for (const step of phase.steps) {
          if (step.taskId!==task.id) continue
          if (match) return
          match = {plan,phase,step}
        }
      }
    }
    if (match) return match
  }
}

// Match panel and attention. Conditions only suppress suggestions, never change status.
const future = /^(?:等|待|先等|暂缓|暂停|暂不|暂无|无需|下次|下轮|下一次|下个|仅在|如果|当|若|直到)|(?:出现|发生|升级|获批|授权|到位|恢复|就绪|开放|确认|完成)(?:之?后|时|再|才)|(?:后再|后才|再继续|下次升级|等待真实)/u
const conditional = /^(?:(?:本人|用户|本步|本项|本次)?验收(?:通过|完成)?后|后续|在后续|有.+后|一旦|观察|届时|择机|条件允许|视情况)|(?:时再|前先|后，|以后再|通过后|满足后)/u

export function canContinue(t: Task) {
  const {action, waiting} = instruction(t.next)
  return t.status === '进行中' && !t.question?.trim() && t.title !== '标题未公开' && !!action && !waiting
}

type Plan = import('../roadmap/roadmap').Plan
type Step = import('../roadmap/roadmap').Step
type Phase = import('../roadmap/roadmap').Phase

const generatedProject = /^接续-[a-f0-9]{8}$/i

// Project keys remain the selection and persistence identifiers.
export function projectLabel(project: string, plans: Plan[], projects: string[] = []): string {
  if (!generatedProject.test(project)) return project
  const routes = new Map<string,Plan[]>()
  for (const plan of plans) {
    if (plan.demo) continue
    const group = routes.get(plan.project) ?? []
    group.push(plan)
    routes.set(plan.project,group)
  }
  function name(key:string) {
    if (!generatedProject.test(key)) return key
    const group = routes.get(key)
    if (group?.length !== 1) return ''
    const title = group[0].title.trim()
    const match = title.match(/^(.+?)(?:\s+v?\d+(?:\.\d+)*)?\s*(?:开发路线图?|项目路线图?|路线图)$/iu)
    const candidate = match?.[1].trim()
    return candidate && !generatedProject.test(candidate) ? candidate : ''
  }
  const label = name(project) || '接续项目'
  const peers = Array.from(new Set([...projects,...routes.keys()])).filter(key=>key!==project && (name(key) || '接续项目')===label)
  if (!peers.length) return label
  const length = peers.some(key=>key.slice(-4)===project.slice(-4)) ? 8 : 4
  return label+' · '+project.slice(-length)
}

// Later sentences can describe exceptions. Check only the first instruction,
// including when it is itself a wait. Keep the complete note on the task.
function instruction(next = '') {
  const now = next.trim().split(/[。；;！!]|\.(?=\s|$)/u, 1)[0].trim()
  const assignment = now.match(/^(?:建议)?(?:交给|交由|由|请|让|安排)\s*(Codex|Claude Code)(?=$|[\s，、：:]|[\u4e00-\u9fff])/iu)
  const action = assignment ? now.slice(assignment[0].length).replace(/^[\s，：:]+/u,'') : now
  return {action,delegate:assignment?.[1] ?? '',waiting:future.test(action) || conditional.test(action)}
}

// A plan can describe progress without claiming acceptance. Only a linked,
// completed task satisfies a prerequisite; module checks are shown separately.
export function routeReview(plan: Plan, tasks: Task[], point?: ReturnType<typeof pickup>) {
  const local = new Map(tasks.filter(t => t.project === plan.project && !!t.demo === !!plan.demo).map(t => [t.id,t]))
  const rows = plan.phases.flatMap(phase => phase.steps.map(step =>
    ({phase,step,task:step.taskId ? local.get(step.taskId) : undefined})))
  const seen = new Set<string>()
  const repeated = new Set<string>()
  for (const {task} of rows) {
    if (!task) continue
    if (seen.has(task.id)) repeated.add(task.id)
    seen.add(task.id)
  }
  const byCode = new Map(rows.map(r=>[r.step.code,r]))
  const unique = byCode.size === rows.length
  const entries = rows.map(row => {
    const {step,task,phase} = row
    const source = task?.reference?.trim() || (task?.document?.state==='已核对' && task.document.section.trim()) || phase.note?.trim()
    const missing = (step.after ?? []).filter(code => {
      const prerequisite = byCode.get(code)?.task
      return !unique || prerequisite?.status !== '已完成' || repeated.has(prerequisite.id)
    })
    const reason = step.why?.trim()
    const {action,delegate,waiting:waitForEvent} = instruction(task?.next)
    const pendingTasks = (task?.deps ?? []).filter(id => local.get(id)?.status !== '已完成')
    const taskBlocked = pendingTasks.length > 0
    const intrinsic = !unique || (task && repeated.has(task.id)) ? '编号待核实'
      : task?.status === '已完成' ? '已完成'
      : task?.status === '等我确认' ? '等我确认'
      : step.mode === 'deferred' ? '暂缓'
      : task?.status === '已阻塞' ? '已阻塞'
      : step.mode === 'observe' ? '等事件'
      : step.mode === 'planned' ? '待核实'
      : !task ? '待核实'
      : task.status !== '进行中' && !(task.status==='待办' && step.mode==='active') ? task.status
      : task.question?.trim() || (task.document && task.document.state!=='已核对') ? '待核实'
      : !action || task.title==='标题未公开' || step.title==='标题未公开' ? '待核实'
      : waitForEvent ? '等事件'
      : step.mode && (!reason || !source || step.mode!=='active') ? '待核实'
      : task.status
    const eligibleAfterDeps = intrinsic==='进行中' || (intrinsic==='待办' && step.mode==='active')
    const waiting = step.mode==='active' && (missing.length || taskBlocked) &&
      (eligibleAfterDeps || intrinsic==='等事件' || intrinsic==='待核实')
    const status = waiting ? '等前置' : intrinsic
    const ready = eligibleAfterDeps && !missing.length && !taskBlocked
    return {...row,source,reason,missing,status,ready,taskBlocked,pendingTasks,action,delegate,eligibleAfterDeps}
  })
  const locate = (id?:string) => {
    if (!id || !unique) return
    const matches = entries.filter(e=>e.task?.id===id)
    if (matches.length===1) return matches[0]
  }
  const active = point ? locate(point.current.id) : locate(plan.cursor)
  // from records a completed return. Only an outstanding interruption takes precedence.
  const finished = point?.current.status === '已完成'
  const interrupted = !!point?.stack.length || (point?.current ?? active?.task)?.intent === '临时插单'
  const released = finished && !interrupted
  const returning = point && (!active || finished) ? point.stack.map(t=>locate(t.id)).find(Boolean) : undefined
  const position = returning || active
  const priority = (s:Step) => /^P\d+$/.test(s.priority) ? Number(s.priority.slice(1)) : Infinity
  const eligible = entries.filter(e=>e.ready && e.step.mode==='active')
  const suggestion = plan.demo ? undefined : active?.ready ? active
    : point && !released ? undefined : eligible.sort((a,b)=>priority(a.step)-priority(b.step))[0]
  // Evaluate eligibility before counting branches. Both kinds of dependencies
  // must be satisfied if this step alone were accepted.
  const preview = suggestion && suggestion === active && suggestion.task?.status === '进行中' && !interrupted
  const candidates = preview ? entries.filter(entry =>
    entry.eligibleAfterDeps && entry.task?.intent !== '临时插单' &&
    entry.step.mode === 'active' && entry.status === '等前置' &&
    entry.step.after?.includes(suggestion.step.code) &&
    entry.missing.every(code => code === suggestion.step.code) &&
    entry.pendingTasks.every(id => id === suggestion.task?.id)
  ) : []
  const successor = candidates.length === 1 ? candidates[0] : undefined
  const outside = Array.from(local.values()).filter(task => !seen.has(task.id) && task.status !== '已完成')
  const index = new Map(entries.map(e=>[e.step,e]))
  function summary(phase:Phase) {
    const counts = new Map<string,number>()
    for (const step of phase.steps) {
      const label = index.get(step)!.status
      counts.set(label,(counts.get(label)||0)+1)
    }
    return Array.from(counts,([label,n])=>label+' '+n).join(' · ') || '尚未拆分'
  }
  return {position,returning,suggestion,summary,index,released,successor,entries,outside}
}

export function homePlan(plans:Plan[], tasks:Task[], project:string, point?:ReturnType<typeof pickup>) {
  const real = plans.filter(p=>!p.demo && p.phases.length && (!project || project===p.project))
  const linked = pickupPosition(real,point)
  if (linked) return linked.plan
  if (real.length===1) return real[0]
  if (!point) {
    const located = real.filter(p=>p.cursor && routeReview(p,tasks).position)
    if (located.length===1) return located[0]
  }
}
