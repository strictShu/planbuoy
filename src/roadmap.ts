import type { Task } from './state'
import { evidenceText, checks } from './evidence'

export type Step = { code: string; priority: string; title: string; taskId?: string
  why?: string
  after?: string[]
  mode?: 'active'|'observe'|'deferred'|'planned'
}
export type Phase = { code: string; title: string; note?: string; steps: Step[] }
export type Plan = {
  id: string
  project: string
  title: string
  goal: string
  demo?: boolean
  start: string
  cursor?: string
  phases: Phase[]
}
export type Position = { plan: Plan; phase: Phase; step: Step }
export const example: Plan = {
  id: 'ozon-example',
  project: 'Ozon ERP',
  title: '首期商品刊登',
  goal: '在 Ozon 卖家后台按货号查到商品',
  demo: true,
  start: 'B',
  phases: [
    { code: 'A', title: '统一登录、采集、云端采集箱', note: '主体已完成', steps: [] },
    {
      code: 'B',
      title: '选款与云端加工草稿',
      steps: [
        { code: 'B1', priority: 'P0', title: '打通激活码用户选款、确认类目' },
        { code: 'B2', priority: 'P0', title: '工作台加工草稿云端保存与恢复，复用 ERP 已有能力' },
        { code: 'B3', priority: 'P1', title: '追加 SKU、多版本草稿、编辑冲突保护' },
        { code: 'B4', priority: 'P1', title: '重复采集、货源资料更新与差异确认' },
      ],
    },
    { code: 'C', title: '官方属性、文案、包装、定价', steps: [] },
    { code: 'D', title: '图片加工、云端任务、智豆', steps: [] },
    { code: 'E', title: '复核、多店刊登、结果恢复', steps: [] },
  ],
}
export function findPosition(plans: Plan[], id?: string): Position | undefined {
  if (!id) return
  for (const plan of plans)
    for (const phase of plan.phases) {
      const step = phase.steps.find((x) => x.taskId === id)
      if (step) return { plan, phase, step }
    }
}
export function currentPhase(plan: Plan) {
  return findPosition([plan], plan.cursor)?.phase || plan.phases.find((x) => x.code === plan.start) || plan.phases[0]
}
// Keep the recorded order and the priority labels independent.
export function context(plan: Plan, phase: Phase, tasks: Task[]) {
  const details = phase.steps.map((x) => {
    const t = tasks.find((item) => item.id === x.taskId)
    return [
      x.code,
      x.priority,
      t?.title || x.title,
      '·',
      t?.status || '进度待核实',
      ...(checks(t?.evidence).some((x) => x.state === '待复验') ? ['· 待复验'] : []),
    ].join(' ')
  })
  const checkpoint = tasks.find((t) => t.id === plan.cursor)
  const recorded = findPosition([plan], plan.cursor)
  return [
    plan.project + ' / ' + plan.title + (plan.demo ? '（示例路线）' : ''),
    '验收目标　' + plan.goal,
    '阶段顺序　' +
      plan.phases
        .map((p) => p.code + ' ' + p.title + (p.note && !p.steps.length ? '（' + p.note + '）' : ''))
        .join(' → '),
    checkpoint && recorded ? '当前阶段　' + recorded.phase.code + ' ' + recorded.phase.title : '当前位置待核实',
    checkpoint && recorded
      ? '上次断点　' + recorded.step.code + ' ' + checkpoint.title + ' · ' + checkpoint.status
      : '尚未记录具体断点，不能推断已完成哪一项。',
    phase.code + ' 阶段的计划顺序',
    ...details,
  ].join('\n')
}
export function recoveryText(plan: Plan, phase: Phase, tasks: Task[]) {
  const saved = tasks.find((t) => t.id === plan.cursor)
  return [
    context(plan, phase, tasks),
    evidenceText(saved?.evidence),
    saved ? '最近记录　' + (saved.note || '未填写') : '',
    saved ? '下一步　' + (saved.next || '未填写') : '',
    '请先核对相关代码变更、提交和测试记录，区分已实现、已验证和仍未知的部分。列出依据、阻塞和下一步。不要直接改代码或把未验证的任务标成完成。',
  ]
    .filter(Boolean)
    .join('\n')
}
export function parsePlan(source: string, previous?: Plan): Phase[] {
  // Imported codes need not follow the manual A / A1 shorthand.
  const owners = new Map<string,string>()
  for (const phase of previous?.phases ?? []) {
    owners.set(phase.code,phase.code)
    for (const step of phase.steps) owners.set(step.code,phase.code)
  }
  const phases: Phase[] = []
  const seen = new Set<string>()
  for (const [i, raw] of source.split(/\r?\n/).entries()) {
    const line = raw
      .replace(/[|`*]/g, ' ')
      .trim()
      .replace(/^(?:#+\s*|[-•]\s+)/, '')
      .replace(/\s+/g, ' ')
    if (!line || /^[: -]+$/.test(line) || /^(顺序|编号|序号|任务编号)\s/.test(line)) continue
    const original = raw.trim().split(/\s+/)[0]
    const owner = owners.get(original)
    const m = owner ? [original,owner,original===owner?'':original,raw.trim().slice(original.length).trim()] : line.match(/^([a-z])(\d*)[.、：: -]+(.+)$/i)
    if (!m || !m[3]) throw Error('第 ' + (i + 1) + ' 行请用 A 阶段名 或 A1 任务名 P0')
    const letter = owner || m[1].toUpperCase(),
      code = owner ? original : letter + m[2]
    if (seen.has(code)) throw Error('编号重复 · ' + code)
    seen.add(code)
    let phase = phases.find((x) => x.code === letter)
    if (!phase) {
      phase = { code: letter, title: letter + ' 阶段', steps: [] }
      phases.push(phase)
    }
    if (!m[2]) {
      phase.title = m[3]
      continue
    }
    const tail = m[3].match(/^(.+?)\s+(P\d+)$/i)
    const head = m[3].match(/^(P\d+)\s+(.+)$/i)
    if (!tail && !head) throw Error(code + ' 缺少优先级，请在行末加 P0 或 P1 等标记')
    phase.steps.push({ code, title: tail ? tail[1] : head![2], priority: (tail ? tail[2] : head![1]).toUpperCase() })
  }
  if (!phases.some((p) => p.steps.length)) throw Error('请至少加入一项带编号和优先级的任务')
  return phases
}
export function serializePlan(plan: Plan) {
  return plan.phases
    .flatMap((p) => [p.code + ' ' + p.title, ...p.steps.map((x) => x.code + ' ' + x.title + ' ' + x.priority)])
    .join('\n')
}
export function retainLinks(phases: Phase[], plan: Plan) {
  for (const phase of plan.phases) {
    const updated = phases.find((p) => p.code === phase.code)
    if (updated && phase.note) updated.note = phase.note
    for (const step of phase.steps) {
      if (!step.taskId && !step.mode && !step.why && !step.after &&
          !plan.phases.some(p=>p.steps.some(x=>x.after?.includes(step.code)))) continue
      const newStep = updated?.steps.find((x) => x.code === step.code)
      if (!newStep || (step.taskId && newStep.title !== step.title))
        throw Error(step.code + ' 已有关联或规划依据，请保留编号和已关联的标题')
      Object.assign(newStep, { ...step, ...newStep })
    }
  }
}
