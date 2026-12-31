<script setup lang="ts">
import { computed } from 'vue'
import { CheckCircle2, History, RotateCcw, Box } from 'lucide-vue-next'
import { checks, type Evidence } from './evidence'
const props = defineProps<{ history?: Evidence[] }>()
const items = computed(() => checks(props.history))
</script>
<template>
  <section v-if="history?.length" class="proofs" aria-label="版本与验证">
    <div
      v-for="x in items"
      :key="JSON.stringify([x.module, x.environment])"
      :class="{ warn: x.state === '待复验', passed: x.state === '已验证' }"
      class="check"
    >
      <div class="check-line">
        <span
          ><RotateCcw v-if="x.state === '待复验'" /><CheckCircle2 v-else-if="x.state === '已验证'" /><Box v-else />{{
            x.state
          }}</span
        ><b>{{ x.module }}</b
        ><code>{{ x.state === '待复验' ? x.previous?.revision + ' → ' : '' }}{{ x.revision }}</code>
      </div>
      <div v-if="x.previous" class="result-line">
        {{ x.environment }} · {{ x.state === '待复验' ? '旧版依据　' : '' }}{{ x.previous.proof }}
      </div>
      <div v-else class="result-line">还没有验证依据</div>
    </div>
    <details>
      <summary><History />版本记录 · {{ history.length }}</summary>
      <div v-for="e in [...history].reverse()" class="audit">
        <b>{{ e.module }} · {{ e.revision }}</b
        >　{{ e.environment || '实现' }}
        <div v-if="e.proof">{{ e.proof }}</div>
        <div>{{ e.agent }} · {{ new Date(e.at).toLocaleString('zh-CN') }}</div>
      </div>
    </details>
  </section>
</template>
<style scoped>
.proofs {
  margin: 14px 0;
  font-size: 12px;
  line-height: 1.6;
  overflow-wrap: anywhere;
  color: var(--soft);
  -webkit-user-select: text;
  user-select: text;
}
.check {
  --tone: var(--accent);
  background: color-mix(in srgb, var(--tone) 7%, var(--bg));
  border-radius: 9px;
  padding: 10px 12px;
  margin-top: 6px;
}
.check.warn {
  --tone: #a35509;
}
.check.passed {
  --tone: #117966;
}
.dark .warn {
  --tone: #ffc077;
}
.dark .passed {
  --tone: #63dabc;
}
.check-line,
.check-line span,
summary {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}
.check-line span {
  font-weight: 600;
  color: var(--tone);
}
.check-line b {
  color: var(--text);
  font-weight: 520;
}
.check-line code {
  margin-left: auto;
  max-width: 100%;
  white-space: normal;
  font:
    12px Menlo,
    monospace;
}
.proofs svg.lucide {
  width: 14px;
  height: 14px;
}
.result-line {
  margin-top: 3px;
  white-space: pre-wrap;
}
summary {
  cursor: pointer;
  margin-top: 7px;
  color: var(--muted);
  width: fit-content;
}
summary:hover {
  color: var(--accent);
}
.audit {
  padding: 8px 0;
  border-top: 1px solid var(--border);
  white-space: pre-wrap;
}
.audit div {
  color: var(--muted);
}
</style>
