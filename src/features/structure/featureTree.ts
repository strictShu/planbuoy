import type { Task } from '../../shared/models'
import type { LiveMap } from './liveMap'
import { checks } from '../evidence/evidence'

type Operation = LiveMap['groups'][number]['items'][number]
export type FeatureNode = {
  path: string[]
  key: string
  label: string
  children: FeatureNode[]
  items: Operation[]
  taskIds: string[]
  passed: number
  operation?: Operation
}

export function featureTree(map: LiveMap, title: string) {
  const nodes = new Map<string, FeatureNode>()
  function create(path: string[], parent?: FeatureNode, operation?: Operation) {
    const key = JSON.stringify(path)
    const node: FeatureNode = {
      path, key, label: path.at(-1) || title, children: [], items: [], taskIds: [], passed: 0, operation,
    }
    parent?.children.push(node)
    nodes.set(key, node)
    return node
  }
  const root = create([])
  for (const group of map.groups) {
    const branch = nodes.get(JSON.stringify([group.branch])) || create([group.branch], root)
    const section = create([group.branch, group.name], branch)
    section.taskIds = group.taskIds
    for (const item of group.items) {
      const leaf = create([...section.path, item.name], section, item)
      leaf.items = [item]
      leaf.taskIds = item.taskIds
    }
  }
  for (const node of [...nodes.values()].reverse()) {
    if (!node.operation) node.items = node.children.flatMap(child => child.items)
    if (node.path.length < 2) node.taskIds = [...new Set(node.children.flatMap(child => child.taskIds))]
    node.passed = node.items.filter(item => item.state === '验证通过' || item.state === '已完成').length
  }
  return { root, nodes }
}

// Prefer the specific operation within a group. A group binding alone is not evidence for every child.
export function featurePaths(map: LiveMap, taskId: string) {
  const paths: string[][] = []
  const routes: string[][] = []
  for (const group of map.groups) {
    const path = [group.branch, group.name]
    let found = false
    for (const item of group.items) {
      if (item.taskIds.includes(taskId)) paths.push([...path, item.name])
      else if (item.routeTaskId === taskId) routes.push([...path, item.name])
      else continue
      found = true
    }
    if (!found && group.taskIds.includes(taskId)) paths.push(path)
  }
  return paths.concat(routes)
}

export function taskProgress(task: Task, row?: LiveMap['round'][number]) {
  const results = checks(task.evidence)
  const verification = results.some(item => item.state === '待复验') ? '待复验'
    : results.some(item => item.state === '已实现') ? '待验证'
    : results.length ? (row?.role === 'step' ? '步骤通过' : '已验证') : ''
  const state = row?.decision === '搁置' || row?.decision === '放弃' ? '已' + row.decision : task.status
  return [state, verification].filter(Boolean).join(' · ')
}
