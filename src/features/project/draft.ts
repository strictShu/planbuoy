import { ref } from 'vue'

export const intake = ref({ existing: false, summary: '', source: '', main: '', next: '' })
export const source = ref({ task: '', summary: '', reference: '' })
export const sourceBefore = ref('')
export function sourceDirty() {
  return JSON.stringify(source.value) !== sourceBefore.value
}
export const sourceVersion = ref(0)
