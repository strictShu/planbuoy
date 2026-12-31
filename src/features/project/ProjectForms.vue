<script setup lang="ts">
import * as view from '../../stores/view'
import { saveSource, selectSource, addProject } from './intake'
import { source, sourceDirty, intake } from './draft'
import { displayProject } from './labels'
import { projectTasks } from '../../stores/tasks'
import { state as s } from '../../stores/workspace'

const { modal, project, busy, name, input } = view
</script>
<template>
  <form v-if="modal === 'source'" class="body sourceForm" @submit.prevent="saveSource">
    <label
      >关联到<select
        :value="source.task"
        :disabled="sourceDirty()"
        @change="selectSource(($event.target as HTMLSelectElement).value)"
      >
        <option value="">{{ displayProject(project) }} · 项目来源</option>
        <option v-for="t in projectTasks" :key="t.id" :value="t.id">{{ t.title }} · {{ t.id }}</option>
      </select></label
    >
    <label v-if="!source.task">项目简介<input v-model="source.summary" maxlength="180" /></label>
    <label
      >资料引用<textarea
        v-model="source.reference"
        maxlength="500"
        rows="4"
        placeholder="文档名称、章节、链接或路径"
      ></textarea>
    </label>
    <p>只保存文字，不读取文件。任务引用会进入已授权的交接内容。</p>
    <button type="submit" class="primary" :disabled="busy || !sourceDirty()">保存关联</button>
  </form>
  <form v-if="modal === 'project'" class="body intake" @submit.prevent="addProject">
    <p v-if="intake.existing">请手工核对项目与来源。只记录填写的内容，不读取目录，也不调用智能体。</p>
    <label>项目名称<input ref="input" name="project" v-model="name" maxlength="48" required /></label>
    <label>项目简介<input name="summary" v-model="intake.summary" maxlength="180" /></label>
    <template v-if="intake.existing">
      <label
        >项目来源<input
          name="source"
          v-model="intake.source"
          maxlength="500"
          placeholder="文档、链接或本地路径"
          required
      /></label>
      <label>项目主线<input name="main" v-model="intake.main" maxlength="140" required /></label>
      <label>下一步<input name="next" v-model="intake.next" maxlength="500" required /></label>
      <small>{{ s.focus ? '保留当前个人主线，仅登记此项目的主线。' : '首次接入会将该任务设为个人主线。' }}</small>
    </template>
    <div class="bottom">
      <button type="submit" class="primary" :disabled="busy || !name.trim()">
        {{ intake.existing ? '确认接入' : '创建项目' }}
      </button>
    </div>
  </form>
</template>
