import { ref, computed } from 'vue'
import { type Task } from './workspace'

export const page = ref(6),
  project = ref(''),
  filter = ref('未完成'),
  modal = ref(''),
  query = ref(''),
  name = ref(''),
  newMod = ref(''),
  toast = ref(''),
  fatal = ref(''),
  busy = ref(false),
  ready = ref(false),
  rendered = ref(false),
  collapse = ref(false),
  graphSelect = ref(''),
  confirm = ref('')
export const input = ref<HTMLInputElement>(),
  draft = ref<Task>(),
  create = ref(false),
  panel = ref<HTMLElement>()
export const fromPanel = ref(false)
export const selection = ref('')
export const showFilters = ref(false)
export const peek = ref<HTMLElement>()
export const clock = ref(Date.now())
export const activeProjectPage = computed(() => !!project.value && page.value !== 4)
export const lens = ref('product')
export const logProject = ref('')
export const pendingOnly = ref(false)
export const interruption = ref('')
export const lastViewed = ref('')
export const session = { trackBrowse: false, closing: false, composing: false, refreshPending: false }
export const routeVisit = ref(0)
export const planId = ref('')
