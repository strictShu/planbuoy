import { checks } from '../evidence/evidence'
import { homePlan, pickup, routeReview } from '../home/home'
import type { Plan } from '../roadmap/roadmap'
import { state, type Task } from '../../stores/workspace'
import { structure } from './structure'

type Entry = ReturnType<typeof routeReview>['entries'][number]
export type CapabilityItem = {
  title: string
  task?: Task
  entry?: Entry
  state: string
  proof: string
  outside: boolean
}
export type Capability = {
  name: string
  displayName?: string
  sourceName?: string
  items: CapabilityItem[]
  parts: string[]
  path?: string
}

// Presentation vocabulary from 首版交付与验收. Step codes, bindings and
// verification results always come from the selected project's live records.
const layers = [
  { name: '使用入口', groups: ['我的工作', '三个入口'] },
  { name: '核心能力', groups: ['工作接续', '项目与计划', '项目架构'] },
  { name: '运行支撑', groups: ['智能体接入', '桌面基础体验'] },
]
export const scope: Record<string, [string, string]> = {
  '我的工作': ['关注 · 确认 · 待办', '跨项目查看当前工作、待确认和待办，继续主线，随手记录插单。'],
  '三个入口': ['工作台 · 菜单栏 · 侧栏', '桌面工作台、Mac 菜单栏或 Windows 托盘、Codex 侧栏共享进度，按需展开证据和项目详情。'],
  '工作接续': ['断点 · 插单 · 跨会话', '保存讨论、开发和验证断点，跨会话交接主线与插单。区分实现、验证、复验和验收，异常中断后找回可信记录。'],
  '项目与计划': ['接入 · 路线 · 知识库', '新建或接入已有工程，关联知识库、单篇文档和链接。借助已有智能体提取路线，支持阶段、优先级、依赖和计划调整。'],
  '项目架构': ['架构图 · 任务定位', '官方 Skill 与五种模板覆盖产品、功能、技术架构、业务流程和开发路线。支持增量更新、折叠缩放、图与任务和文档关联、对照规划与实现。'],
  '智能体接入': ['CLI · MCP · Hooks', 'CLI 与 MCP 共用进度，Hooks 记录活动。适配 Codex 与 Claude Code，验证 WorkBuddy 基础接入，支持离线任务和按需分析。'],
  '桌面基础体验': ['Mac · Windows · 资源占用', '双平台安装、卸载、升级迁移、备份恢复、导入导出、主题、快捷键、自启动和数据访问授权，实测常驻开销与唤起速度。'],
}
const topics: [RegExp, string][] = [
  [/侧栏|菜单栏|托盘|三端|三个入口|工作台/, '三个入口'],
  [/注意力|我的工作|待办|待确认|收集箱/, '我的工作'],
  [/架构|图谱|节点|流程图/, '项目架构'],
  [/知识库|文档|路线|规划|开发计划|发布条件|项目接入/, '项目与计划'],
  [/桌面|内存|迁移|安装|性能|Windows|macOS|双平台/i, '桌面基础体验'],
  [/恢复主线|接续|返回|插单|中断|退出|断点|离开|恢复体验/, '工作接续'],
  [/智能体|Codex|Claude|接入|MCP|CLI|Hooks/i, '智能体接入'],
]
function proofLabel(task?: Task) {
  if (!task) return ''
  const records = checks(task.evidence)
  if (records.some(r => r.state === '待复验')) return '待复验'
  if (records.some(r => r.state === '已实现')) return '已实现 · 待验证'
  return records.length ? '有验证记录' : '缺验证记录'
}

function item(task?: Task, entry?: Entry, outside = false): CapabilityItem {
  const label = entry?.status ?? task?.status
  const state = !task && !entry?.step.taskId ? '仅规划'
    : label === '等事件' ? '观察中' : label === '等前置' ? '等依赖' : label || '待核实'
  return { title: task?.title || entry?.step.title || '', task, entry, state, proof: proofLabel(task), outside }
}

export function panorama(project: string, tasks: Task[], preferred?: Plan) {
  const local = tasks.filter(t => t.project === project)
  const plans = state.plans.filter(p => p.project === project)
  const point = pickup(local, state.engineering, project)
  const plan = homePlan(plans, local, project, point) ??
    (preferred?.project === project ? preferred : plans.find(p => p.id === state.lastPlan) || plans[0])
  const review = plan && routeReview(plan, local, point)
  const entries = review?.entries ?? []
  const bound = new Set(entries.map(row => row.task?.id))
  const completed = local.filter(task => task.status === '已完成' && !!task.demo === !!plan?.demo && !bound.has(task.id))
  const other = review ? [...review.outside, ...completed] : local
  const items = entries.map(entry => item(entry.task, entry))
  for (const task of other) items.push(item(task, undefined, !!plan))
  const byId = new Map(items.filter(i => i.task).map(i => [i.task!.id, i]))
  const current = point ? byId.get(point.current.id) : items.find(i => i.entry && i.entry === review?.position)
  const suggested = items.find(i => i.entry && i.entry === review?.suggestion)
  const next = items.find(i => i.entry && i.entry === review?.successor)
  const groups = new Map<string, Capability>()
  function group(name: string) {
    let value = groups.get(name)
    if (!value) {
      value = { name, items: [], parts: [] }
      groups.set(name, value)
    }
    return value
  }
  const model = state.diagrams?.[JSON.stringify([project, 'product'])]
  const manual = !!model?.text.trim()
  const specific = !manual && !plan?.demo && /^PlanBuoy\s+1\.0\s+开发路线$/i.test(plan?.title.trim() ?? '') &&
    plan?.phases.some(phase => phase.note?.includes('首版交付与验收'))
  if (manual && model) {
    const linked = new Set<CapabilityItem>()
    for (const node of structure(model.text, false, project).points) {
      const ids = model.nodeTasks?.[node.path] ?? []
      if (node.level === 0 && !ids.length) continue
      const domain = group(node.level === 0 ? '产品整体' : JSON.parse(node.path)[1])
      if (node.level <= 1) {
        domain.path = node.path
        domain.sourceName = model.sourceNames?.[node.path] || domain.name
      }
      if (node.level === 2) domain.parts.push(node.label)
      for (const id of ids) {
        const row = byId.get(id)
        if (row && !domain.items.includes(row)) {
          domain.items.push(row)
          linked.add(row)
        }
      }
    }
    for (const row of items) if (!linked.has(row)) group('待关联领域').items.push(row)
  } else {
    if (specific) {
      for (const layer of layers) for (const name of layer.groups) group(name)
    } else {
      for (const name of state.modules[project] ?? []) group(name)
    }
    for (const row of items) {
      const task = row.task
      const topic = specific && topics.find(([pattern]) => pattern.test(row.title))?.[1]
      if (!topic && task?.modules?.length) {
        for (const module of new Set(task.modules)) group(module).items.push(row)
        continue
      }
      const module = task?.evidence?.at(-1)?.module
      const source = task?.document?.section || task?.reference
      const name = topic || module || source || row.entry?.phase.title || '项目工作'
      group(name).items.push(row)
    }
    // A label is presentation only. Classification, links and sources use the original key.
    const aliases = model?.aliases
    for (const domain of groups.values()) {
      domain.sourceName = domain.name
      domain.displayName = aliases && Object.hasOwn(aliases, domain.name) ? aliases[domain.name] : domain.name
    }
  }
  const sections = specific ? layers.map(layer => ({
    name: layer.name, groups: layer.groups.map(name => groups.get(name)!),
  })) : []
  const assigned = new Set(sections.flatMap(layer => layer.groups))
  const extra = [...groups.values()].filter(g => !assigned.has(g))
  const known = entries.filter(e => e.task)
  return { plan, review, point, items, current, suggested, next, sections, extra, manual, specific,
    groups: [...groups.values()], linked: known.length, count: byId.size }
}
