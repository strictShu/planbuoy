<script setup lang="ts">
import { computed, ref, watch, onScopeDispose } from 'vue'
import { ArrowLeftRight, Bot, BriefcaseBusiness, FolderClosed, Monitor, Network, PanelsTopLeft } from 'lucide-vue-next'
import type { FeatureNode } from './featureTree'
import FeatureStatus from './FeatureStatus.vue'

const props = defineProps<{ root: FeatureNode; selected: FeatureNode; current: string; scale: number }>()
const emit = defineEmits<{ select: [node: FeatureNode] }>()
const scroll = ref<HTMLElement>()
const board = ref<HTMLElement>()
const symbols = [BriefcaseBusiness, PanelsTopLeft, ArrowLeftRight, FolderClosed, Network, Bot, Monitor]
const domainIcons = new Map(['我的工作','三个入口','工作接续','项目与计划','项目架构','智能体接入','桌面基础体验'].map((name,i)=>[name,i]))
const domain = (node: FeatureNode, i: number) => domainIcons.get(node.label) ?? i % symbols.length
const selectedPath = computed(() => {
  const path = [props.root]
  for (const part of props.selected.path) {
    const next = path.at(-1)?.children.find(node => node.label === part)
    if (!next) break
    path.push(next)
  }
  return path
})
const columns = computed(() => [[props.root],props.root.children,selectedPath.value[1]?.children || [],selectedPath.value[2]?.children || []])
const lines = ref<{ d:string; active:boolean }[]>([])
function drawLines() {
  const canvas = board.value
  if (!canvas || !canvas.offsetWidth) return
  const result = []
  const box = canvas.getBoundingClientRect()
  const factor = box.width / canvas.offsetWidth
  for (const col of Array.from(canvas.querySelectorAll('.fm-column')).slice(1)) {
    const parent = col.previousElementSibling?.querySelector('.fm-node.in-path')
    if (!parent) continue
    const rect = parent.getBoundingClientRect()
    const x = (rect.right - box.left) / factor
    const y = (rect.top + rect.height / 2 - box.top) / factor
    for (const child of col.children) {
      const target = child.getBoundingClientRect()
      const endX = (target.left - box.left) / factor
      const endY = (target.top + target.height / 2 - box.top) / factor
      const mid = (x + endX) / 2
      result.push({ d:`M${x},${y} C${mid},${y} ${mid},${endY} ${endX},${endY}`,active:child.classList.contains('in-path') })
    }
  }
  lines.value = result.sort((a,b) => Number(a.active)-Number(b.active))
}
const observer = new ResizeObserver(drawLines)
watch([board, columns], () => {
  observer.disconnect()
  if (!board.value) return
  observer.observe(board.value)
  for (const node of board.value.querySelectorAll('.fm-node')) observer.observe(node)
  drawLines()
}, {flush:'post'})
onScopeDispose(()=>observer.disconnect())
function reveal() {
  const target = board.value?.querySelector<HTMLElement>('[aria-current=true]')
  if (!target || !scroll.value) return
  target.scrollIntoView({ block:'nearest',inline:'nearest' })
  // Keep the newly opened child column reachable even when the project root is offscreen.
  const child = target.parentElement?.nextElementSibling?.firstElementChild
  if (!child) return
  const viewport = scroll.value.getBoundingClientRect()
  const edge = Math.min(child.getBoundingClientRect().right+8, target.getBoundingClientRect().left+viewport.width-8)
  if (edge>viewport.right) scroll.value.scrollLeft+=edge-viewport.right
}
function snapshot() {
  return { left:scroll.value?.scrollLeft || 0, top:scroll.value?.scrollTop || 0 }
}
function restore(saved: ReturnType<typeof snapshot>) {
  scroll.value?.scrollTo(saved.left,saved.top)
}
defineExpose({ reveal,snapshot,restore })

let pan: {x:number;y:number} | undefined
function start(e:PointerEvent) {
  if (!scroll.value || e.button!==0 || (e.target as Element).closest('button')) return
  pan={x:e.clientX+scroll.value.scrollLeft,y:e.clientY+scroll.value.scrollTop}
  scroll.value.setPointerCapture(e.pointerId)
}
function move(e:PointerEvent) {
  if (pan && scroll.value?.hasPointerCapture(e.pointerId)) scroll.value.scrollTo(pan.x-e.clientX,pan.y-e.clientY)
}
function choose(node:FeatureNode) {
  const parent=selectedPath.value[node.path.length-1]
  emit('select',node===props.selected && node.children.length && parent ? parent : node)
}
</script>

<template>
  <div class="fm-scroll" ref="scroll" @pointerdown="start" @pointermove="move" @lostpointercapture="pan=undefined">
    <div class="fm-board" ref="board" :style="{zoom:scale}">
      <svg class="fm-lines" aria-hidden="true">
        <path v-for="edge in lines" :key="edge.d" :d="edge.d" :class="{hot:edge.active}" />
      </svg>
      <div v-for="(column,level) in columns" :key="level" class="fm-column">
        <button v-for="(node,i) in column" :key="node.key" class="fm-node"
          :class="['level-'+level,{'in-path':selectedPath[level]===node, here:current===node.key}]"
          :data-node="node.key" :data-color="level===1 ? domain(node,i):undefined"
          :aria-current="node===selected ? 'true':undefined"
          :aria-expanded="node.children.length && level>0 ? selectedPath[level]===node : undefined"
          :title="node.path.join(' › ') || node.label" @click="choose(node)">
          <template v-if="!level">
            <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" aria-hidden="true">
              <path d="M6 17l2.5-9h7L18 17M10 8V5h4v3M12 2v1M4 5l2 1M20 5l-2 1M3 17h18M2 21q2-2 5 0t5 0q2-2 5 0t5 0M9 13h6"/>
            </svg>
            <b>{{node.label}}</b>
            <strong>{{node.items.length ? node.passed+'/'+node.items.length : '待细化'}}</strong>
            <small v-if="node.items.length">通过或验收</small>
          </template>
          <template v-else-if="node.operation">
            <b>{{node.label}}</b><FeatureStatus :state="node.operation.state" />
          </template>
          <template v-else>
            <span v-if="level===1" class="fm-icon"><component :is="symbols[domain(node,i)]" /></span>
            <span class="fm-body">
              <b>{{node.label}}</b><small>{{node.items.length ? node.passed+'/'+node.items.length : '待细化'}}</small>
              <span v-if="level===1" class="fm-bar"><i :style="{width:(node.items.length ? 100*node.passed/node.items.length : 0)+'%'}"/></span>
            </span>
          </template>
        </button>
      </div>
    </div>
  </div>
</template>
