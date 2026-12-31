<script setup lang="ts">
import { UserRound, Hexagon, Asterisk, Boxes } from 'lucide-vue-next'
defineProps<{ name: string }>()
</script>
<template>
  <svg
    v-if="name === 'Codex'"
    class="agentlogo"
    width="18"
    height="18"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="1.95"
    stroke-linecap="round"
    stroke-linejoin="round"
  >
    <path d="M5.8 17.8C.5 15.5 1.9 9 5.1 8.2a7.3 7.3 0 0 1 13.8.5c4.5 2.6 3.2 10.7-3.5 10.7H7.7" />
    <path d="M8 10l3.2 3L8 16m5-1h3" />
  </svg>
  <svg v-else-if="name === 'Claude'" class="agentlogo sunburst" width="18" height="18" viewBox="0 0 24 24">
    <path
      v-for="i in 12"
      :transform="'rotate(' + i * 30 + ' 12 12)'"
      d="M11 12L10.6 2 13.2 1 12.9 12Z"
      fill="currentColor"
    />
  </svg>
  <Boxes v-else-if="name === 'WorkBuddy'" class="agentlogo wb" />
  <UserRound v-else class="agentlogo user" />
</template>
