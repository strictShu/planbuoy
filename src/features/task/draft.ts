import { ref, computed, watch } from 'vue'
import { type EvidenceInput, updateEvidence } from '../evidence/evidence'
import { type Task, state as s } from '../../stores/workspace'
import { create, draft, newMod } from '../../stores/view'
import { task } from '../../stores/tasks'
import { type Position } from '../roadmap/roadmap'

export const advanced = ref(false)
export const proofForm = ref<EvidenceInput>({})
const hasProofInput = computed(() => Object.values(proofForm.value).some((v) => v?.trim()))
export function withEvidence(t: Task, input: EvidenceInput) {
  const evidence = updateEvidence(t.evidence, input, t.agent, t.date)
  if (!evidence) return t
  return { ...t, evidence }
}
function comparableTask(t?: Task) {
  return t && JSON.stringify({ ...t, deps: [...t.deps].sort(), modules: [...t.modules].sort() })
}
export const dirty = computed(
  () =>
    hasProofInput.value ||
    (!create.value && draft.value && comparableTask(task(draft.value.id)) !== comparableTask(draft.value)),
)
export const detailNext = ref<HTMLTextAreaElement>()
export const proofDetails = ref<HTMLDetailsElement>()
export const proofText = ref<HTMLTextAreaElement>()
export const routeDraft = ref<Position>()
// Partition once per draft, not on every checkbox change.
export const originalDeps = ref(new Set<string>())
const eligibleDependencies = computed(() => {
  const item = draft.value
  if (!item) return []
  const prior: Task[] = [],
    rest: Task[] = []
  for (const t of s.tasks) {
    if (t.project !== item.project || depends(t.id, item.id)) continue
    if (originalDeps.value.has(t.id)) prior.push(t)
    else rest.push(t)
  }
  return prior.concat(rest)
})
export const dependencyLimit = ref(40)
export const dependencyQuery = ref('')
watch(dependencyQuery, () => {
  dependencyLimit.value = Math.max(40, originalDeps.value.size)
})
export const dependencyResults = computed(() => {
  const term = dependencyQuery.value.trim().toLowerCase()
  const selected = new Set(draft.value?.deps)
  const rows: Task[] = []
  let matches = 0
  let more = false
  for (const t of eligibleDependencies.value) {
    const match = !term || t.id.toLowerCase().includes(term) || t.title.toLowerCase().includes(term)
    if (match) matches++
    if (selected.has(t.id) || (match && matches <= dependencyLimit.value)) rows.push(t)
    else if (match) more = true
  }
  return { rows, matches, more }
})
export function depends(id: string, root: string, seen = new Set<string>()): boolean {
  if (id === root) return true
  if (seen.has(id)) return false
  seen.add(id)
  return task(id)?.deps.some((d) => depends(d, root, seen)) ?? false
}
export function toggle(list: string[], v: string) {
  const i = list.indexOf(v)
  if (i < 0) list.push(v)
  else list.splice(i, 1)
}
export function clearDependencies() {
  dependencyQuery.value = ''
  draft.value!.modules = []
  draft.value!.deps = []
}
export function addMod() {
  const m = newMod.value.trim()
  if (m && !draft.value!.modules.includes(m)) draft.value!.modules.push(m)
  newMod.value = ''
}
