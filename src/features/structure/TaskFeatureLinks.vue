<script setup lang="ts">
import { computed, ref } from 'vue'
import { ChevronRight, Network } from 'lucide-vue-next'
import type { Task } from '../../shared/models'
import { featurePaths } from './featureTree'
import { useLiveMap } from './liveMap'

const props = defineProps<{ task: Task; tasks: Task[]; origin?: string }>()
const emit = defineEmits<{ locate: [path: string] }>()
const { map } = useLiveMap(() => props.task.project, () => props.tasks)
const paths = computed(() => {
  const items = featurePaths(map.value, props.task.id)
  const index = items.findIndex(path=>JSON.stringify(path)===props.origin)
  if (index>0) items.unshift(...items.splice(index,1))
  return items
})
const expanded = ref(false)
</script>

<template>
  <button v-for="path in expanded ? paths : paths.slice(0, 2)" :key="JSON.stringify(path)" class="docLine" data-action="locate-node"
    data-lens="function" :data-node="JSON.stringify(path)" :title="path.join(' › ')"
    @click="emit('locate', JSON.stringify(path))">
    <Network /><span>功能架构 · {{ path.join(' › ') }}</span><ChevronRight />
  </button>
  <button v-if="paths.length>2" :aria-expanded="expanded" @click="expanded=!expanded">
    {{expanded?'收起功能路径':'另有 '+(paths.length-2)+' 条功能路径'}}
  </button>
</template>
