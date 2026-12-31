<script setup lang="ts">
import * as view from '../../stores/view'
import { state as s } from '../../stores/workspace'
import { displayProject } from './labels'
import { logs } from './logs'
import { task } from '../../stores/tasks'
import { viewProjectTask } from '../workspace/navigation'
import { message } from '../../stores/transactions'
import { when } from '../../stores/time'

const { pendingOnly, logProject } = view
</script>
<template>
  <section class="content workLog">
    <div class="heading">
      <h1>工作记录</h1>
      <div class="segments">
        <button :aria-pressed="!pendingOnly" @click="pendingOnly = false">全部</button>
        <button data-action="pending" :aria-pressed="pendingOnly" @click="pendingOnly = true">仍待确认</button>
      </div>
      <select aria-label="记录所属项目" v-model="logProject">
        <option value="">全部项目</option>
        <option v-for="p of s.projects" :key="p" :value="p" :title="p">{{ displayProject(p) }}</option>
      </select>
    </div>
    <template v-if="logs.length">
      <button
        class="history"
        v-for="l of logs"
        :data-task-id="l.id"
        @click="task(l.id) ? viewProjectTask(task(l.id)!) : message('任务已删除')"
      >
        <span>{{ when(l.date) }}</span
        ><i></i>
        <div>
          <b>{{ l.title || task(l.id)?.title || l.id }}</b
          ><small
            >{{ displayProject(l.project ?? task(l.id)?.project ?? '已移除') || '收集箱' }} · {{ l.action }}
            {{ task(l.id)?.demo ? '· 示例' : '' }}</small
          >
          <p v-if="l.note">{{ l.note }}</p>
          <p v-if="l.next">下一步　{{ l.next }}</p>
        </div>
      </button>
    </template>
    <p v-else class="empty">{{ pendingOnly ? '没有仍待确认的记录' : '暂无工作记录。' }}</p>
  </section>
</template>
