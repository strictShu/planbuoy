import { computed, ref, watch, nextTick } from 'vue'
import { project, lens, selection, busy, modal, input, session, graphSelect } from '../../stores/view'
import {
  type Model,
  linkNode,
  renameNode,
  renameCapability,
  reviewMerge,
  structureRequest,
  type Point,
} from './structure'
import { state as s, type Task } from '../../stores/workspace'
import { diagramText, renameDraft, renameError, diagramOriginalText } from './draft'
import { displayProject } from '../project/labels'
import { task, projectTasks, current } from '../../stores/tasks'
import { atlas, go, snapshotPage, trail, visit } from '../workspace/navigation'
import { change, message } from '../../stores/transactions'
import { open, close } from '../workspace/dialogs'
import { panorama } from './panorama'
import { copy } from '../../services/desktop'

const diagramKey = computed(() => JSON.stringify([project.value, lens.value]))
export const model = computed<Model>(() => s.diagrams?.[diagramKey.value] || { text: '', offsets: {} })
export const exampleText = computed(() =>
  lens.value === 'product'
    ? '工作接续 > 讨论与插单\n工作接续 > 个人草稿\n项目管理 > 路线和任务\n项目管理 > 资料'
    : '收到请求 → 核对需求 → 接受办理 → 反馈结果\n收到请求 → 核对需求 → 退回补充 → 再次提交',
)
let diagramBefore = ''
export const confirmUnlink = ref(false)
export const mergePanel = ref<HTMLElement>()
export const mergePage = ref(0)
export const activeMerge = ref('')
const mergeSize = 8
const mergeChoices = ref<Record<string, string>>({})
function clearMerge() {
  mergePage.value = 0
  activeMerge.value = ''
  mergeChoices.value = {}
  confirmUnlink.value = false
}
watch(diagramText, clearMerge, { flush: 'sync' })
export function chooseMerge(from: string, choice: string) {
  const choices = { ...mergeChoices.value }
  const prefix = from.slice(0, -1) + ','
  for (const path of Object.keys(choices)) {
    if (path.startsWith(prefix)) delete choices[path]
  }
  choices[from] = choice
  mergeChoices.value = choices
  confirmUnlink.value = false
}
export function mergePath(path: string) {
  const parts: string[] = JSON.parse(path)
  if (lens.value === 'product') parts[0] = displayProject(parts[0])
  return parts.join(lens.value === 'process' ? ' → ' : ' > ')
}
export async function bindNode(p: string, view: string, path: string, id: string, bind: boolean) {
  const t = task(id)
  if (!t || p !== project.value || view !== lens.value || atlas.value?.snapshot().picked !== path) return
  const next = linkNode(model.value, p, view, path, t, bind)
  if (!next) return
  const key = diagramKey.value
  await change(
    () => {
      s.diagrams = { ...s.diagrams, [key]: next }
    },
    bind ? '已关联任务' : '已解除关联',
  )
}
export function locateNode(t: Task, view: string, path: string) {
  go(2, t.project, path)
  selection.value = t.id
  lens.value = view
}
export function beginRename(path: string, name: string, automatic: boolean) {
  if (busy.value || modal.value || !project.value || !['product', 'process'].includes(lens.value)) return
  if (automatic ? lens.value !== 'product' : atlas.value?.snapshot().picked !== path) return
  renameDraft.value = {
    key: diagramKey.value,
    path,
    oldName: name,
    value: name,
    automatic,
    before: JSON.stringify(model.value),
  }
  renameError.value = ''
  open('rename')
  nextTick(() => input.value?.select())
}
export async function saveRename() {
  if (busy.value || session.composing || modal.value !== 'rename') return
  const edit = renameDraft.value
  if (diagramKey.value !== edit.key || JSON.stringify(model.value) !== edit.before) {
    renameError.value = '结构已变化，请重新选择节点。'
    return
  }
  const canvas = atlas.value?.snapshot()
  let next: Model
  let moved: ReturnType<typeof renameNode> | undefined
  try {
    if (edit.automatic) {
      const groups = panorama(project.value, projectTasks.value).groups
      next = renameCapability(model.value, groups, edit.path, edit.oldName, edit.value)
    } else {
      moved = renameNode(model.value, project.value, lens.value === 'process', edit.path, edit.oldName, edit.value)
      next = moved.model
    }
  } catch (error) {
    renameError.value = (error as Error).message
    return
  }
  const saved = await change(() => {
    s.diagrams = { ...s.diagrams, [edit.key]: next }
  }, '名称已保存')
  if (!saved) renameError.value = '保存失败，请核对最新结构后重试。'
  if (moved && canvas && diagramKey.value === edit.key) await restoreDiagram(canvas, moved.migration, saved)
  if (saved) close(true)
}
async function restoreDiagram(
  canvas: ReturnType<typeof snapshotPage>['canvas'],
  migration: Map<string, string>,
  saved: boolean,
) {
  if (saved) {
    for (const item of trail.value) {
      if (item.page !== 2 || item.project !== project.value || item.lens !== lens.value) continue
      item.graph = migration.get(item.graph) ?? ''
      if (item.canvas) item.canvas.picked = item.graph
    }
  }
  if (!canvas?.picked) return
  graphSelect.value = saved ? (migration.get(canvas.picked) ?? '') : canvas.picked
  visit.value++
  await nextTick()
  atlas.value?.restore({ ...canvas, picked: graphSelect.value })
}
export function editDiagram() {
  clearMerge()
  diagramBefore = JSON.stringify(model.value)
  diagramOriginalText.value = diagramText.value = model.value.text
  open('diagram')
}
export const diagramReview = computed(() => {
  try {
    return {
      result: reviewMerge(model.value, diagramText.value, lens.value === 'process', project.value, mergeChoices.value),
    }
  } catch (error) {
    return { error: (error as Error).message }
  }
})
const mergeRows = computed(() => diagramReview.value.result?.rows ?? [])
export const mergePages = computed(() => Math.ceil(mergeRows.value.length / mergeSize))
export const pendingRows = computed(() => mergeRows.value.filter((row) => row.required && !row.choice))
export const visibleMerge = computed(() =>
  mergeRows.value.slice(mergePage.value * mergeSize, (mergePage.value + 1) * mergeSize),
)
export function showMergePage(page: number) {
  mergePage.value = page
  activeMerge.value = ''
}
export async function showPending() {
  const first = pendingRows.value[0]
  if (!first) return
  showMergePage(Math.floor(mergeRows.value.indexOf(first) / mergeSize))
  activeMerge.value = first.from
  await nextTick()
  const row = Array.from(mergePanel.value?.querySelectorAll<HTMLElement>('.mergeRow') ?? []).find(
    (el) => el.dataset.from === first.from,
  )
  const select = row?.querySelector('select')
  select?.focus({ preventScroll: true })
  select?.scrollIntoView({ block: 'center', inline: 'nearest' })
}
watch(mergePages, (pages) => {
  if (mergePage.value >= pages) showMergePage(Math.max(0, pages - 1))
})
export const needsRemoval = computed(() => {
  const review = diagramReview.value.result
  return !!review && !review.pending && !review.conflict && !!(review.lost.length || review.removedMetadata.length)
})
export async function copyStructureRequest() {
  try {
    await copy(structureRequest(lens.value === 'process'))
    message('已复制整理请求，可粘贴给智能体。未附带项目内容')
  } catch {
    message('复制失败，请检查剪贴板')
  }
}
export const canSaveDiagram = computed(() => {
  const review = diagramReview.value.result
  return !!review?.changed && !review.pending && !review.conflict && (!needsRemoval.value || confirmUnlink.value)
})
export async function saveDiagram(offsets?: Record<string, Point>) {
  if (busy.value) return
  const key = diagramKey.value
  if (!offsets && JSON.stringify(model.value) !== diagramBefore) return message('结构已变化，请复制文字后重新核对')
  const review = offsets ? undefined : diagramReview.value.result
  if (!offsets && !canSaveDiagram.value) return
  const next = offsets ? { ...model.value, offsets } : review?.model
  if (!next) return
  const canvas = review && atlas.value?.snapshot()
  const saved = await change(
    () => {
      s.diagrams = { ...s.diagrams, [key]: next }
    },
    offsets ? '位置已保存' : '结构已保存',
  )
  if (review && diagramKey.value === key) {
    await restoreDiagram(canvas, review.migration, saved)
    if (saved) close(true)
  }
}
export function updateLink(from: string, to: string) {
  const list = s.links[current.value] || []
  const index = list.findIndex((e) => e[0] === from && e[1] === to)
  change(
    () => {
      s.links[current.value] = index === -1 ? [...list, [from, to]] : list.filter((_, i) => i !== index)
    },
    index === -1 ? '已添加模块连线' : '已移除模块连线',
  )
}
