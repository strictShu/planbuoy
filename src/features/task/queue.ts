import { computed, ref, nextTick, watch } from 'vue'
import { fromPanel, project, filter, selection, panel, modal, page, showFilters, peek, clock } from '../../stores/view'
import { panelScope } from './panel'
import { state as s, type Task } from '../../stores/workspace'
import { projectTasks } from '../../stores/tasks'

const basis = computed(() => (fromPanel.value ? panelScope(s.tasks) : project.value ? projectTasks.value : s.tasks))
export const filters = ['未完成', '进行中', '等我确认', '已阻塞', '已完成', '全部']
const matchesFilter = (t: Task, filter: string) =>
  filter === '全部' || (filter === '未完成' ? t.status !== '已完成' : t.status === filter)
export const filterCounts = computed(() => {
  const counts = new Map<string, number>()
  for (const t of basis.value) counts.set(t.status, (counts.get(t.status) || 0) + 1)
  counts.set('全部', basis.value.length)
  counts.set('未完成', basis.value.length - (counts.get('已完成') || 0))
  return counts
})
const groups = computed(() => {
  const buckets = new Map<string, Task[]>()
  for (const t of basis.value) {
    if (!matchesFilter(t, filter.value)) continue
    const key = t.id === s.focus ? '个人主线' : t.status
    if (!buckets.has(key)) buckets.set(key, [])
    buckets.get(key)!.push(t)
  }
  return ['个人主线', '等我确认', '进行中', '已阻塞', '待办', '已完成']
    .filter((title) => buckets.has(title))
    .map((title) => ({ title, list: buckets.get(title)! }))
})
export const rows = computed(() => groups.value.flatMap((g) => g.list))
export const chosen = computed(() => rows.value.find((t) => t.id === selection.value) || rows.value[0])
// Keep navigation on the full list. Spacer heights preserve the native scrollbar.
const top = ref(0)
const viewport = ref(810)
const compactRows = ref(false)
export function measureQueue() {
  if (!panel.value) return
  top.value = panel.value.scrollTop
  viewport.value = panel.value.clientHeight
  const compact = window.matchMedia('(max-height: 680px)').matches
  if (compact === compactRows.value) return
  const prior = document.activeElement
  compactRows.value = compact
  if (!(prior instanceof HTMLButtonElement) || !prior.matches('.taskrow.picked') || !document.hasFocus()) return
  const id = prior.dataset.taskId
  nextTick(() => {
    if (
      !prior.isConnected &&
      id === chosen.value?.id &&
      document.activeElement === document.body &&
      document.hasFocus()
    )
      panel.value?.querySelector<HTMLButtonElement>('.taskrow.picked')?.focus({ preventScroll: true })
  })
}
watch(
  panel,
  (node, _, cleanup) => {
    if (!node) return
    const observer = new ResizeObserver(measureQueue)
    observer.observe(node)
    cleanup(() => observer.disconnect())
    measureQueue()
  },
  { flush: 'post' },
)
const pitch = computed(() => (compactRows.value ? 62 : 71))
const layout = computed(() => {
  let offset = 0
  return groups.value.map((g) => {
    offset += compactRows.value ? 39 : 45
    const start = offset
    offset += g.list.length * pitch.value
    return { ...g, start }
  })
})
type VisibleGroup = (typeof layout.value)[number] & { before: number; after: number; visible: Task[] }
export const visibleGroups = computed<VisibleGroup[]>((previous) => {
  const groups = layout.value
  const result: VisibleGroup[] = []
  let same = previous?.length === groups.length
  for (const [index, g] of groups.entries()) {
    const step = pitch.value
    const first = Math.min(g.list.length, Math.max(0, Math.floor((top.value - g.start) / step) - 4))
    const end = Math.min(g.list.length, Math.max(first, Math.ceil((top.value + viewport.value - g.start) / step) + 4))
    const before = first * step,
      after = (g.list.length - end) * step
    const old = previous?.[index]
    if (old && old.list === g.list && old.before === before && old.after === after && old.start === g.start) {
      result.push(old)
    } else {
      same = false
      result.push({ ...g, before, after, visible: g.list.slice(first, end) })
    }
  }
  return same && previous ? previous : result
})
export function reveal(focusRow = false) {
  const node = panel.value
  if (!node || !chosen.value) return
  for (const g of layout.value) {
    const i = g.list.indexOf(chosen.value)
    if (i < 0) continue
    const y = g.start + i * pitch.value
    if (y < node.scrollTop) node.scrollTop = i ? y : y - (compactRows.value ? 39 : 45)
    else if (y + pitch.value > node.scrollTop + node.clientHeight) node.scrollTop = y + pitch.value - node.clientHeight
    measureQueue()
    if (focusRow) {
      const id = chosen.value.id,
        prior = document.activeElement
      nextTick(() => {
        if (!document.hasFocus() || modal.value || id !== chosen.value?.id || node !== panel.value) return
        if (document.activeElement === prior || document.activeElement === document.body)
          node.querySelector<HTMLButtonElement>('.taskrow.picked')?.focus({ preventScroll: true })
      })
    }
    return
  }
}
watch(
  [
    () => page.value === 0 && chosen.value?.id,
    () => page.value === 0 && rows.value.indexOf(chosen.value),
    panel,
    compactRows,
    filter,
    project,
  ],
  () => reveal(),
  { flush: 'post' },
)
export function applyFilter(f: string) {
  fromPanel.value = false
  filter.value = f
  showFilters.value = false
  selection.value = ''
}
export function move(delta: number) {
  const nodes = rows.value
  const index = nodes.findIndex((t) => t.id === chosen.value?.id)
  const target = nodes[Math.max(0, Math.min(nodes.length - 1, index + delta))]
  if (target) selection.value = target.id
  nextTick(() => reveal(true))
}
watch(
  () => page.value === 0 && chosen.value?.id,
  () => {
    peek.value?.scrollTo(0, 0)
    clock.value = Date.now()
  },
)
