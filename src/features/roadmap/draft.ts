import { ref } from 'vue'

export const planForm = ref({ id: '', project: '', title: '', goal: '', source: '' })
export const planError = ref('')
export const initialPlan = ref('')
export function planChanged() {
  return JSON.stringify(planForm.value) !== initialPlan.value
}
