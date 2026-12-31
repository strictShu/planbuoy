<script setup lang="ts">
import EvidenceList from '../evidence/EvidenceList.vue'
import { checks } from '../evidence/evidence'
import { computed, ref, watch } from 'vue'
import {
  Check,
  Crosshair,
  Flag,
  Copy,
  ArrowUpRight,
  ChevronDown,
  Plus,
  PencilLine,
  Bookmark,
  ScanSearch,
  RotateCcw,
  CircleDashed,
  GitBranch,
} from 'lucide-vue-next'
import { state as s, type Task } from '../../stores/workspace'
import { pickup, routeReview, confirmation } from '../home/home'
import { currentPhase, recoveryText, type Phase, type Plan, type Step } from './roadmap'
const props = defineProps<{ plan: Plan; initial: string; when: (n: number) => string }>()
const emit = defineEmits<{
  switch: [id: string]
  plan: [existing?: Plan]
  edit: [phase: Phase, step: Step]
  copy: [text: string]
  handoff: [t: Task]
  task: [t: Task]
}>()
const plans = computed(() => s.plans.filter(p => p.project === props.plan.project))
const items = computed(() => s.tasks.filter(t => t.project === props.plan.project))
const point = computed(()=>pickup(s.tasks,s.engineering,props.plan.project))
const review = computed(()=>routeReview(props.plan,items.value,point.value))
const position = computed(()=>review.value.position)
const advice = computed(()=>review.value.suggestion)
const info = (step:Step)=>review.value.index.get(step)!
const current = computed(() => position.value?.phase || currentPhase({...props.plan,cursor:undefined}))
const selected = ref('')
const preview = ref('')
const phase = computed(() => props.plan.phases.find((p) => p.code === selected.value) || current.value)
const step = computed(() => phase.value.steps.find((x) => x.code === preview.value))
const entry = (item?: Step) => item && info(item).task
const task = computed(() => entry(step.value))
const atCursor = computed(() => !!step.value && position.value?.step === step.value)
const saved = computed(() => position.value?.task)
function jump() {
  selected.value = current.value.code
  preview.value = position.value?.step.code || ''
}
watch(
  () => [props.plan.id, props.plan.cursor, props.initial],
  () => {
    jump()
    const found = props.plan.phases.find((p) => p.steps.some((x) => x.code === props.initial))
    if (found && props.initial) {
      selected.value = found.code
      preview.value = props.initial
    }
  },
  { immediate: true },
)
function phaseTitle(title: string) {
  if (title.length < 10 || !title.includes('、')) return title
  const parts = title.split('、')
  let cut = 1
  for (let i = 2; i < parts.length; i++) {
    if (
      Math.abs(parts.slice(0, i).join('、').length - title.length / 2) <
      Math.abs(parts.slice(0, cut).join('、').length - title.length / 2)
    )
      cut = i
  }
  return parts.slice(0, cut).join('、') + '、\n' + parts.slice(cut).join('、')
}
function inspect(p: Phase) {
  selected.value = p.code
  preview.value = position.value?.phase === p ? position.value.step.code : ''
}
function inspectAdvice() {
  if (!advice.value) return
  selected.value = advice.value.phase.code
  preview.value = advice.value.step.code
}
const missing = computed(() => phase.value.steps.filter((x) => !entry(x)).length)
</script>
<template>
  <section class="routes">
    <div class="canvas">
      <div class="routeHead">
        <div>
          <div class="rOver"><GitBranch />{{ /^接续-[a-f0-9]{8}$/.test(plan.project) ? '当前项目' : plan.project }} <small v-if="plan.demo">示例路线</small></div>
          <div class="switchPlan">
            <h1>{{ plan.title }}</h1>
            <ChevronDown v-if="plans.length > 1" />
            <select
              v-if="plans.length > 1"
              aria-label="切换路线"
              :value="plan.id"
              @change="emit('switch', ($event.target as HTMLSelectElement).value)"
            >
              <option v-for="p of plans" :value="p.id">{{ p.title }}</option>
            </select>
          </div>
        </div>
        <button @click="emit('plan', plan)"><PencilLine />编辑路线</button>
        <button class="newPlan" @click="emit('plan')"><Plus />导入计划</button>
      </div>
      <div class="target"><Flag />{{ plan.goal }}</div>
      <div class="routeSummary">
        <button v-if="position" @click="jump">{{ review.returning ? '返回位置' : position.status==='已完成' ? '已完成' : '当前阶段' }} · {{ position.phase.title }}　{{ position.step.code }} {{ position.step.title }}</button>
        <span v-else>{{ point ? '当前工作未关联此路线' : '当前位置待核实' }}</span>
        <button v-if="advice" class="routeAdvice" @click="inspectAdvice">
          路线建议 · {{ advice.step.code }}　{{ advice.task?.next }}<small>{{ advice.reason || '沿用路线断点' }}</small>
        </button>
        <span v-else-if="point && (!position || review.returning)">当前关注 · {{ point?.current.title }}</span>
      </div>
      <div class="track">
        <button
          v-for="p of plan.phases"
          :key="p.code"
          @click="inspect(p)"
          :aria-pressed="p.code === phase.code"
          :class="{
            now: p === position?.phase,
            finished: p.steps.length && p.steps.every((x) => entry(x)?.status === '已完成'),

          }"
        >
          <span class="trackNode"
            ><b>{{ p.code }}</b
            ><i></i
          ></span>
          <strong>{{ phaseTitle(p.title) }}</strong>
          <span class="stageStatus"
            ><Crosshair v-if="p === position?.phase" />{{ review.summary(p) }}</span
          >
        </button>
      </div>
      <div class="detailGrid">
        <div>
          <div class="rSub">
            <h2>{{ phase.code }} · {{ phase.title }}</h2>
            <small v-if="phase.steps.length">{{
              review.summary(phase)
            }}</small>
          </div>
          <p class="phaseNote" v-if="phase.note">阶段说明 · {{ phase.note }}</p>
          <div class="rItems" v-if="phase.steps.length">
            <button v-for="x in phase.steps" :key="x.code" @click="preview = x.code" :aria-pressed="x === step">
              <span class="refCode">{{ x.code }}</span>
              <div>
                <b>{{ entry(x)?.title || x.title }}</b>
                <div class="rMeta">
                  <em :class="{ urgent: x.priority === 'P0' }">{{ x.priority }}</em>
                  <span
                    v-if="entry(x)"
                    :class="['rState', { attention: ['等我确认', '已阻塞'].includes(entry(x)!.status) }]"
                    ><Check v-if="entry(x)!.status === '已完成'" />{{ info(x).status }} · {{ entry(x)!.agent }}</span
                  >
                  <span v-else><CircleDashed />{{ info(x).status }}</span>
                  <span class="attention" v-if="checks(entry(x)?.evidence).some((v) => v.state === '待复验')"
                    ><RotateCcw />待复验</span
                  >
                  <span class="marker" v-if="x === position?.step"><Bookmark />{{ review.returning ? '返回位置' : '断点' }}</span>
                </div>
              </div>
              <ArrowUpRight class="rArrow" />
            </button>
          </div>
          <div v-else class="noSteps">
            {{ phase.note ? phase.note + '，尚无具体验收记录。' : '这个阶段还没有拆分任务。'
            }}<button @click="emit('plan', plan)">补充任务<ArrowUpRight /></button>
          </div>
        </div>
        <aside class="rInspect">
          <div class="rSub">
            <h2><Bookmark />{{ atCursor ? (review.returning ? '插单前的位置' : '上次停在这里') : step ? '查看任务' : '恢复开发' }}</h2>
            <button v-if="!atCursor && saved" @click="jump">
              <RotateCcw />回到 {{ position?.step.code }}
            </button>
          </div>
          <div class="rPanel">
            <template v-if="step">
              <p v-if="info(step).source" class="routeSource">来源 · {{ info(step).source }}</p>
              <p v-if="step.why">理由 · {{ step.why }}</p>
              <p v-if="info(step).taskBlocked">任务前置未完成或无法核实</p>
              <p v-if="step.after?.length">前置 · {{ step.after.join('、') }}　{{ info(step).missing.length ? '未满足 '+info(step).missing.join('、') : '已完成' }}</p>
            </template>
            <template v-if="task && step">
              <div class="rKicker">{{ step.code }} · {{ step.priority }}　{{ task.status }}</div>
              <h3>{{ task.title.length > 18 ? task.title.replace('，', '，\n') : task.title }}</h3>
              <small>{{ task.agent }} · {{ when(task.date) }}</small>
              <p class="rLabel">{{ task.evidence?.length ? '最近进展' : '进展与依据' }}</p>
              <p>{{ task.note || '尚未填写' }}</p>
              <EvidenceList :history="task.evidence" />
              <p v-if="task.question && task.status!=='等我确认'">待核实 · {{ task.question }}</p>
              <p v-if="task.document">文档 · {{ task.document.section }} · {{ task.document.state }}</p>
              <p v-if="task.status==='等我确认'">待确认 · {{ confirmation(task) }}</p>
              <p v-else-if="task.next && task.status!=='已完成' && advice?.task!==task">{{ info(step).status==='等事件' ? '继续条件' : task.status==='已阻塞' ? '恢复条件' : '任务记录' }} · {{ task.next }}</p>
              <div class="rActions">
                <button class="primary" @click="emit('handoff', task)"><Copy />复制交接</button
                ><button @click="emit('edit', phase, step)">更新进度</button>
              </div>
              <button class="rLink" @click="emit('task', task)">打开任务详情<ArrowUpRight /></button>
            </template>
            <template v-else>
              <div class="rKicker">
                <ScanSearch />{{ step ? step.code + ' · ' + step.priority : phase.code + ' 阶段' }}
              </div>
              <h3>
                {{
                  step
                    ? step.title
                    : phase.steps.length
                      ? missing
                        ? '尚未确认停在哪一步'
                        : '请选择一项任务'
                      : '尚无任务记录'
                }}
              </h3>
              <p v-if="step">这项任务还没有进展记录。核对后可以保存断点，换会话时带上当前状态和下一步。</p>
              <p v-else-if="phase.steps.length">
                {{
                  missing
                    ? '已有开发顺序，缺少 ' +
                      missing +
                      ' 项的实际进度。复制核对请求给智能体，或点左侧任务记录停下的位置。'
                    : '点击左侧任务查看进展和下一步。'
                }}
              </p>
              <p v-else>可以补充这个阶段的任务，也可以返回当前阶段。</p>
              <div class="rActions">
                <button class="primary" v-if="step" @click="emit('edit', phase, step)"><Bookmark />记录断点</button>
                <button
                  v-if="phase.steps.length"
                  :class="{ primary: !step }"
                  @click="emit('copy', recoveryText({...plan,cursor:review.returning ? undefined : position?.task?.id}, phase, items))"
                >
                  <Copy />复制核对请求
                </button>
                <button v-if="!saved && phase !== current" @click="jump">回到 {{ current.code }} 阶段</button>
              </div>
            </template>
          </div>
        </aside>
      </div>
    </div>
  </section>
</template>
<style scoped>
.routeSummary { display:flex; flex-direction:column; align-items:flex-start; gap:4px; margin-top:12px; }
.routeSummary button,.phaseNote,.routeSummary span { white-space:normal; text-align:left; line-height:1.6; font-size:13px; overflow-wrap:anywhere; }
.routeAdvice small,.phaseNote,.routeSummary span { color:var(--muted); font-size:12px; }
.routeAdvice { flex-wrap:wrap; }
.phaseNote { margin:0 0 10px; }

.routes {
  flex: 1;
  overflow: auto;
  --sea: #16816f;
  --amber: #a55b0e;
}
.dark .routes {
  --sea: #60d2bb;
  --amber: #f5ba76;
}
.canvas {
  max-width: 1200px;
  margin: auto;
  padding: 24px clamp(24px, 3.3vw, 54px) 32px;
}
.routeHead,
.rOver,
.switchPlan,
.target,
.rSub,
.rSub h2,
.rMeta,
.rMeta span,
.rKicker,
.rActions,
.stageStatus,
.trackNode {
  display: flex;
  align-items: center;
  gap: 8px;
}
.routeHead > div {
  margin-right: auto;
  min-width: 0;
}
.rOver,
.target,
.rSub button,
.rLink,
.rKicker {
  font-size: 13px;
  color: var(--soft);
}
.rOver svg,
.target svg,
.rMeta svg,
.rKicker svg,
.rLink svg,
.rSub button svg {
  width: 14px;
  height: 14px;
}
.rOver small {
  background: var(--chip);
  border-radius: 5px;
  padding: 1px 6px;
  font-size: 11px;
}
.switchPlan {
  position: relative;
  width: fit-content;
  max-width: 100%;
  margin-top: 5px;
}
.switchPlan select {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  opacity: 0;
}
.switchPlan h1 {
  font-size: 25px;
  letter-spacing: -0.5px;
  line-height: 1.4;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.target {
  margin-top: 8px;
  overflow-wrap: anywhere;
}
.target svg {
  color: var(--sea);
}
.routeHead button {
  font-size: 13px;
  color: var(--soft);
}
.routeHead .newPlan {
  border: 1px solid var(--stroke);
  color: var(--accent);
}
.track {
  display: flex;
  overflow-x: auto;
  margin: 18px -8px 18px;
  padding: 4px;
}
.track button {
  min-width: 119px;
  flex: 1 0 0;
  align-items: start;
  text-align: left;
  justify-content: start;
  flex-direction: column;
  white-space: normal;
  padding: 12px;
  border-radius: 13px;
  gap: 8px;
  overflow-wrap: anywhere;
}
.track button[aria-pressed='true'] {
  background: var(--selection);
  box-shadow: inset 0 0 0 1px var(--stroke);
}
.trackNode {
  width: 100%;
  gap: 6px;
}
.trackNode b,
.refCode {
  display: grid;
  place-items: center;
  color: var(--muted);
  font:
    600 13px ui-monospace,
    monospace;
  border: 1px solid var(--border);
  border-radius: 50%;
  width: 28px;
  height: 28px;
  background: var(--bg);
}
.trackNode i {
  height: 1px;
  border-top: 1px dashed var(--stroke);
  flex: 1;
  margin-right: -19px;
}
.track button:last-child i {
  display: none;
}
.track .now .trackNode b {
  background: var(--action);
  color: var(--on-action);

}
.track .partial b,
.track .finished b {
  background: color-mix(in srgb, var(--sea) 11%, var(--bg));
  color: var(--sea);
}
.track .partial .stageStatus,
.track .finished .stageStatus {
  color: var(--sea);
}
.track strong {
  font-size: 14px;
  font-weight: 550;
  line-height: 1.5;
  color: var(--soft);
  margin-bottom: auto;
  padding: 3px 0;
}
.stageStatus {
  font-size: 12px;
  color: var(--muted);
  gap: 5px;
}
.stageStatus svg {
  height: 13px;
  width: 13px;
}
.track .now .stageStatus,
.track .now strong,
.rSub svg,
.rSub button,
.rKicker,
.rLink,
.rMeta .marker {
  color: var(--accent);
}
.detailGrid {
  display: grid;
  grid-template-columns: minmax(0, 1.14fr) minmax(310px, 1fr);
  gap: clamp(22px, 3vw, 45px);
  padding-top: 17px;
  border-top: 1px solid var(--border);
}
.rSub {
  justify-content: space-between;
  min-height: 34px;
  margin-bottom: 12px;
}
.rSub h2 {
  font-size: 17px;
  letter-spacing: -0.2px;
  font-weight: 610;
}
.rSub small {
  white-space: nowrap;
}
.rItems button {
  display: grid;
  grid-template-columns: 32px minmax(0, 1fr) 16px;
  width: 100%;
  text-align: left;
  white-space: normal;
  gap: 10px;
  padding: 13px 8px;
  align-items: start;
  border-radius: 10px;
}
.rItems button + button {
  border-top: 1px solid var(--border);
}
.rItems button[aria-pressed='true'] {
  background: var(--hover);
  box-shadow: inset 0 0 0 1px var(--stroke);
}
.rItems b {
  font-weight: 510;
  font-size: 14px;
}
.refCode {
  border-radius: 7px;
  background: var(--chip);
  color: var(--soft);
  width: auto;
  min-width: 32px;
  height: 24px;
  font-size: 12px;
}
.rItems button[aria-pressed='true'] .refCode {
  color: var(--accent);
  background: var(--tint);
}
.rMeta {
  margin-top: 6px;
  font-size: 12px;
  color: var(--muted);
  gap: 12px;
  flex-wrap: wrap;
}
.rMeta span {
  gap: 4px;
  overflow-wrap: anywhere;
}
.rMeta em {
  font:
    600 11px ui-monospace,
    monospace;
  color: var(--soft);
  padding: 3px 5px;
  background: var(--chip);
  border-radius: 4px;
}
.rMeta em.urgent,
.attention {
  color: var(--amber);
}
.rMeta em.urgent {
  background: color-mix(in srgb, var(--amber) 10%, transparent);
}
.rArrow {
  align-self: center;
  color: var(--muted);
  opacity: 0.7;
}
.rPanel {
  border: 1px solid var(--stroke);
  background: var(--surface);
  border-radius: 16px;
  padding: 18px 20px;
  overflow-wrap: anywhere;
}
.rKicker {
  font-weight: 580;
}
.rPanel h3 {
  font-size: 18px;
  line-height: 1.45;
  margin: 11px 0 6px;
}
.rPanel p,
.noSteps {
  font-size: 13px;
  line-height: 1.8;
  color: var(--soft);
  white-space: pre-wrap;
  -webkit-user-select: text;
  user-select: text;
}
.rPanel .rLabel {
  margin-top: 14px;
  font-size: 12px;
  color: var(--muted);
}
.rActions {
  margin-top: 14px;
  gap: 5px;
  flex-wrap: wrap;
}
.rActions button,
.rLink {
  font-size: 13px;
}
.rLink {
  padding: 0;
  margin-top: 16px;
}
@media (max-width: 1050px) {
  .canvas {
    padding: 22px;
  }
  .track button {
    padding: 9px;
  }
  .rPanel {
    padding: 16px;
  }
  .detailGrid {
    gap: 18px;
  }
  .rItems button {
    padding: 11px 5px;
  }
  .rActions button {
    padding: 6px 7px;
  }
  .rMeta {
    gap: 6px;
  }
  .rSub h2 {
    font-size: 15px;
  }
}
.track strong {
  white-space: pre-line;
}
.rPanel h3 {
  white-space: pre-line;
  text-wrap: balance;
}
@media (max-height: 720px) {
  .canvas {
    padding-top: 14px;
  }
  .track {
    margin: 9px -6px 12px;
  }
  .track button {
    padding: 7px 10px;
    gap: 3px;
  }
  .track strong {
    font-size: 13px;
  }
  .switchPlan h1 {
    font-size: 21px;
  }
  .target {
    margin-top: 3px;
  }
  .detailGrid {
    padding-top: 10px;
  }
  .rSub {
    margin-bottom: 5px;
  }
  .rPanel {
    padding: 14px;
  }
  .rPanel h3 {
    font-size: 16px;
    margin: 6px 0 3px;
  }
  .rPanel .rLabel,
  .rActions {
    margin-top: 9px;
  }
  .rItems button {
    padding: 9px 6px;
  }
}
</style>
