import { computed, onScopeDispose, ref, shallowRef, watch } from 'vue'
import { available, desktop, native, type FunctionAssignment, type FunctionMapView } from '../../services/desktop'
import { state, type Task } from '../../stores/workspace'
import { pickup } from '../home/home'
import { deliveryResult, reviewedRoute, reviewOperations, type Result } from './mapEvidence'
import { positions, reviewedCatalog } from './reviewedCatalog'

// A reviewed route is a navigation target, not evidence for the operation.
type LiveItem = Result & { name: string; taskIds: string[]; routeTaskId?: string }
type LiveGroup = { branch: string; name: string; items: LiveItem[]; taskIds: string[] }
export type LiveMap = {
  groups: LiveGroup[]
  round: FunctionAssignment[]
  current: string[]
  version: number
}

const empty = (): LiveMap => ({ groups: [], round: [], current: [], version: 0 })
const label = (value: unknown): value is string => typeof value === 'string' && !!value.trim()
const pathKey = (path: string[]) => JSON.stringify(path)

function valid(view: FunctionMapView, project: string) {
  if (
    !view ||
    view.project !== project ||
    !Number.isSafeInteger(view.version) ||
    view.version < 0 ||
    typeof view.reviewed !== 'boolean' ||
    !Array.isArray(view.bound) ||
    !view.bound.length ||
    !view.bound.every(label) ||
    new Set(view.bound).size !== view.bound.length ||
    !Array.isArray(view.groups) ||
    !Array.isArray(view.round)
  )
    return false
  const paths = new Set<string>()
  for (const group of view.groups) {
    if (!label(group?.branch) || !label(group.name) || !Array.isArray(group.items) || !group.items.every(label))
      return false
    const key = pathKey([group.branch, group.name])
    if (paths.has(key)) return false
    paths.add(key)
  }
  const titles = new Set<string>()
  for (const row of view.round) {
    if (
      !label(row?.title) ||
      titles.has(row.title) ||
      !/^P\d$/.test(row.priority) ||
      !Array.isArray(row.path) ||
      row.path.length !== 2 ||
      !row.path.every(label) ||
      (row.role !== undefined && row.role !== 'delivery' && row.role !== 'step') ||
      (row.decision !== undefined && !['纳入', '恢复', '搁置', '放弃'].includes(row.decision))
    )
      return false
    titles.add(row.title)
  }
  return true
}

function occurrences(values: string[]) {
  const counts = new Map<string, number>()
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1)
  return counts
}

function projectMap(view: FunctionMapView, rows: Task[]): LiveMap {
  const { project, version } = view
  const bound = new Set(view.bound)
  const counts = occurrences(rows.map((t) => t.id))
  const local = rows.filter(
    (t) => t.project === project && bound.has(t.id) && counts.get(t.id) === 1 && !t.demo && t.intent !== '临时插单',
  )
  const tasks = new Map(local.map((t) => [t.id, t]))
  const used = occurrences(view.round.flatMap((row) => (row.taskId ? [row.taskId] : [])))
  const round = view.round.map(({ priority, title, path, decision, role, taskId }) => {
    const row: FunctionAssignment = { priority, title, path: [...path] }
    if (decision) row.decision = decision
    if (taskId && role && used.get(taskId) === 1 && tasks.has(taskId)) Object.assign(row, { taskId, role })
    return row
  })
  const byPath = new Map<string, FunctionAssignment[]>()
  for (const row of round) {
    const key = pathKey(row.path)
    const list = byPath.get(key) ?? []
    list.push(row)
    byPath.set(key, list)
  }
  const tree = view.groups.length
    ? view.groups
    : [...byPath.values()].map((items) => ({
        branch: items[0].path[0],
        name: items[0].path[1],
        items: items.map((row) => row.title),
      }))
  const route = view.reviewed && view.groups.length ? reviewedRoute(project, state.plans, tasks) : undefined
  const review = route && reviewOperations(route.links)
  const independent = new Map<string, Task[]>()
  const main = state.continuity?.projects[project]
  for (const task of local) {
    if (!route || task.id === main || route.linked.has(task.id) || used.has(task.id)) continue
    const list = independent.get(task.title) ?? []
    list.push(task)
    independent.set(task.title, list)
  }
  const names = occurrences(tree.flatMap((group) => group.items))
  const groups = tree.map(({ branch, name, items }) => {
    const assignments = byPath.get(pathKey([branch, name])) ?? []
    const ids = new Set(assignments.flatMap((row) => (row.taskId ? [row.taskId] : [])))
    const duplicates = occurrences(items)
    const leaves = [...new Set(items)].map((operation): LiveItem => {
      const item: LiveItem = { name: operation, state: '待核实', taskIds: [] }
      if (duplicates.get(operation) !== 1) return { ...item, finding: '同一分组内操作重名' }
      const row = assignments.find((entry) => entry.title === operation)
      const observation = reviewedCatalog[branch]?.[name]?.[operation]
      if (review && observation && Object.hasOwn(observation, 'link')) {
        const matches = independent.get(operation) ?? []
        if (matches.length > 1 || names.get(operation) !== 1) item.finding = '名称有歧义，需核对操作归属'
        else {
          const { result, taskIds, groupId } = review(operation, observation, matches[0])
          if (groupId) {
            item.routeTaskId = groupId
            ids.add(groupId)
          }
          for (const id of taskIds) ids.add(id)
          Object.assign(item, result, { taskIds })
        }
      }
      if (row) {
        if (row.taskId && !item.taskIds.includes(row.taskId)) item.taskIds.push(row.taskId)
        if (row.decision === '搁置' || row.decision === '放弃') {
          if (!observation || !review)
            Object.assign(item, { state: '仅规划', source: '本轮决定', finding: '已' + row.decision })
        } else if (row.taskId && row.role) {
          const result = deliveryResult(tasks.get(row.taskId)!, row.role)
          if (!review || !observation || (row.role === 'delivery' && result.state !== '待核实'))
            Object.assign(item, result)
        } else if (!review || !observation)
          Object.assign(item, { state: '仅规划', source: '本轮安排', finding: '尚未关联工作' })
      }
      return item
    })
    return { branch, name, items: leaves, taskIds: [...ids] }
  })
  const bindings = Object.values(state.engineering ?? {}).filter((b) => b.project === project && b.continuation)
  const point = pickup(local, state.engineering, project)
  const currentId = bindings.length ? point?.current.id : route?.cursor || state.continuity?.current || state.focus
  let current: string[] = []
  if (currentId && bindings.length <= 1 && tasks.has(currentId) && !point?.stack.length) {
    const assigned = round.find((row) => row.taskId === currentId)
    const code = route && [...route.links].find(([, task]) => task.id === currentId)?.[0]
    const path = assigned?.path ?? (code && positions[code])
    const matches = groups.filter((group) =>
      path ? group.branch === path[0] && group.name === path[1] : group.taskIds.includes(currentId),
    )
    if (matches.length === 1) {
      current = [matches[0].branch, matches[0].name]
      if (!matches[0].taskIds.includes(currentId)) matches[0].taskIds.push(currentId)
    }
  }
  return { groups, round, current, version }
}

export function useLiveMap(project: () => string, tasks: () => Task[]) {
  const snapshot = shallowRef<FunctionMapView>()
  const loading = ref(false)
  const unavailable = ref(false)
  const map = computed(() =>
    snapshot.value && snapshot.value.project === project() ? projectMap(snapshot.value, tasks()) : empty(),
  )
  const enabled = computed(() => (native && state.allowCLI !== false && state.allowTasks !== false ? project() : ''))
  let generation = 0
  let timeout: number | undefined
  let debounce: number | undefined
  let polling: number | undefined
  let latest = 0
  let fingerprint = ''

  function clear() {
    snapshot.value = undefined
    fingerprint = ''
    unavailable.value = true
  }
  function cancelRequest() {
    generation++
    window.clearTimeout(timeout)
    timeout = undefined
    loading.value = false
  }
  function stop() {
    cancelRequest()
    window.clearTimeout(debounce)
    debounce = undefined
    window.clearInterval(polling)
    window.removeEventListener('focus', refresh)
    document.removeEventListener('visibilitychange', refreshVisible)
    latest = 0
    clear()
  }
  // WKWebView can report hidden even when the user opens the map.
  function refreshVisible() {
    if (!document.hidden) void refresh()
  }
  async function refresh() {
    const key = enabled.value
    if (!key || timeout !== undefined) return
    window.clearTimeout(debounce)
    debounce = undefined
    const ticket = ++generation
    loading.value = !snapshot.value
    timeout = window.setTimeout(() => {
      generation++
      timeout = undefined
      clear()
      loading.value = false
    }, 5000)
    try {
      if (!available()) throw Error()
      const result = await desktop.functionMap(key)
      if (ticket !== generation) return
      if (!valid(result, key) || (!result.groups.length && !result.round.length)) return clear()
      if (result.version < latest) return
      latest = result.version
      // Binding eligibility may change without a round revision.
      const next = JSON.stringify(result)
      if (next !== fingerprint) {
        snapshot.value = result
        fingerprint = next
      }
      unavailable.value = false
    } catch {
      if (ticket === generation) clear()
    } finally {
      if (ticket === generation) {
        window.clearTimeout(timeout)
        timeout = undefined
        loading.value = false
      }
    }
  }
  // Committed workspace snapshots replace the task list. Coalesce updates
  // while keeping evidence and status reactive without a deep watcher.
  function scheduleRefresh() {
    if (!enabled.value) return
    window.clearTimeout(debounce)
    debounce = window.setTimeout(() => {
      debounce = undefined
      cancelRequest()
      void refresh()
    }, 200)
  }
  const scope = computed(() => {
    const key = enabled.value
    if (!key) return ''
    const slots = Object.keys(state.engineering ?? {}).filter((slot) => state.engineering?.[slot].project === key)
    return JSON.stringify([key, state.continuity?.projects[key], slots.sort()])
  })
  watch(
    scope,
    (key) => {
      stop()
      if (!key) return
      unavailable.value = false
      window.addEventListener('focus', refresh)
      document.addEventListener('visibilitychange', refreshVisible)
      polling = window.setInterval(refreshVisible, 10000)
      void refresh()
    },
    { immediate: true, flush: 'sync' },
  )
  watch([scope, tasks, () => tasks().length, () => state.engineering], ([key], [previous]) => {
    if (key === previous) scheduleRefresh()
  })
  onScopeDispose(stop)
  return { map, loading, unavailable }
}
