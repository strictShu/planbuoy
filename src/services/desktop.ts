import type { DocumentLink } from '../shared/models'
declare global {
  interface Window {
    wails: any
  }
}
export const native = location.protocol === 'wails:'
const storeCall = (method: string, ...args: unknown[]) => window.wails.Call.ByName('main.Store.' + method, ...args)

const desktopCall = (method: string, ...args: unknown[]) => window.wails.Call.ByName('main.Desktop.' + method, ...args)

type Snapshot = { data: string; version: number }
type Destination = { kind: string; value: string }
export type FunctionAssignment = {
  priority: string
  title: string
  path: string[]
  role?: 'step' | 'delivery'
  taskId?: string
  decision?: string
}
export type FunctionMapView = {
  project: string
  version: number
  reviewed: boolean
  groups: { branch: string; name: string; items: string[] }[]
  round: FunctionAssignment[]
  bound: string[]
}

export const desktop = {
  load: (): Promise<Snapshot> => storeCall('Load'),
  loadAfter: (revision: number): Promise<Snapshot> => storeCall('LoadAfter', revision),
  save: (data: string, revision: number): Promise<void> => desktopCall('Save', data, revision),
  saveBound: (data: string, revision: number): Promise<string> => desktopCall('SaveBound', data, revision),
  continue: (op: string, id: string, title: string, revision: number): Promise<Snapshot> =>
    desktopCall('Continue', op, id, title, revision),
  ready: (generation: number): Promise<Destination> => desktopCall('Ready', generation),
  finishClose: (generation: number, ok: boolean): Promise<void> => desktopCall('FinishClose', generation, ok),
  handoff: (id: string, date: number): Promise<string> => storeCall('Handoff', id, date),
  cliPath: (): Promise<string> => storeCall('CLIPath'),
  knowledge: (project: string) => storeCall('Knowledge', project),
  functionMap: (project: string): Promise<FunctionMapView> => storeCall('FunctionMap', project),
  architectureReports: (project: string): Promise<{ generatedAt: string }> => storeCall('ArchitectureReports', project),
  openArchitectureReport: (project: string, kind: 'product' | 'tech' | 'audit'): Promise<boolean> =>
    storeCall('OpenArchitectureReport', project, kind),
  verifyDocument: (
    id: string,
    date: number,
    location: string,
    section: string,
    confirm: boolean,
  ): Promise<DocumentLink> => storeCall('VerifyDocument', id, date, location, section, confirm),
}

export function onDesktop<T>(name: string, handler: (event: { data: T }) => void) {
  return window.wails.Events.On(name, handler)
}
export const available = () => !!window.wails?.Call?.ByName
export async function connect() {
  const runtime = new URL('/wails/runtime.js', location.href).href
  if (!window.wails?.Call) await import(/* @vite-ignore */ runtime)
}
export function editing(id: string) {
  return storeCall('Editing', id)
}
export async function copy(s: string) {
  if (native) {
    if (!(await storeCall('Copy', s))) throw Error('无法写入剪贴板')
  } else await navigator.clipboard.writeText(s)
}

// Keep failed writes outside the reactive workspace. A failed draft must
// survive switching tasks and must never be serialized into an agent reply.
let localQueue = Promise.resolve()
const failed = new Map<string, string>()
export function saveLocal(id: string, text: string): Promise<void> {
  const write = localQueue.then(async () => {
    try {
      await storeCall('SavePrivate', id, text)
      failed.delete(id)
    } catch (e) {
      if (id) failed.set(id, text)
      throw e
    }
  })
  localQueue = write.catch(() => {})
  return write
}
export async function flushLocal() {
  do {
    const pending = localQueue
    await pending
    if (pending === localQueue) break
  } while (true)
  for (const [id, text] of failed) {
    await saveLocal(id, text)
  }
}
export async function readLocal(id: string): Promise<string> {
  await localQueue
  return failed.get(id) ?? storeCall('Private', id)
}
