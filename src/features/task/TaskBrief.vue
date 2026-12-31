<script setup lang="ts">
import { computed, ref, nextTick } from 'vue'
import { Check, CircleCheck, RotateCcw, GitFork, Box } from 'lucide-vue-next'
import { checks, type Check as Verification } from '../evidence/evidence'
import type { Task, Status } from '../../stores/workspace'

const props = defineProps<{ task: Task; prerequisites: string[]; planned: boolean; busy: boolean }>()
defineEmits<{ edit: [status?: Status, recheck?: Verification]; complete: []; dependencies: [] }>()

const verifying = computed(() => props.task.status === '等我确认')
const done = computed(() => props.task.status === '已完成')
const items = computed(() => checks(props.task.evidence))
const stale = computed(() => items.value.filter((x) => x.state === '待复验'))
const pending = computed(() => items.value.filter((x) => x.state === '已实现'))
const result = computed(() => {
  const first = stale.value[0]
  if (first)
    return stale.value.length > 1 ? `${stale.value.length} 项待复验` : `${first.module} 待复验（${first.environment}）`
  if (pending.value.length)
    return pending.value.length === items.value.length
      ? '已实现，尚未记录验证结果'
      : `还有 ${pending.value.length} 个模块未验证`
  if (items.value.length > 1) return `${items.value.length} 项验证均已通过`
  const env = items.value[0]?.environment
  if (env) return /测试$|验证$/.test(env) ? env + '已通过' : env + '验证已通过'
  return ''
})
const instruction = computed(() => props.task.next.trim())
const context = computed(() => props.task.note.trim())
const prerequisite = computed(() => !done.value && props.prerequisites.length > 0)
const needsNote = computed(() => verifying.value && props.planned && !props.task.note.trim())
const canConfirm = computed(() => verifying.value && !prerequisite.value && !stale.value.length && !needsNote.value)
const confirming = ref(false)
const cancel = ref<HTMLButtonElement>()
const accept = ref<HTMLButtonElement>()
function confirmMode(active: boolean) {
  confirming.value = active
  nextTick(() => (active ? cancel : accept).value?.focus({ preventScroll: true }))
}
const expanded = ref(false)
const long = computed(() =>
  [instruction.value, context.value].some((text) => text.length > 72 || text.split('\n').length > 3),
)
</script>

<template>
  <article v-if="context || instruction || result || prerequisite || verifying" class="brief" @keydown.esc.stop="confirming && confirmMode(false)">
    <div v-if="result" class="verdict" :class="{ caution: stale.length || pending.length }">
      <RotateCcw v-if="stale.length" /><Box v-else-if="pending.length" /><CircleCheck v-else />{{ result }}
    </div>
    <p v-if="prerequisite" class="warning">
      依赖未完成的任务「{{ prerequisites[0] }}」{{
        prerequisites.length > 1 ? '等 ' + prerequisites.length + ' 项' : ''
      }}。
    </p>
    <p v-if="context" class="reason" :class="{ limited: long && !expanded }">进展　{{ context }}</p>
    <p v-if="instruction" class="instruction" :class="{ limited: long && !expanded }">下一步　{{ instruction }}</p>
    <button v-if="long" class="plain more" :aria-expanded="expanded" @click="expanded = !expanded">
      {{ expanded ? '收起' : '展开全文' }}
    </button>
    <div v-if="canConfirm || prerequisite || stale.length || needsNote" class="decisions">
      <template v-if="canConfirm">
        <template v-if="confirming">
          <span role="status">将此任务标为已完成？</span>
          <button class="primary" :disabled="busy" @click="$emit('complete')">确认完成</button>
          <button ref="cancel" class="plain" @click="confirmMode(false)">取消</button>
        </template>
        <template v-else>
          <button ref="accept" class="primary" :disabled="busy" @click="confirmMode(true)"><Check />验收通过</button>
          <button
            class="ghost"
            :disabled="busy"
            title="查看并调整任务"
            @click="$emit('edit', '进行中')"
          >
            需要调整
          </button>
        </template>
      </template>
      <button v-else-if="prerequisite && task.project" class="plain" @click="$emit('dependencies')">
        <GitFork />查看前置任务
      </button>
      <button v-else-if="stale.length" class="plain" :disabled="busy" @click="$emit('edit',undefined,stale[0])">查看复验项</button>
      <span v-else-if="needsNote">暂无验收依据</span>
    </div>
  </article>
</template>

<style scoped>
.brief {
  margin-block: 24px 28px;
  background: color-mix(in srgb, var(--tint) 46%, var(--bg));
  border-radius: 14px;
  padding: 20px;
  overflow-wrap: anywhere;
}
.brief p,
.verdict {
  user-select: text;
  -webkit-user-select: text;
  white-space: pre-wrap;
}
.verdict {
  display: flex;
  align-items: center;
  gap: 7px;
  font-weight: 540;
  color: #117562;
  margin-bottom: 8px;
}
.dark .verdict {
  color: #63dabc;
}
.verdict.caution,
.warning {
  color: #985008;
}
.dark .verdict.caution,
.dark .warning {
  color: #ffc077;
}
.instruction {
  font-size: 16px;
  font-weight: 510;
  line-height: 1.65;
  color: var(--text);
}
.warning,
.reason {
  margin-bottom: 8px;
}
.limited {
  display: -webkit-box;
  -webkit-line-clamp: 3;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.more {
  padding: 4px 0;
}
.decisions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
  margin-top: 18px;
}
.decisions button {
  min-height: 36px;
  padding: 6px 16px;
  font-size: 14px;
}
.decisions .ghost {
  border-color: var(--stroke);
  color: var(--text);
}
.decisions .ghost:hover {
  background: var(--hover);
}
.decisions svg {
  width: 16px;
  height: 16px;
}
@media (max-width: 1100px), (max-height: 680px) {
  .brief {
    margin-block: 18px 22px;
    padding: 16px;
  }
  .instruction {
    font-size: 15px;
  }
}
</style>
