import { dependencyLimit, originalDeps, dirty } from '../task/draft'
import { busy, modal, query, name, newMod, confirm, input, create, draft } from '../../stores/view'
import { searchLimit, searchBatch } from '../task/search'
import { nextTick } from 'vue'
import { message } from '../../stores/transactions'
import { docDirty } from '../knowledge/draft'
import { renameDraft, diagramText, diagramOriginalText } from '../structure/draft'
import { planChanged } from '../roadmap/draft'
import { intake, sourceDirty } from '../project/draft'
import { destination } from '../inbox/assignment'

let returnFocus: HTMLElement | null = null
export function open(type: string) {
  dependencyLimit.value = Math.max(40, originalDeps.value.size)
  if (busy.value) return
  if (!modal.value) returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
  searchLimit.value = searchBatch
  modal.value = type
  query.value = ''
  name.value = ''
  newMod.value = ''
  confirm.value = ''
  nextTick(() => input.value?.focus())
}
export function close(force = false) {
  if (busy.value) return
  if (!force && hasEdits() && confirm.value !== 'cancel') {
    confirm.value = 'cancel'
    message('有未保存的内容，再次关闭将放弃修改')
    return
  }
  modal.value = ''
  confirm.value = ''
  const origin = returnFocus
  returnFocus = null
  nextTick(() => {
    if (!modal.value && origin?.isConnected && document.hasFocus() && document.activeElement === document.body)
      origin.focus({ preventScroll: true })
  })
}
export function hasEdits() {
  return (
    (modal.value === 'document' && docDirty.value) ||
    (modal.value === 'rename' && renameDraft.value.value !== renameDraft.value.oldName) ||
    (modal.value === 'diagram' && diagramText.value !== diagramOriginalText.value) ||
    (modal.value === 'plan' && planChanged()) ||
    (modal.value === 'project' &&
      !!(name.value || intake.value.summary || intake.value.source || intake.value.main || intake.value.next)) ||
    (modal.value === 'assign' && !!destination.value) ||
    (modal.value === 'source' && sourceDirty()) ||
    (modal.value === 'edit' &&
      (dirty.value ||
        !!newMod.value ||
        (create.value &&
          !!(
            draft.value?.title ||
            draft.value?.next ||
            draft.value?.note ||
            draft.value?.reference ||
            draft.value?.intent ||
            draft.value?.question ||
            draft.value?.agent !== '我' ||
            draft.value?.modules.length ||
            draft.value?.deps.length
          ))))
  )
}
