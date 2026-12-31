<script setup lang="ts">
import { readLocal, saveLocal } from '../../services/desktop'
import { computed, ref, watch } from 'vue'
import { state, type Task } from '../../stores/workspace'

const props = defineProps<{ task: Task; busy: boolean }>()
const emit = defineEmits<{ act: [op: string, title: string]; view: [task: Task] }>()
const manual = ref(false)
const title = defineModel<string>({ required: true })
const current = computed(() => state.tasks.find((t) => t.id === (state.continuity?.current || state.focus)))
const prior = computed(() => state.tasks.find((t) => t.id === state.continuity?.stack[0]))
const projectMain = computed(() =>
  state.tasks.find(
    (t) =>
      t.id === (state.continuity?.projects[props.task.project] || state.focus) && t.project === props.task.project,
  ),
)
function label(item: Task) {
  return item.project === props.task.project ? item.title : (item.project || '收集箱') + ' / ' + item.title
}
const notes = ref(new Map<string, string>())
const indicators = ref(new Map<string, string>())
const draft = computed(() => notes.value.get(props.task.id))
watch(
  () => props.task.id,
  async (id) => {
    if (notes.value.has(id)) return
    try {
      const value = await readLocal(id)
      if (!notes.value.has(id)) notes.value.set(id, value)
    } catch {
      indicators.value.set(id, '读取失败，请重新打开')
    }
  },
  { immediate: true },
)

async function write(id: string, value: string) {
  notes.value.set(id, value)
  indicators.value.set(id, '保存中…')
  try {
    await saveLocal(id, value)
    if (notes.value.get(id) === value) indicators.value.set(id, '已存本机')
  } catch {
    indicators.value.set(id, '未保存，请复制备份')
  }
}
</script>

<template>
  <section class="continuity">
    <p v-if="task.intent">意图　{{ task.intent }}</p>
    <p v-if="task.question">待定问题　{{ task.question }}</p>
    <p v-if="task.reference">来源　{{ task.reference }}</p>
    <button data-action="manual-tools" :aria-expanded="manual" @click="manual=!manual">
      {{ manual ? '收起手动工具' : '手动工具' }}{{ draft ? ' · 有本机草稿' : '' }}{{ title ? ' · 插单未保存' : '' }}
    </button>
    <template v-if="manual">
    <div class="choices">
      <button v-if="current && current.id !== task.id" @click="emit('view', current)">
        当前关注 · {{ label(current) }}
      </button>
      <strong v-else-if="current">当前关注</strong>
      <button v-if="current?.id !== task.id" :disabled="busy" @click="emit('act', 'now', '')">现在处理此项</button>
      <button v-if="prior" :disabled="busy" @click="emit('act', 'return', '')">
        返回讨论 · {{ label(prior) }}
      </button>
      <template v-if="task.project">
        <button v-if="projectMain && projectMain.id !== task.id" @click="emit('view', projectMain)">
          项目主线 · {{ projectMain.title }}
        </button>
        <strong v-if="projectMain?.id === task.id">项目主线</strong>
        <button v-else :disabled="busy" @click="emit('act', 'project', '')">设为项目主线</button>
      </template>
    </div>
    <div class="insert">
      <input v-model="title" maxlength="200" placeholder="临时插单标题" aria-label="临时插单标题" />
      <button :disabled="busy || !title.trim()" @click="emit('act', 'capture', title)">只记录</button>
      <button :disabled="busy || !title.trim()" @click="emit('act', 'interrupt', title)">现在处理</button>
    </div>
    <label
      >私有草稿 · 不随交接发送 <small>{{ indicators.get(task.id) }}</small>
      <textarea
        :key="task.id"
        rows="2"
        maxlength="20000"
        :disabled="draft === undefined"
        :value="draft"
        placeholder="留给自己，按任务自动保存"
        @input="write(task.id, ($event.target as HTMLTextAreaElement).value)"
      />
    </label>
    </template>
  </section>
</template>

<style scoped>
.continuity {
  margin-block: 16px;
  padding: 2px 0;
  border-radius: 12px;
  color: var(--soft);
  font-size: 13px;
}
.choices,
.insert {
  display: flex;
  align-items: center;
  gap: 6px 12px;
  flex-wrap: wrap;
}
button,
strong {
  font-size: 12px;
  overflow-wrap: anywhere;
  text-align: left;
}
button {
  color: var(--accent);
  padding: 4px 0;
}
button:hover {
  text-decoration: underline;
}
button:disabled {
  opacity: 0.5;
}
p {
  overflow-wrap: anywhere;
  margin: 8px 0;
  white-space: pre-wrap;
  user-select: text;
}
.insert {
  margin: 10px 0;
}
input,
textarea {
  border: 1px solid var(--border);
  border-radius: 7px;
  padding: 7px 9px;
  background: var(--bg);
  color: var(--text);
  font: inherit;
}
input {
  min-width: 110px;
  flex: 1;
}
textarea {
  display: block;
  width: 100%;
  resize: vertical;
  margin-top: 5px;
}
small {
  float: right;
}
</style>
