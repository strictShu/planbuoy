import { ref, computed } from 'vue'
import { task } from '../../stores/tasks'

export const docID = ref('')
export const docTask = computed(() => task(docID.value))
export const docPath = ref(''),
  docSection = ref(''),
  docVersion = ref(0)
export const docDirty = computed(
  () =>
    docPath.value !== (docTask.value?.document?.location || '') ||
    docSection.value !== (docTask.value?.document?.section || ''),
)
