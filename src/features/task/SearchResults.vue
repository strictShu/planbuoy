<script setup lang="ts">
import * as view from '../../stores/view'
import * as search from './search'
import { edit } from './editor'
import { statusIcons } from '../workspace/sidebar'
import { status } from '../../stores/tasks'
import { displayProject } from '../project/labels'

const { modal, query, input } = view
const { moreResults, lastResult, results, searchLimit, searchBatch, searchBody } = search
</script>
<template>
  <div class="body" v-if="modal === 'search'" ref="searchBody" @scroll="moreResults" @keydown.end="lastResult">
    <input
      ref="input"
      v-model="query"
      placeholder="搜索标题、进展、模块或智能体"
      @keydown.enter="!$event.isComposing && results.length && edit(results[0])"
    />
    <div class="empty" v-if="!results.length">没有匹配的任务</div>
    <div v-else role="list" aria-label="搜索结果">
      <div
        v-for="(t, i) of results.slice(0, searchLimit)"
        :key="t.id"
        role="listitem"
        :aria-posinset="i + 1"
        :aria-setsize="results.length"
      >
        <button class="result" @focus="i >= searchLimit - 2 && (searchLimit += searchBatch)" @click="edit(t)">
          <component :is="statusIcons[status(t)]" :class="'c' + status(t)" />{{ t.title
          }}<small>{{ displayProject(t.project) || '收集箱' }}</small>
        </button>
      </div>
    </div>
  </div>
</template>
