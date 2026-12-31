<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { Pencil, X } from 'lucide-vue-next'
import EvidenceList from '../evidence/EvidenceList.vue'
import type { Task } from '../../stores/workspace'

const props = defineProps<{
  path:string; process:boolean; project:string; items:Task[]; ids:string[]; busy:boolean; locatedTask?:string
  projectLabel:string; original?:string
}>()
const emit = defineEmits<{
  close:[]; view:[task:Task]; document:[task:Task]; bind:[id:string, bind:boolean]; rename:[name:string]
}>()
const parts = computed<string[]>(() => {
  const path = JSON.parse(props.path)
  if (!props.process) path[0] = props.projectLabel
  return path
})
const breadcrumb = computed(() => parts.value.join(props.process ? ' → ' : ' > '))
const query = ref('')
const limit = ref(8)
watch(query, () => { limit.value = 8 })
const tasks = computed(() => props.items.filter(t => t.project === props.project))
const linked = computed(() => tasks.value.filter(t => props.ids.includes(t.id)))
const candidates = computed(() => {
  const term = query.value.trim().toLowerCase()
  if (!term) return []
  return tasks.value.filter(t => !props.ids.includes(t.id) &&
    (t.id.toLowerCase().includes(term) || t.title.toLowerCase().includes(term)))
})
</script>
<template>
  <aside class="nodeDetail" aria-label="节点详情" :data-node="path">
    <div class="nodeHeader nodeActions">
      <div :title="breadcrumb">
        <strong>{{ parts.at(-1) }}</strong>
        <small v-if="original">原名 · {{ original }}</small>
      </div>
      <slot />
      <button v-if="process || parts.length>1" data-action="rename-node" :disabled="busy" @click="emit('rename',parts.at(-1)!)">
        <Pencil />改名
      </button>
      <button title="关闭节点详情" @click="emit('close')"><X /></button>
    </div>
    <p v-if="parts.length>1">{{ breadcrumb }}</p>
    <label>关联任务 · {{ linked.length }}
      <input v-model="query" type="search" data-testid="node-search" placeholder="查找本项目任务编号或标题" />
    </label>
    <template v-if="query.trim()">
      <button v-for="t in candidates.slice(0,limit)" :key="t.id" data-action="bind-task" :data-id="t.id"
        :disabled="busy" @click="emit('bind',t.id,true)"><span>{{ t.id }} · {{ t.title }}</span><b>关联</b></button>
      <button v-if="candidates.length>limit" @click="limit+=16">显示更多</button>
      <p v-if="!candidates.length">没有其他匹配任务</p>
    </template>
    <p v-else-if="!linked.length">尚未关联任务。输入编号或标题查找。</p>
    <article v-for="t in linked" :key="t.id" class="nodeTask" :data-id="t.id" :data-located="t.id===locatedTask">
      <button data-action="view-task" :aria-current="t.id===locatedTask" @click="emit('view',t)">{{ t.id }} · {{ t.title }} ↗</button>
      <small>{{ t.status }} · {{ t.agent }}</small>
      <p>进展　{{ t.note || '暂无记录' }}</p>
      <p>下一步　{{ t.next || '待补充' }}</p>
      <p v-if="t.reference">出处　{{ t.reference }}</p>
      <p v-if="t.document" :data-document-state="t.document.state">{{ t.document.location }} · {{ t.document.section }} · {{ t.document.state }}</p>
      <p v-else>尚未关联文档</p>
      <EvidenceList v-if="t.evidence?.length" :history="t.evidence" />
      <p v-else>暂无版本与验证依据</p>
      <div class="nodeHeader">
        <button class="outline" data-action="node-document" @click="emit('document',t)">{{ t.document?'核对文档':'关联文档' }}</button>
        <button data-action="unbind-task" :data-id="t.id" :disabled="busy" @click="emit('bind',t.id,false)">解除关联</button>
      </div>
    </article>
  </aside>
</template>
<style scoped>
.nodeActions { position:sticky; top:-12px; padding-block:8px; background:var(--bg); z-index:1; border-bottom:1px solid var(--border) }
.nodeTask { scroll-margin-top:64px }
.nodeActions>div { flex:1; min-width:0 }
.nodeActions strong,.nodeActions small { display:block; white-space:nowrap; overflow:hidden; text-overflow:ellipsis }
.nodeActions small { color:var(--muted); margin-top:3px }
.nodeActions :slotted(button) { color:var(--icon-route); padding:5px }
.nodeActions button { flex:none; padding:5px; font-size:13px }
.nodeActions svg { width:15px; height:15px }
.nodeTask[data-located=true] { margin-inline:-10px; padding-inline:10px; background:color-mix(in srgb,var(--icon-focus) 8%,var(--bg)); box-shadow:inset 3px 0 var(--icon-focus) }
</style>
