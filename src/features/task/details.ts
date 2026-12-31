import { computed, ref, watch } from 'vue'
import { index } from '../../stores/tasks'
import { chosen } from './queue'
import { linkedNodes } from '../structure/structure'
import { state as s } from '../../stores/workspace'
import { displayProject } from '../project/labels'
import { panorama } from '../structure/panorama'
import { peek, page } from '../../stores/view'

export const related = computed(() => index.value.projects.get(chosen.value?.project || '') || [])
export const chosenLinks = computed(() => {
  const t = chosen.value
  if (!t?.project) return []
  const links = linkedNodes(s.diagrams, t).map((link) => {
    const parts: string[] = JSON.parse(link.path)
    if (link.lens === 'product') parts[0] = displayProject(t.project)
    return { ...link, label: parts.join(link.lens === 'process' ? ' → ' : ' > '), automatic: false }
  })
  if (s.diagrams?.[JSON.stringify([t.project, 'product'])]?.text.trim()) return links
  const map = panorama(t.project, related.value)
  for (const group of map.groups) {
    if (!group.items.some((row) => row.task?.id === t.id)) continue
    const path = JSON.stringify(['capability', group.name, t.id])
    const label = group.displayName || group.name
    links.push({ lens: 'product', path, label, automatic: true })
  }
  return links
})
export const historyOpen = ref(false)
export const connectionsOpen = ref(false)
export function toggleDetails(event: Event, section: 'history' | 'connections') {
  const details = event.currentTarget
  // A queued toggle may arrive after a different task has replaced the reader.
  if (!(details instanceof HTMLDetailsElement) || !details.isConnected || !peek.value?.contains(details)) return
  if (section === 'history') historyOpen.value = details.open
  else connectionsOpen.value = details.open
}
watch(
  () => page.value === 0 && chosen.value?.id,
  () => {
    historyOpen.value = connectionsOpen.value = false
  },
)
export const history = computed(() => {
  const t = chosen.value
  if (!t) return []
  const saved = s.logs.filter((l) => l.id === t.id && l.note !== undefined && l.action !== '设为主线')
  const list = saved.map((l) => ({
    agent: l.action,
    details: l.note || l.next || '已保存状态',
    time: l.date,
  }))
  if (!list.length) list.push({ agent: t.agent, details: t.note || '任务已创建。', time: t.date })
  return list
})
export const relatedDone = computed(
  () => related.value.length - (index.value.pending.get(chosen.value?.project || '') || 0),
)
