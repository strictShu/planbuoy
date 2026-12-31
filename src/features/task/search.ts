import { computed, ref, watch, nextTick } from 'vue'
import { query } from '../../stores/view'
import { state as s } from '../../stores/workspace'

const searchTerm = computed(() => query.value.trim().toLowerCase())
export const results = computed(() =>
  !searchTerm.value
    ? s.tasks
    : s.tasks.filter((t) =>
        [t.title, t.project, t.agent, t.note, t.next, t.id, ...t.modules]
          .join(' ')
          .toLowerCase()
          .includes(searchTerm.value),
      ),
)
// Keep the full match set for lookup, but mount more rows only near the edge.
export const searchBatch = 40
export const searchLimit = ref(searchBatch)
export const searchBody = ref<HTMLElement>()
watch(searchTerm, () => {
  searchLimit.value = searchBatch
  searchBody.value?.scrollTo(0, 0)
})
export function moreResults() {
  const box = searchBody.value
  if (box && box.scrollHeight - box.scrollTop - box.clientHeight < 400)
    searchLimit.value = Math.min(results.value.length, searchLimit.value + searchBatch)
}
export function lastResult(e: KeyboardEvent) {
  if (!(e.target instanceof HTMLButtonElement) || !results.value.length) return
  e.preventDefault()
  searchLimit.value = results.value.length
  nextTick(() => {
    if (document.hasFocus() && document.activeElement === e.target)
      searchBody.value?.querySelector<HTMLButtonElement>('[role=listitem]:last-child > .result')?.focus()
  })
}
