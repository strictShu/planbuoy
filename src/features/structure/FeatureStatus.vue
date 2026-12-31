<script setup lang="ts">
import { CheckCheck, CircleCheck, Clock, RotateCcw, CircleHelp, FileText, CircleMinus } from 'lucide-vue-next'
defineProps<{state: string}>()
const icons = new Map([
  ['已完成',CheckCheck],['验证通过',CircleCheck],['已实现待验',Clock],
  ['待复验',RotateCcw],['受阻',CircleMinus],['仅规划',FileText],
])
</script>
<template>
  <span class="fm-status" :data-state="state">
    <component :is="icons.get(state) || CircleHelp" />{{state}}
  </span>
</template>
