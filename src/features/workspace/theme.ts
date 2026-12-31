import { Monitor, Sun, Moon } from 'lucide-vue-next'
import { ref, computed } from 'vue'
import { state as s } from '../../stores/workspace'
import { change } from '../../stores/transactions'

export const themes = [
  { value: 'system', title: '跟随系统', icon: Monitor },
  { value: 'light', title: '浅色', icon: Sun },
  { value: 'dark', title: '深色', icon: Moon },
] as const
const sys = window.matchMedia('(prefers-color-scheme: dark)')
const sysDark = ref(sys.matches)
sys.addEventListener('change', (e) => (sysDark.value = e.matches))
export const dark = computed(() => (s.theme === 'system' ? sysDark.value : s.theme === 'dark'))
export const themeInfo = computed(() => themes.find((t) => t.value === s.theme) || themes[0])
export const showTheme = ref(false)
export const themeSet = (value: typeof s.theme) => {
  showTheme.value = false
  change(() => (s.theme = value))
}
