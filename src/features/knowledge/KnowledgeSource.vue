<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { ArrowUpRight, BookOpen, ChevronRight, FileWarning, RefreshCw, X } from 'lucide-vue-next'
import type { Knowledge } from './knowledge'
import type { Capability } from '../structure/panorama'
import type { Task } from '../../stores/workspace'

const props = defineProps<{
  project: string
  knowledge: Knowledge
  groups: Capability[]
  documents?: boolean
  templateOnly?: boolean
  target?: string
}>()
const emit = defineEmits<{ task: [task: Task] }>()
const source = computed(() => props.knowledge.source)
const changes = computed(() => props.knowledge.changes)
const dialog = ref<HTMLDialogElement>()
const visible = ref(false)
const selected = ref('')
const active = computed(() => props.knowledge.byName.get(selected.value))
const sourceGroups = computed(() => props.groups.filter(group => (group.sourceName || group.name) === selected.value))
const renamed = computed(() => sourceGroups.value.map(g => g.displayName || g.name).filter(name => name !== selected.value))
const affected = computed(() => {
  const rows = sourceGroups.value.flatMap(group => group.items.filter(row => row.task))
  return [...new Map(rows.map(row => [row.task!.id, row])).values()]
})
const status = computed(() => {
  if (props.knowledge.busy) return '核对中…'
  if (source.value.state === '未关联' && props.templateOnly) return '模板 · 未关联'
  if (changes.value.length) return '变化待核实 · ' + changes.value.length + ' 项'
  return source.value.state
})
const heading = computed(() => [source.value.title, source.value.section].filter(Boolean).join(' / '))
const defaultName = () => changes.value[0]?.name || source.value.rows[0]?.name || ''
function locate() {
  dialog.value?.querySelector('[aria-current=true]')?.scrollIntoView({ block: 'center' })
}
async function choose(name: string) {
  selected.value = name
  await nextTick()
  locate()
}
async function open(name = '') {
  if (props.knowledge.busy) return
  visible.value = true
  selected.value = name || defaultName()
  await nextTick()
  dialog.value?.showModal()
  await props.knowledge.refresh()
  if (dialog.value?.open) await choose(name || defaultName())
}
async function recheck() {
  await props.knowledge.refresh()
  if (dialog.value?.open) await choose(changes.value[0]?.name || selected.value || defaultName())
}
function jump(task: Task) {
  dialog.value?.close()
  emit('task', task)
}
watch(() => props.project, () => {
  dialog.value?.close()
  selected.value = ''
}, { flush: 'sync' })
defineExpose({ open })
</script>
<template>
  <div v-if="documents || templateOnly || source.state !== '未关联'" class="knowledgeBar"
    :class="{ library: documents }" :data-knowledge-state="source.state">
    <div v-if="documents" class="bookTitle">
      <BookOpen />
      <div><strong>{{ source.title || '项目知识库' }}</strong><p>{{ source.section || '本地文档' }}</p></div>
    </div>
    <button class="sourceLink" :title="heading || '项目知识库'" data-action="view-original"
      @click="open(target)" :disabled="knowledge.busy">
      <BookOpen v-if="!documents" />
      <span v-if="!documents && source.state==='已核对'">{{ source.section }}</span>
      <span v-else-if="!documents">知识库</span>
      <span class="sourceState" aria-live="polite">{{ status }}</span>
      <span v-if="documents && source.rows.length">查看原文</span>
      <ChevronRight />
    </button>
    <button data-action="recheck" title="重新核对" aria-label="重新核对" :disabled="knowledge.busy" @click="recheck"><RefreshCw /></button>
    <div v-if="documents && changes.length" class="changedList">
      <button v-for="row in changes" :key="row.name" @click="open(row.name)">
        <FileWarning />{{ row.name }} · {{ row.line ? '第 ' + row.line + ' 行' : '原行已删除' }}
      </button>
    </div>
  </div>
  <Teleport to=".app">
    <dialog ref="dialog" class="knowledgeReader" aria-label="知识库原文" :data-knowledge-state="source.state"
      @keydown.stop @pointerdown.stop @close="visible=false" @click.self="dialog?.close()">
      <div v-if="visible" class="readerInner">
        <div class="readerTop">
          <BookOpen />
          <div>
            <h2>{{ source.title || '项目知识库' }}</h2>
            <p>{{ source.section || '本地文档' }}<span class="sourceState" aria-live="polite">{{ status }}</span></p>
          </div>
          <button data-action="recheck" :disabled="knowledge.busy" @click="recheck"><RefreshCw />重新核对</button>
          <button title="关闭原文" aria-label="关闭原文" autofocus @click="dialog?.close()"><X /></button>
        </div>
        <template v-if="!knowledge.busy && source.rows.length">
          <div v-if="changes.length" class="changedList" aria-label="受影响能力">
            <FileWarning />原文变化
            <button v-for="row in changes" :key="row.name" :aria-pressed="row.name===selected" @click="choose(row.name)">
              {{ row.name }}{{ row.line ? '' : ' · 已删除' }}
            </button>
          </div>
          <div class="sourceRows" aria-label="章节上下文">
            <button v-for="row in source.rows" :key="row.name" :data-source-line="row.line"
              :aria-current="row.name===selected" :data-row-state="row.state" @click="choose(row.name)">
              <span class="lineNumber">{{ row.line || '—' }}</span>
              <span class="sourceName">{{ row.name }}<small v-if="row.state!=='已核对'">{{ row.line ? row.state : '原行已删除' }}</small></span>
              <span class="originalText">{{ row.line ? row.text : '当前章节已移除这一行。' }}</span>
            </button>
          </div>
          <div class="sourceFoot">
            <div v-if="active">
              <strong>{{ active.name }}</strong>
              <span v-if="renamed.length">图中名称 · {{ renamed.join('、') }}</span>
              <span v-if="active.line">第 {{ active.line }} 行</span>
              <span>{{ active.line ? active.state : '原行已删除' }}</span>
            </div>
            <div v-else>当前章节找不到「{{ selected }}」对应的原文行。</div>
            <div class="sourceTasks">
              <span>{{ active && active.state!=='已核对' ? '受影响工作' : '关联工作' }} {{ affected.length }}</span>
              <button v-for="row in affected" :key="row.task!.id" data-action="source-task" @click="jump(row.task!)">
                {{ row.entry?.step.code }} {{ row.title }}<ArrowUpRight />
              </button>
            </div>
          </div>
        </template>
        <p v-else class="emptySource">
          {{ knowledge.busy ? '正在读取章节…' : source.state==='不可用' ? '原文不可用。请核对本地文档及章节后重新核对。' : '当前项目尚未关联知识库原文。' }}
        </p>
      </div>
    </dialog>
  </Teleport>
</template>
<style scoped>
.knowledgeBar,.bookTitle,.readerTop,.readerTop p,.sourceFoot>div,.changedList {
  display:flex; align-items:center; gap:8px;
}
.knowledgeBar { min-width:0; gap:2px; color:var(--soft) }
.knowledgeBar.library { gap:12px; flex-wrap:wrap; padding:14px 6px; border-bottom:1px solid var(--border) }
.bookTitle { flex:1; min-width:150px; gap:12px }
.bookTitle p,.readerTop p { font-size:12px; color:var(--muted); margin:3px 0 0 }
.knowledgeBar button,.knowledgeReader button { padding:5px 7px; font-size:12px; color:var(--soft) }
.knowledgeBar svg,.knowledgeReader button svg { width:15px; height:15px }
.bookTitle>svg,.readerTop>svg { width:21px; height:21px; color:var(--teal,var(--icon-route)) }
.knowledgeBar .sourceLink { min-width:0 }
.sourceLink>span:first-of-type { max-width:15em; overflow:hidden; text-overflow:ellipsis }
.sourceState { color:var(--muted); font-size:12px; flex:none }
[data-knowledge-state='已核对'] .sourceState { color:var(--icon-route) }
:is([data-knowledge-state='变化待核实'],[data-knowledge-state='不可用']) .sourceState,
.changedList,.changedList button,.sourceName small { color:var(--icon-review) }
.knowledgeReader {
  background:var(--bg); color:var(--text); border:1px solid var(--stroke); padding:0;
  border-radius:14px; width:min(820px,93vw); max-height:90vh; margin:auto;
  box-shadow:0 16px 64px #0002; overflow:hidden; font-size:13px; overflow-wrap:anywhere;
}
.knowledgeReader::backdrop { background:#0004 }
.readerInner { display:flex; flex-direction:column; max-height:86vh }
.readerTop { padding:16px 19px; border-bottom:1px solid var(--border); gap:12px }
.readerTop>div { flex:1; min-width:0 }
.readerTop h2 { font-size:16px; font-weight:600 }
.readerTop p { flex-wrap:wrap }
.readerTop button { font-size:13px }
.sourceRows { overflow:auto; overscroll-behavior:contain; padding:5px 0; min-height:90px }
.knowledgeReader .sourceRows button {
  display:grid; width:100%; grid-template-columns:34px 104px 1fr; align-items:start; gap:16px;
  color:var(--soft); font-size:13px; line-height:1.75; padding:13px 22px 13px 12px;
  text-align:left; white-space:normal; border-radius:0; border-left:3px solid transparent;
  border-bottom:1px solid var(--border); outline-offset:-3px;
}
.knowledgeReader .sourceRows button:last-child { border-bottom:0 }
.knowledgeReader .sourceRows [aria-current=true] {
  background:color-mix(in srgb,var(--icon-route) 9%,var(--bg)); border-left-color:var(--icon-route); color:var(--text);
}
.knowledgeReader .sourceRows [aria-current=true]:not([data-row-state='已核对']) {
  background:color-mix(in srgb,var(--icon-review) 9%,var(--bg)); border-left-color:var(--icon-review);
}
.originalText { white-space:pre-wrap; user-select:text; -webkit-user-select:text }
.sourceName { font-weight:600; color:var(--text) }
.sourceName small { display:block; font-size:12px; font-weight:500 }
.lineNumber { text-align:right; font:12px/1.9 Menlo,monospace; color:var(--muted) }
.sourceFoot { flex:none; border-top:1px solid var(--border); padding:12px 20px; background:var(--surface); max-height:23vh; overflow:auto }
.sourceFoot>div { gap:5px 12px; flex-wrap:wrap }
.sourceFoot span { font-size:12px; color:var(--muted) }
.sourceTasks { margin-top:4px }
.sourceTasks button { text-align:left; white-space:normal; color:var(--text); padding-inline:0 }
.changedList { flex:none; flex-wrap:wrap; max-height:15vh; overflow:auto; padding:6px 20px; border-bottom:1px solid var(--border) }
.library .changedList { width:100%; padding:0; border:0 }
.changedList button[aria-pressed=true] { background:var(--chip) }
.emptySource { padding:32px 22px; color:var(--soft) }
</style>
