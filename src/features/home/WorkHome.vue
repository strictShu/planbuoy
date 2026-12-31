<script setup lang="ts">
import { computed, ref } from 'vue'
import { ChevronRight, CornerUpLeft, ArrowRight, Circle, Zap, GitBranch, Bot, Clock, Focus, ListTodo, MessageCircleMore, PauseCircle, FileText } from 'lucide-vue-next'
import { checks } from '../evidence/evidence'
import { state as s, type Task } from '../../stores/workspace'
import { canContinue, confirmation, homeGroups, homePreview, pickup, homePlan, routeReview, projectLabel } from './home'

const props = defineProps<{ busy: boolean; ago: (date: number) => string }>()
const emit = defineEmits<{
  view: [task: Task]
  back: [task: Task]
  resume: [task: Task]
  document: [task: Task]
  waiting: []
  tasks: []
  capture: []
  route: [id:string, code:string]
  overview: [project:string]
}>()
const current = computed(() => s.continuity?.current || s.focus)
const point = computed(() => {
  const project=s.tasks.find(t=>t.id===current.value)?.project
  const result=project && pickup(s.tasks,s.engineering,project)
  if (result && result.current.id===current.value) return result
})
const lead = computed(()=>point.value && s.continuity?.projects[point.value.current.project] || s.focus)
const routePlan = computed(()=>homePlan(s.plans,s.tasks,s.tasks.find(t=>t.id===current.value)?.project || '',point.value))
const review = computed(()=>routePlan.value && routeReview(routePlan.value,s.tasks,point.value))
const position = computed(()=>review.value?.position)
const advice = computed(()=>review.value?.suggestion)
const onRoute = computed(()=>!!point.value && point.value.current.id===position.value?.task?.id)
const successor = computed(()=>review.value?.successor)
const evidence = computed(()=>checks((advice.value?.task ?? point.value?.current ?? position.value?.task)?.evidence))
const evidenceLabel = computed(()=>{
  const gaps = evidence.value.filter(check=>check.state!=='已验证')
  const first = gaps[0]
  if (!first) return evidence.value.length ? '当前版本已有验证记录' : '尚无版本验证记录'
  const label = first.state==='待复验' ? '待复验' : '待验证'
  return [first.module,first.environment,label].filter(Boolean).join(' · ') + (gaps.length>1 ? ' 等 '+gaps.length+' 项' : '')
})
const routeTasks = computed(()=>new Map(review.value?.entries.filter(row=>row.task).map(row=>[row.task!.id,row])))
function progress(t:Task) {
  const row = routeTasks.value.get(t.id)
  if (row) return row.status
  return routePlan.value?.project===t.project ? '计划外' : t.status
}
const routeCounts = computed(()=>{
  const route = review.value
  if (!route?.entries.some(row=>row.step.mode)) return ''
  const counts = new Map<string,number>()
  for (const row of route.entries) {
    const label = row.task ? row.status : '未关联'
    if (['进行中','已完成','等我确认','待办'].includes(label)) continue
    counts.set(label,(counts.get(label) || 0)+1)
  }
  if (route.outside.length) counts.set('计划外',route.outside.length)
  return Array.from(counts,([label,count])=>label+' '+count).join('　')
})
// A paused pickup must not promote a different active task.
const actionId = computed(() => {
  if (review.value && (!point.value || onRoute.value)) {
    return advice.value && advice.value === position.value && (point.value || advice.value.task?.id===s.focus) ? advice.value.task?.id : undefined
  }
  const target = point.value?.current ?? groups.value.current.find(t => t.id === s.focus)
  return target && canContinue(target) ? target.id : undefined
})
const prior = computed(()=>point.value?.stack[0])
const groups = computed(() => homeGroups(s.tasks,s.focus,current.value,!!s.continuity?.stack.length,!!point.value))
const showBlocked = ref(false)
const expanded = ref(false)
const visible = computed(() => expanded.value ? groups.value.current : homePreview(groups.value.current,lead.value))
const sections = [
  {id:'current',title:'我正在做什么',icon:Focus,empty:'暂无进行中的工作'},
  {id:'waiting',title:'谁在等我',icon:MessageCircleMore,empty:'目前没有人在等我确认'},
  {id:'owed',title:'我还欠哪些事情',icon:ListTodo,empty:'暂无待办'},
  {id:'blocked',title:'暂缓与受阻',icon:PauseCircle,empty:''},
] as const
const mainAway = (t:Task) => t.id === s.focus && current.value !== s.focus
const interruption = (t:Task) => t.id !== s.focus && t.id === current.value &&
  (s.continuity?.stack.length || t.intent === '临时插单')
function context(t: Task) {
  if (point.value && t.id===lead.value) return '项目主线'
  if (t.id === s.focus) return mainAway(t) ? '原主线' : '个人主线'
  if (interruption(t)) return '临时插单'
  if (t.id === current.value) return '当前关注'
  return t === groups.value.current[0] ? '最近工作' : '并行工作'
}
function projectName(t:Task) {
  return projectLabel(t.project,s.plans,s.projects) || '收集箱'
}
function updated(t:Task) {
  return t.date >= 1e12 && t.date <= Date.now() ? props.ago(t.date) : ''
}
</script>

<template>
  <div class="workHome" :data-main="s.focus" :data-current="current">
    <template v-for="group in sections" :key="group.id">
      <section v-if="group.id!=='blocked' || groups.blocked.length" :data-section="group.id" :data-count="groups[group.id].length">
        <div class="homeHead">
          <h2><component :is="group.icon" />{{ group.title }}<small>{{ groups[group.id].length }}</small></h2>
          <button v-if="group.id==='current' && routePlan" class="phaseLink" @click="emit('route',routePlan.id,position?.step.code || advice?.step.code || '')">
            <template v-if="position">{{ review?.returning ? '返回位置' : position.status==='已完成' ? '已完成' : '当前阶段' }} · {{ position.phase.title }} · {{ position.step.code }} {{ position.step.title }}</template>
            <template v-else>开发路线 · {{ point ? '当前工作未关联' : '位置待核实' }}</template><ChevronRight />
          </button>
          <button v-if="group.id==='current' && groups.current.length>2" data-action="toggle-current" :aria-expanded="expanded" @click="expanded=!expanded">
            {{ expanded ? '收起' : '展开全部进行中' }}<ChevronRight />
          </button>
          <button v-if="group.id==='blocked'" data-action="toggle-blocked" :aria-expanded="showBlocked" @click="showBlocked=!showBlocked">
            {{ showBlocked ? '收起' : '查看恢复条件' }}<ChevronRight />
          </button>
          <button v-if="group.id==='waiting' && groups.waiting.length" @click="emit('waiting')">查看待确认<ChevronRight /></button>
        </div>
        <button v-if="group.id==='current' && advice && routePlan && (!point || review?.released)" class="routeAdvice"
          @click="emit('route',routePlan.id,advice.step.code)">
          <b>路线建议 · {{ advice.phase.title }} · {{ advice.step.code }} {{ advice.step.title }}　</b> {{ advice.action }}
          <small>{{ advice.reason || '沿用路线断点' }}</small>
        </button>
        <div v-if="group.id==='current' && point && !review?.released" class="pickup">
          <div>
            <button v-if="point.current.status!=='进行中'" @click="emit('view',point.current)">{{ point.current.title }} · {{ point.current.status }}</button>
            <span v-if="point.from" class="priorWork">刚处理「{{ point.from.title }}」{{ point.changed ? ' · 离开后有更新' : '' }}</span>
            <span v-if="point.current.status==='等我确认'" class="recorded">待确认　{{ confirmation(point.current) }}</span>
            <span v-else-if="point.current.status==='已完成' && prior" class="recorded">等待返回上一步</span>
            <span v-else-if="onRoute && position?.step.mode==='observe'" class="recorded">等事件　{{ position.reason || point.current.next }}</span>
            <span v-else-if="onRoute && position && !advice && position.status!=='等事件' && position.status!=='已阻塞'" class="recorded">{{ position.status }}　{{ position.missing.length ? '前置步骤 '+position.missing.join('、') : position.taskBlocked ? '任务前置尚未完成' : position.reason }}</span>
            <strong v-else-if="advice?.step.mode" class="recorded">现在做　{{ advice.action }}</strong>
            <span v-else-if="point.current.status!=='已完成' && point.current.next?.trim()" class="recorded">{{ point.current.status==='已阻塞' ? '恢复条件' : actionId ? '记录的下一步' : '继续条件' }}　{{ point.current.next }}</span>
            <button v-if="advice && routePlan" class="routeAdvice" @click="emit('route',routePlan.id,advice.step.code)">
              推荐理由 · {{ advice.reason || '沿用当前工作断点' }}<ChevronRight />
            </button>
            <details v-if="point.current.note || point.current.reference || point.from || prior">
              <summary>接续依据{{ prior ? ' · 先回「'+prior.title+'」' : '' }}</summary>
              <span v-if="point.current.note">{{ point.current.note }}</span>
              <span v-if="point.current.reference">来源　{{ point.current.reference }}</span>
              <button v-if="point.from" @click="emit('view',point.from)">刚处理　{{ point.from.title }} · {{ point.from.note }}</button>
              <button v-for="(item,i) in point.stack" :key="item.id" @click="emit('view',item)">返回顺序 {{ i+1 }}　{{ item.title }} · {{ item.status }}</button>
            </details>
          </div>
          <button v-if="prior && prior.id===s.continuity?.stack[0]" class="primary" data-action="return-step" :disabled="busy || prior.status==='已完成'" @click="emit('back',point.current)"><CornerUpLeft />返回上一步</button>
        </div>
        <div v-if="group.id==='current' && routePlan" class="guidance">
          <div class="handoffFacts" v-if="advice?.step.mode || position?.step.mode">
            <span v-if="advice">建议交给 {{ advice.delegate || '当前智能体' }}</span>
            <span>{{ groups.waiting.length ? groups.waiting.length+' 项等你决定' : '暂时无需你决定' }}</span>
            <button v-if="point && review?.returning" @click="emit('view',point.current)">{{ evidenceLabel }}<ChevronRight /></button>
            <button v-else-if="advice?.task || position?.task" @click="emit('route',routePlan.id,advice?.step.code || position?.step.code || '')">{{ evidenceLabel }}<ChevronRight /></button>
          </div>
          <button v-if="successor && advice" class="successor" @click="emit('route',routePlan.id,successor.step.code)">
            {{ advice.step.code }} 验收后 → {{ successor.step.code }} {{ successor.step.title }}<ChevronRight />
          </button>
          <button class="routeCounts" @click="emit('overview',routePlan.project)">
            <b>看产品全景</b>{{ routeCounts }}<ChevronRight />
          </button>
        </div>
        <p v-if="!groups[group.id].length">{{ group.empty }}</p>
        <template v-if="group.id!=='blocked' || showBlocked">
          <div v-for="t in group.id==='current' ? visible : groups[group.id]" :key="t.id" :data-task-id="t.id"
            class="workRow" :class="{reviewRow:group.id==='waiting',owedRow:group.id==='owed'}">
            <button class="contextRow" @click="emit('view',t)">
              <template v-if="group.id==='current'">
                <span class="role"><component :is="t.id===lead ? GitBranch : interruption(t) ? Zap : Clock" />{{ context(t) }}</span>
                <span><b>{{ t.title }}</b><span class="meta">{{ [t.agent && t.agent+' 汇报',projectName(t),updated(t)].filter(Boolean).join(' · ') }}</span></span>
                <span class="status">{{ interruption(t) && progress(t)==='进行中' ? '正在处理' : progress(t) }}</span>
              </template>
              <template v-else-if="group.id==='waiting'">
                <span class="role agentName"><Bot />{{ t.agent || '未注明发起人' }}</span>
                <span><b class="question">{{ confirmation(t) }}</b><span class="meta source">{{ t.reference || t.document?.section }}</span></span>
                <span class="time">{{ updated(t) }}</span>
              </template>
              <template v-else>
                <span class="role"><component :is="group.id==='owed' ? Circle : PauseCircle" />{{ group.id==='blocked' ? progress(t) : t.status }}</span>
                <span>{{ t.title }}<span v-if="group.id==='blocked'" class="meta nextText">恢复条件　{{ t.next?.trim() || '未注明' }}</span></span>
                <span class="time">{{ projectName(t) }}</span>
              </template>
            </button>
            <div class="extras">
              <button v-if="t.document" data-action="home-document" :title="t.document.section" aria-label="查看任务文档" @click="emit('document',t)"><FileText /></button>
              <button v-if="mainAway(t) && !point" class="primary" data-action="return" :disabled="busy" @click="emit('resume',t)"><CornerUpLeft />返回主线</button>
              <button v-else-if="group.id==='current'" data-action="continue" :class="t.id===actionId ? 'primary' : 'outline'" @click="emit('view',t)">
                {{ t.id===actionId ? (point ? '继续处理' : '继续主线') : '查看详情' }}<ArrowRight />
              </button>
              <button v-else-if="group.id==='waiting'" @click="emit('view',t)">去确认<ChevronRight /></button>
            </div>
          </div>
        </template>
      </section>
    </template>
  </div>
</template>

<style scoped>
.pickup { display:flex; align-items:center; justify-content:space-between; gap:14px; padding:10px 8px; border-bottom:1px solid var(--border); font-size:13px; line-height:1.6; overflow-wrap:anywhere; }
.pickup .recorded { display:block; }
.pickup strong.recorded { font-size:15px; font-weight:600; }
.pickup .priorWork { font-size:12px; color:var(--muted); }
.pickup:has(.routeAdvice) { border-bottom:none; padding-bottom:2px; }
.guidance { padding:4px 8px 10px; border-bottom:1px solid var(--border); }
.handoffFacts { display:flex; gap:4px 18px; flex-wrap:wrap; align-items:center; font-size:13px; }
.guidance button { padding:4px 0; font-size:13px; text-align:left; white-space:normal; overflow-wrap:anywhere; }
.guidance .routeCounts b { color:var(--text); margin-right:8px; }
.guidance .routeCounts { display:flex; color:var(--muted); font-size:12px; }
.guidance .successor { font-weight:550; }
.pickup span,.pickup details button { display:block; }
.pickup button { font-size:13px; text-align:left; white-space:normal; }
.pickup .primary { flex:none; }
.pickup details { color:var(--muted); }
.pickup summary { cursor:pointer; }
.workHome { flex:1; min-height:0; overflow:auto; padding:38px 5vw 48px; }
section { max-width:970px; margin:0 auto 26px; }
.homeHead,h2,.workRow,.role,.status,.extras { display:flex; align-items:center; }
.homeHead { min-height:55px; gap:8px; flex-wrap:wrap; border-bottom:1px solid var(--stroke); }
h2 { margin:0 auto 0 0; gap:11px; font-size:17px; font-weight:620; }
h2 small { background:var(--side); border-radius:6px; padding:2px 7px; color:var(--soft); font-size:12px; }
.workHome svg.lucide { width:15px; height:15px; flex:none; }
h2 svg.lucide { width:20px; height:20px; }
.homeHead button,.time,.meta,p { color:var(--muted); font-size:12px; }
.homeHead button[aria-expanded=true] svg { transform:rotate(90deg); }
.homeHead .phaseLink { max-width:55%; white-space:normal; text-align:left; overflow-wrap:anywhere; }
.workHome .routeAdvice { font-size:13px; white-space:normal; text-align:left; line-height:1.55; overflow-wrap:anywhere; }
.workHome .routeAdvice small,.pickup .routeAdvice { color:var(--muted); font-size:12px; }
section > .routeAdvice { display:block; padding:10px 8px; width:100%; border-bottom:1px solid var(--border); }
.routeAdvice small { display:block; }
.workRow { min-height:56px; content-visibility:auto; contain-intrinsic-size:auto 64px; }
.workRow+.workRow { border-top:1px solid var(--border); }
[data-section=current] .workRow { min-height:80px; }
.reviewRow { min-height:65px; }
.workRow:hover { background:var(--surface); }
.workHome .contextRow { flex:1; min-width:0; display:grid; grid-template-columns:18% minmax(0,1fr) 90px; gap:8px;
 padding:12px 8px; text-align:left; white-space:normal; overflow-wrap:anywhere; line-height:1.5; font-size:14px; align-self:stretch; border-radius:0; }
.contextRow b { font-size:15px; font-weight:600; }
.contextRow .question { font-size:14px; font-weight:520; }
.role { gap:15px; font-size:13px; font-weight:550; }
.role svg.lucide { width:17px; height:17px; }
.agentName { font-size:14px; font-weight:620; }
.meta { display:block; margin-top:4px; }
.meta:empty { display:none; }
.status { gap:8px; font-size:12px; font-weight:550; }
.status::before { content:''; width:7px; height:7px; background:var(--soft); border-radius:50%; }
.extras { width:138px; justify-content:flex-end; padding-right:3px; }
.extras button { font-size:13px; }
.extras [data-action=home-document] { padding:5px; }
.outline,.extras .primary { justify-content:center; width:108px; height:34px; border:1px solid var(--stroke); border-radius:8px; }
p { margin:0; padding:21px 8px; font-size:13px; }
[data-section=blocked] { color:var(--soft); }
[data-section=blocked] h2 { font-size:14px; font-weight:500; }
[data-section=blocked] h2 svg { width:16px; }
@media(max-width:1070px){
  .workHome { padding:18px 24px; }
  .workHome .contextRow { grid-template-columns:minmax(0,1fr) auto; gap:4px 12px; }
  .contextRow>span:nth-child(2) { grid-row:2; grid-column:1/-1; }
  .role { gap:7px; }
  .extras:empty { display:none; }
  section { margin-bottom:14px; }
}
</style>
