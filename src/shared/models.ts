// Code revisions identify the work being tested. They are independent of the
// workspace's optimistic concurrency version, and ordered by accepted reports.
export type EvidenceInput = { module?: string; revision?: string; environment?: string; proof?: string }
export type Evidence = Required<EvidenceInput> & { agent: string; at: number }
export type Step = {
  code: string
  priority: string
  title: string
  taskId?: string
  why?: string
  after?: string[]
  mode?: 'active' | 'observe' | 'deferred' | 'planned'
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
export type Point = { x: number; y: number }
export type Model = {
  text: string
  offsets: Record<string, Point>
  nodeTasks?: Record<string, string[]>
  aliases?: Record<string, string>
  sourceNames?: Record<string, string>
}
export const statuses = ['待办', '进行中', '等我确认', '已阻塞', '已完成'] as const
export type Status = (typeof statuses)[number]
export type DocumentLink = {
  location: string
  section: string
  state: '未核对' | '已核对' | '变化待核实' | '不可用'
  checkedAt: number
  digest?: string
  pending?: string
}
export type Task = {
  document?: DocumentLink
  organized?: boolean
  question?: string
  reference?: string
  intent?: string
  id: string
  title: string
  project: string
  status: Status
  agent: string
  note: string
  next: string
  modules: string[]
  deps: string[]
  date: number
  evidence?: Evidence[]
  demo?: boolean
}
export type Log = {
  project?: string
  id: string
  title: string
  action: string
  date: number
  note?: string
  next?: string
}
export type Binding = {
  project: string
  continuation?: {
    version: number
    current: string
    stack: { task: string; version: number }[]
    from?: string
    leftVersion?: number
  }
}
export type State = {
  engineering?: Record<string, Binding>
  quickTodo?: boolean
  diagrams?: Record<string, Model>
  projectInfo?: Record<string, { summary: string; source: string }>
  allowCLI?: boolean
  allowTasks?: boolean
  sampleStartedAt?: number
  continuity?: { current: string; stack: string[]; projects: Record<string, string> }
  plans: Plan[]
  lastPlan?: string
  links: Record<string, string[][]>
  tasks: Task[]
  focus: string
  logs: Log[]
  projects: string[]
  modules: Record<string, string[]>
  theme: 'system' | 'light' | 'dark'
}
