import { computed, onScopeDispose, reactive, shallowRef, watch } from 'vue'
import { native } from './state'

type Status = '已核对' | '变化待核实' | '不可用' | '未关联'
export type SourceRow = { name: string; text: string; line: number; state: Status }
type Chapter = { title: string; section: string; state: Status; rows: SourceRow[] }
const blank = (state: Status): Chapter => ({ title: '', section: '', state, rows: [] })

function chapter(value: Chapter | null): Chapter {
  if (!value || value.state === '未关联') return blank('未关联')
  if (value.state === '不可用') return { ...blank('不可用'), title: value.title || '', section: value.section || '' }
  if (!['已核对', '变化待核实'].includes(value.state) || !value.title || !value.section ||
      !Array.isArray(value.rows) || !value.rows.length) return blank('不可用')
  const names = new Set<string>()
  for (const row of value.rows) {
    if (!row?.name || names.has(row.name) || typeof row.text !== 'string' || !Number.isSafeInteger(row.line))
      return blank('不可用')
    const removed = row.state === '不可用' && row.line === 0 && !row.text
    if (!removed && (!(row.line > 0) || !['已核对','变化待核实'].includes(row.state))) return blank('不可用')
    names.add(row.name)
  }
  return value
}

// Chapter contents live only for the lifetime of this view, outside the workspace.
export function useKnowledge(key: () => string) {
  const source = shallowRef(blank('未关联'))
  const busy = shallowRef(false)
  const byName = computed(() => new Map(source.value.rows.map(row => [row.name, row])))
  const changes = computed(() => source.value.rows.filter(row => row.state !== '已核对'))
  let request = 0

  async function refresh() {
    const project = key()
    const ticket = ++request
    if (!project || !native || !window.wails?.Call?.ByName) {
      source.value = blank('未关联')
      busy.value = false
      return
    }
    busy.value = true
    let result: Chapter
    try {
      result = chapter(await window.wails.Call.ByName('main.Store.Knowledge', project))
    } catch {
      result = blank('不可用')
    }
    if (ticket === request && key() === project) {
      source.value = result
      busy.value = false
    }
  }
  watch(key, () => {
    source.value = blank('未关联')
    void refresh()
  }, { immediate: true, flush: 'sync' })
  onScopeDispose(() => {
    request++
    source.value = blank('未关联')
  })
  return reactive({ source, byName, changes, busy, refresh })
}

export type Knowledge = ReturnType<typeof useKnowledge>
