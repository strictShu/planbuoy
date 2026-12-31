<script setup lang="ts">
import { computed, ref } from 'vue'
import { Inbox, Plus, StickyNote, Zap, ListChecks, ArrowRight } from 'lucide-vue-next'
import { state as s, type Task } from '../../stores/workspace'
defineProps<{busy:boolean}>()
defineEmits<{view:[t:Task];capture:[];now:[t:Task];assign:[t:Task]}>()
const limit=ref(24)
const sections=computed(()=>{
  const pending:Task[]=[], sorted:Task[]=[]
  for(const t of s.tasks){
    if(t.status==='已完成')continue
    if(t.organized) sorted.push(t)
    else if(!t.project) pending.push(t)
  }
  return [{title:'待整理',items:pending},{title:'已整理',items:sorted}]
})
</script>
<template>
  <div class="hub inboxPage">
    <section v-for="(group,i) in sections" :key="i" :data-count="group.items.length">
      <div class="hubTitle"><h2><ListChecks v-if="i"/><Inbox v-else />{{ group.title }}<small>{{ group.items.length }}</small></h2>
        <button v-if="!i" @click="$emit('capture')"><Plus />收集想法</button>
      </div>
      <div class="inboxRow" v-for="t of group.items.slice(0,limit)" :key="t.id" :data-task-id="t.id">
        <button data-action="view" @click="$emit('view',t)"><StickyNote /><span>{{ t.title }}<small>{{ t.project || (i?'个人待办':'个人事项') }} · {{ t.status }}</small></span></button>
        <button v-if="t.id!==(s.continuity?.current || s.focus)" data-action="now" :disabled="busy" @click="$emit('now',t)"><Zap />现在处理</button>
        <small v-else>当前关注</small>
        <button v-if="!t.project" data-action="assign" class="outline" @click="$emit('assign',t)">整理到项目<ArrowRight /></button>
        <button v-else @click="$emit('view',t)">查看任务<ArrowRight /></button>
      </div>
      <button v-if="group.items.length>limit" @click="limit+=24">显示更多</button>
      <p class="hint" v-if="!group.items.length">{{ i?'整理后的工作可在这里继续查看。':'收集箱已清空' }}</p>
    </section>
  </div>
</template>
