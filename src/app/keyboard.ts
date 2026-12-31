import { session, modal, collapse, showFilters, page } from '../stores/view'
import { open, close } from '../features/workspace/dialogs'
import { navigate, back } from '../features/workspace/navigation'
import { showTheme } from '../features/workspace/theme'
import { move, rows, chosen } from '../features/task/queue'
import { handoff } from '../features/agent/handoff'
import { edit, save } from '../features/task/editor'
import { quickCapture } from '../features/inbox/actions'

export function keydown(e: KeyboardEvent) {
  if (session.closing || e.isComposing || e.keyCode === 229) return
  if (
    !modal.value &&
    !e.metaKey &&
    !e.ctrlKey &&
    !e.altKey &&
    !(e.target as Element)?.closest?.('input,textarea,select,[contenteditable]')
  ) {
    if (e.key === '[') {
      collapse.value = !collapse.value
      return
    }
    if (/^[1-5]$/.test(e.key)) {
      e.preventDefault()
      if (e.key === '5') open('settings')
      else navigate([6, 1, 7, 4][Number(e.key) - 1])
      return
    }
  }
  if (!modal.value && e.altKey && e.key === 'ArrowLeft' && !(e.target as Element)?.closest?.('input,textarea,select')) {
    e.preventDefault()
    back()
    return
  }
  if ((e.target as Element)?.closest?.('.continuity input, .continuity textarea, header select')) return
  if (e.key === 'Escape' && showTheme.value) {
    showTheme.value = false
    return
  }
  if (e.key === 'Escape' && showFilters.value) {
    showFilters.value = false
    return
  }
  if (!modal.value && page.value === 0 && !e.altKey && !e.isComposing && !showFilters.value && !showTheme.value) {
    if (!e.metaKey && !e.ctrlKey && ['Home', 'End'].includes(e.key)) {
      e.preventDefault()
      move(e.key === 'End' ? rows.value.length : -rows.value.length)
      return
    }
    if (!e.metaKey && !e.ctrlKey && ['j', 'k', 'ArrowUp', 'ArrowDown'].includes(e.key)) {
      e.preventDefault()
      move(['j', 'ArrowDown'].includes(e.key) ? 1 : -1)
      return
    }
    if (e.key === 'Enter' && chosen.value && (e.metaKey || e.ctrlKey)) {
      e.preventDefault()
      handoff(chosen.value)
      return
    }
    if (
      e.key === 'Enter' &&
      chosen.value &&
      !document.activeElement?.closest('.reading summary') &&
      (!(document.activeElement instanceof HTMLButtonElement) || document.activeElement.closest('.taskrow'))
    ) {
      e.preventDefault()
      edit(chosen.value)
      return
    }
  }
  if (e.key === 'Escape') {
    close()
    return
  }
  if (!(e.metaKey || e.ctrlKey)) return
  if (e.key === 'Enter' && modal.value === 'edit') {
    e.preventDefault()
    save()
    return
  }
  if (modal.value) return
  if (['k', 'n'].includes(e.key.toLowerCase())) {
    e.preventDefault()
    if (e.key.toLowerCase() === 'n') quickCapture()
    else open('search')
  }
}
