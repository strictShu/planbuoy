import { computed } from 'vue'
import { state as s } from '../../stores/workspace'
import { logProject, pendingOnly } from '../../stores/view'
import { task } from '../../stores/tasks'

export const logs = computed(() =>
  s.logs.filter(
    (l) =>
      (!logProject.value || (l.project ?? task(l.id)?.project) === logProject.value) &&
      (!pendingOnly.value || task(l.id)?.status === '等我确认'),
  ),
)
