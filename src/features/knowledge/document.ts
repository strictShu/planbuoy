import { type Task, type DocumentLink } from '../../stores/workspace'
import { docID, docVersion, docPath, docSection, docTask, docDirty } from './draft'
import { confirm, busy } from '../../stores/view'
import { open, close } from '../workspace/dialogs'
import { message, change, record } from '../../stores/transactions'
import { native, desktop } from '../../services/desktop'

export function selectDocument(t: Task) {
  docID.value = t.id
  docVersion.value = t.date
  docPath.value = t.document?.location || ''
  docSection.value = t.document?.section || ''
  confirm.value = ''
}
export function openDocument(t: Task) {
  selectDocument(t)
  open('document')
}
export async function updateDocument(op: 'save' | 'remove' | 'check' | 'confirm') {
  const t = docTask.value
  if (!t || busy.value) return
  if (t.date !== docVersion.value) return message('任务已变化，请重新打开文档核对')
  const location = docPath.value.trim(),
    section = docSection.value.trim()
  let result: DocumentLink | undefined
  if (op === 'remove') {
    if (confirm.value !== 'remove') {
      confirm.value = 'remove'
      return
    }
  } else if (op === 'save') {
    if (!location || !section) return message('请填写文档位置和章节')
    if (location === t.document?.location && section === t.document?.section) return selectDocument(t)
    result = { location, section, state: '未核对', checkedAt: 0 }
  } else {
    if (docDirty.value || !t.document) return
    if (!native) return message('请在 Mac 工作台核对本地资料')
    busy.value = true
    try {
      result = await desktop.verifyDocument(t.id, t.date, location, section, op === 'confirm')
      if (!result || result.location !== location || result.section !== section) throw Error()
    } catch {
      message('未能核对，请重新打开任务')
      return
    } finally {
      busy.value = false
    }
  }
  const action = result ? '任务文档 · ' + result.state : '解除文档关联'
  if (
    await change(() => {
      t.document = result
      t.date = Math.max(Date.now(), t.date + 1)
      record(t, action)
    }, action)
  ) {
    selectDocument(t)
    if (!result) close(true)
  }
}
