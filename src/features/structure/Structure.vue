<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { structure, type Model, type Point } from './structure'
const props = defineProps<{ project:string; projectLabel?:string; process:boolean; model:Model; scale:number; busy:boolean; readonly?:boolean; selected?:string; changes?:string[] }>()
const emit=defineEmits<{ pick:[path:string]; move:[offsets:Record<string,Point>] }>()
const marker = computed(() => props.readonly ? 'preview-arrow' : 'arrow')
const data=computed(()=>structure(props.model.text,props.process,props.project))
const drag=ref<{id:string; x:number; y:number; offset:Point}>()
const preview=ref<Point>()
watch(()=>props.model,()=>{drag.value=undefined;preview.value=undefined})
const points=computed(()=>data.value.points.map(n=>{
  const delta=(drag.value?.id===n.id?preview.value:undefined) || props.model.offsets[n.id]
  const parts = JSON.parse(n.path)
  if (!props.process && props.projectLabel) parts[0] = props.projectLabel
  return {...n,label:parts.at(-1),breadcrumb:parts.join(' / '),x:Math.max(90,n.x+(delta?.x||0)),y:Math.max(32,n.y+(delta?.y||0))}
}))
const paths=computed(()=>{
  const lookup=new Map(points.value.map(p=>[p.id,p]))
  return data.value.edges.map(([i,j])=>{
    const a=lookup.get(i)!,b=lookup.get(j)!
    if(props.process) return 'M'+(a.x+82)+' '+a.y+' H'+(a.x+b.x)/2+' V'+b.y+' H'+(b.x-86)
    return 'M'+a.x+' '+(a.y+25)+' V'+(a.y+b.y)/2+' H'+b.x+' V'+(b.y-25)
  })
})
let dragged = false
function pick(path:string) {
  if (!props.readonly && !props.busy) emit('pick',path)
}
function begin(e:PointerEvent,id:string){
  if(props.readonly || props.busy || e.button!==0)return
  dragged=false
  ;(e.currentTarget as Element).setPointerCapture(e.pointerId)
  drag.value={id,x:e.clientX,y:e.clientY,offset:props.model.offsets[id] || {x:0,y:0}}
}
function move(e:PointerEvent){
  const d=drag.value
  if(!d)return
  if (!dragged && Math.hypot(e.clientX-d.x,e.clientY-d.y)<5) return
  dragged=true
  const point=data.value.points.find(n=>n.id===d.id)!
  preview.value={x:Math.max(90-point.x,Math.round(d.offset.x+(e.clientX-d.x)/props.scale)),
    y:Math.max(32-point.y,Math.round(d.offset.y+(e.clientY-d.y)/props.scale))}
}
function finish(save:boolean){
  if(save && drag.value && preview.value) emit('move',{...props.model.offsets,[drag.value.id]:preview.value})
  drag.value=undefined
  preview.value=undefined
}
</script>
<template>
  <svg class="structure" :width="Math.max(540,...points.map(p=>p.x+110))" :height="Math.max(280,...points.map(p=>p.y+60))">
    <defs><marker :id="marker" markerWidth="9" markerHeight="9" refX="7" refY="4" orient="auto"><path d="M0 0L8 4L0 8" fill="none" stroke="currentColor"/></marker></defs>
    <path v-for="line in paths" :d="line" fill="none" stroke="var(--muted)" :marker-end="process?'url(#'+marker+')':undefined"/>
    <g v-for="p in points" :key="p.id" :role="readonly ? undefined : 'button'" :aria-label="p.label" :transform="'translate('+p.x+' '+p.y+')'"
      :data-node="readonly ? undefined : p.path" :tabindex="readonly ? undefined : 0"
      :aria-pressed="readonly ? undefined : selected===p.path" :aria-description="p.breadcrumb"
      @click.stop="(!$event.detail || !dragged) && pick(p.path)" @keydown.enter.prevent.stop="pick(p.path)" @keydown.space.prevent.stop="pick(p.path)"
      @pointerdown.stop="begin($event,p.id)" @pointermove="move" @pointerup="finish(true)" @pointercancel="finish(false)">
      <title>{{ p.breadcrumb }}{{ readonly ? '' : ' · 拖动调整位置' }}</title>
      <rect x="-82" y="-25" width="164" height="50" :rx="process?24:8" stroke="var(--stroke)" :fill="p.level?'var(--bg)':'var(--action)'"/>
      <text y="5" text-anchor="middle" :fill="p.level?'var(--text)':'var(--on-action)'">{{ p.label.length>10?p.label.slice(0,9)+'…':p.label }}</text>
      <circle v-if="model.nodeTasks?.[p.path]?.length" cx="68" cy="-13" r="3" :fill="p.level?'var(--text)':'var(--on-action)'"/>
      <text v-if="!process && p.level===1 && changes?.includes(model.sourceNames?.[p.path] || p.label)" y="42" text-anchor="middle"
        fill="var(--icon-review)" class="nodeSourceWarning">原文变化待核实</text>
    </g>
  </svg>
</template>
