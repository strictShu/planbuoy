import { computed } from 'vue'
import { state as s } from '../../stores/workspace'
import { projectLabel } from '../home/home'

const projectNames = computed(() => new Map(s.projects.map((key) => [key, projectLabel(key, s.plans, s.projects)])))
export function displayProject(key: string) {
  return projectNames.value.get(key) ?? projectLabel(key, s.plans, s.projects)
}
