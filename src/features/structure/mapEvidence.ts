import type { Evidence, Plan, Task } from '../../shared/models'
import { checks } from '../evidence/evidence'
import { mapDigest } from './mapDigest'
import { environments, moduleLinks, routeLinks, type Observation } from './reviewedCatalog'

export type Result = { state: string; source?: string; finding?: string; follow?: string }

export function reviewedRoute(project: string, plans: Plan[], tasks: Map<string, Task>) {
  const id = 'route24-' + mapDigest(project)
  const candidates = plans.filter((p) => !p.demo && p.project === project && p.id === id)
  if (candidates.length !== 1 || candidates[0].title !== 'PlanBuoy 1.0 开发路线') return
  const plan = candidates[0]
  const links = new Map<string, Task>()
  const linked = new Set<string>()
  const codes = new Set<string>()
  const titles = new Set<string>()
  for (const phase of plan.phases) {
    for (const step of phase.steps) {
      if (codes.has(step.code.toUpperCase()) || titles.has(step.title)) return
      codes.add(step.code.toUpperCase())
      titles.add(step.title)
      if (!step.taskId) continue
      const task = tasks.get(step.taskId)
      if (!task || task.title !== step.title || linked.has(task.id)) return
      linked.add(task.id)
      if (routeLinks[step.code]?.[0] === step.title) links.set(step.code, task)
    }
  }
  if (!['A1', 'C1', 'C2', 'C3'].every((code) => links.has(code))) return
  return { links, linked, cursor: plan.cursor }
}

function validEvidence(row: Evidence) {
  const { module, revision, environment = '', proof = '' } = row
  return (
    typeof module === 'string' &&
    module.trim() &&
    typeof revision === 'string' &&
    revision.trim() &&
    typeof environment === 'string' &&
    typeof proof === 'string' &&
    !!environment.trim() === !!proof.trim()
  )
}

export function deliveryResult(task: Task, role: 'step' | 'delivery'): Result {
  const source = role === 'step' ? '本轮步骤' : '本轮交付'
  if (task.status === '已阻塞') return { state: '受阻', source, finding: '关联工作已阻塞', follow: '核对恢复条件' }
  const history = task.evidence ?? []
  const results = history.every(validEvidence) ? checks(history) : []
  if (results.some((row) => row.state === '待复验'))
    return { state: '待复验', source, finding: '原验证与当前版本不一致', follow: '按最新版本重新验证' }
  const verified = results.length > 0 && results.every((row) => row.state === '已验证')
  if (role === 'step' && (verified || task.status === '已完成'))
    return {
      state: '待核实',
      source,
      finding: (verified ? '步骤验证通过' : '步骤已完成') + '，整项待核对',
      follow: '补齐整项验证与本人验收',
    }
  if (task.status === '已完成')
    return { state: '已完成', source, finding: '整项工作已标记完成', follow: '保留完成记录' }
  if (verified) return { state: '验证通过', source, finding: '关联工作已通过验证', follow: '等待本人验收' }
  if (results.length) return { state: '已实现待验', source, finding: '已有实现记录', follow: '补齐验证依据' }
  return { state: '待核实', source, finding: task.status === '等我确认' ? '等待本人确认' : '缺少独立验证依据' }
}

function operationResult(history: Evidence[], simulation: boolean): Result {
  const finding = simulation ? '功能地图模拟验证' : '同名模块最新记录'
  const pending = { state: '待核实', source: '验证记录待核对', finding, follow: '核对验证范围' }
  if (!history.every(validEvidence)) return pending
  const results = checks(history)
  if (results.some((row) => row.state === '已实现'))
    return { state: '已实现待验', source: '模块已有实现记录', finding, follow: '补齐该操作验证' }
  const scoped = simulation ? results.filter((row) => environments[row.environment] === '浏览器模拟') : results
  if (!scoped.length) return { ...pending, source: '缺少模拟环境记录' }
  const stale = scoped.some((row) => row.state === '待复验')
  const labels = scoped
    .filter((row) => (row.state === '待复验') === stale)
    .map((row) => (Object.hasOwn(environments, row.environment) ? environments[row.environment] : '环境待核对'))
  if (!stale && labels.includes('环境待核对')) return { ...pending, source: '环境待核对' }
  const follow = (stale ? '重新验证该操作' : '等待单项验收') + (simulation ? '，原生内嵌另验' : '')
  return { state: stale ? '待复验' : '验证通过', source: [...new Set(labels)].sort().join('、'), finding, follow }
}

// A route can locate an entire group. Only an operation-specific module or
// a unique independent operation can link a task to an individual leaf.
export function reviewOperations(links: Map<string, Task>) {
  const unchanged = new Map<string, boolean>()
  return (name: string, observation: Observation, independent?: Task) => {
    const { link, ...history } = observation
    const [code, module, baseline] = moduleLinks[link] ?? [link, ...(routeLinks[link]?.slice(1) ?? [])]
    const task = links.get(code)
    const ids = new Set<string>()
    const candidates: { events: Evidence[]; simulation: boolean }[] = []
    function match(owner: Task | undefined, target: string, simulation = false) {
      const events = owner?.evidence?.filter((e) => e.module === target)
      if (owner && events?.length) {
        ids.add(owner.id)
        candidates.push({ events, simulation })
      }
    }
    if (independent) ids.add(independent.id)
    match(independent, name)
    match(task, name)
    if (link === '地图' && name === '浏览功能与返回当前') match(task, module, true)

    function resolve(): Result {
      if (independent?.status === '已完成')
        return { state: '已完成', source: '同名独立工作', finding: '独立操作已标记完成', follow: '保留验收结论' }
      if (independent?.status === '已阻塞')
        return { state: '受阻', source: '同名独立工作', finding: '独立操作已阻塞', follow: '核对该项恢复条件' }
      if (candidates.length > 1)
        return { state: '待核实', source: '多份验证记录', finding: '无法唯一关联模块', follow: '核对模块与工作归属' }
      if (candidates.length) return operationResult(candidates[0].events, candidates[0].simulation)
      if (link && ['验证通过', '已实现待验'].includes(history.state)) {
        if (!unchanged.has(link)) {
          const events = task?.evidence?.filter((e) => e.module === module) ?? []
          // lookup(events) in the sidebar serializes its positional arguments as an array.
          unchanged.set(link, !!task && (!module || mapDigest(JSON.stringify([events])) === baseline))
        }
        if (!unchanged.get(link))
          return { state: '待复验', source: '关联依据变化', finding: '原结果仅供追溯', follow: '重新核对该操作' }
      }
      if (history.state === '受阻' && task?.status !== '已阻塞')
        return { state: '待核实', source: '工作状态变化', finding: '原阻碍需要核对', follow: '检查恢复条件' }
      return history
    }
    return { result: resolve(), groupId: task?.id, taskIds: [...ids] }
  }
}
