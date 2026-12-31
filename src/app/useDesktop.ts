import { watch, nextTick, onMounted } from 'vue'
import {
  modal,
  draft,
  session,
  busy,
  interruption,
  fromPanel,
  filter,
  peek,
  ready,
  lastViewed,
  rendered,
  clock,
  showFilters,
  fatal,
} from '../stores/view'
import { docID } from '../features/knowledge/draft'
import { assigning } from '../features/inbox/assignment'
import { source } from '../features/project/draft'
import { native, editing, flushLocal, desktop, readLocal, onDesktop } from '../services/desktop'
import { hasEdits, open } from '../features/workspace/dialogs'
import { message, syncWorkspace } from '../stores/transactions'
import { quickCapture } from '../features/inbox/actions'
import { go, toRoute, showTask } from '../features/workspace/navigation'
import { task } from '../stores/tasks'
import { load } from '../stores/workspace'
import { showTheme } from '../features/workspace/theme'
import { keydown } from './keyboard'

export function useDesktop() {
  let editorQueue = Promise.resolve()
  watch(
    () =>
      modal.value === 'document'
        ? docID.value
        : modal.value === 'assign'
          ? assigning.value?.id || ''
          : modal.value === 'source'
            ? source.value.task
            : modal.value === 'edit'
              ? draft.value?.id || ''
              : '',
    (id) => {
      if (native) editorQueue = editorQueue.then(() => editing(id)).catch(console.error)
    },
    { flush: 'sync' },
  )
  const generation = Number(new URLSearchParams(location.search).get('desk'))
  async function prepareClose(id: number) {
    if (id !== generation || session.closing) return
    session.closing = true
    const root = document.querySelector<HTMLElement>('.app')!
    let problem = ''
    if (busy.value) problem = '正在保存，已取消关闭。请保存完成后重试'
    else if (session.composing || hasEdits() || interruption.value)
      problem = '已取消关闭，请先保存或明确放弃还没提交的文字'
    else {
      root.inert = true
      try {
        await nextTick()
        await editorQueue
        await flushLocal()
      } catch {
        problem = '草稿未能写入，已取消关闭。请复制备份或重试'
      }
    }
    try {
      await desktop.finishClose(generation, !problem)
    } catch {
      problem = '未能确认关闭，文字已保留，请重试'
    }
    if (problem) {
      root.inert = false
      session.closing = false
      message(problem)
    }
  }
  function trayRoute({ kind, value }: { kind: string; value: string }) {
    if (kind === 'restore' || session.closing) return
    if (busy.value || hasEdits() || session.composing || interruption.value) {
      message('请先保存或取消当前编辑')
      return
    }
    if (kind === 'capture') return quickCapture()
    if (kind === 'search') return open('search')
    if (kind === 'home' || kind === 'open' || (kind === 'task' && !value)) return go(6)
    if (kind === 'route') return toRoute(value)
    if (kind === 'settings') {
      open('settings')
      return
    }
    if (kind === 'status') {
      go(0)
      fromPanel.value = true
      filter.value = value
      return
    }
    const target = task(value)
    if (!target) return message('任务已变更，请重新打开菜单栏')
    showTask(target)
    nextTick(() => peek.value?.scrollTo(0, 0))
  }
  onMounted(async () => {
    try {
      await load()
      ready.value = true
      // Browsing history is only used by the explicit task-list entry.
      if (native) lastViewed.value = await readLocal('').catch(() => '')
      session.trackBrowse = true
      if (native) {
        onDesktop('workspace-changed', syncWorkspace)
        window.addEventListener('focus', syncWorkspace)
        await editing('')
        onDesktop('prepare-close', (e: { data: number }) => prepareClose(e.data))
        onDesktop('cancel-close', () => {
          session.closing = false
          document.querySelector<HTMLElement>('.app')!.inert = false
        })
        onDesktop('tray-route', (e: { data: { kind: string; value: string } }) => trayRoute(e.data))
        document.addEventListener('compositionstart', () => (session.composing = true))
        document.addEventListener('compositionend', () => (session.composing = false))
        const initial = await desktop.ready(generation)
        await syncWorkspace()
        rendered.value = true
        trayRoute(initial)
        await nextTick()
        document.documentElement.dataset.deskReady = String(generation)
      } else rendered.value = true
      window.addEventListener('focus', () => (clock.value = Date.now()))
      document.addEventListener('click', (e) => {
        if (!(e.target as Element).closest('.filters')) showFilters.value = false
        if (!(e.target as Element).closest('.themePicker')) showTheme.value = false
      })

      document.addEventListener('keydown', keydown)
    } catch (e) {
      fatal.value = String(e)
    }
  })
}
