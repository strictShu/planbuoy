<script setup lang="ts">
import * as view from '../../stores/view'
import { savePlan } from './actions'
import { planForm, planError } from './draft'
import { state as s } from '../../stores/workspace'
import { displayProject } from '../project/labels'

const { modal, project, busy, input } = view
</script>
<template>
  <form v-if="modal === 'plan'" class="body" @submit.prevent="savePlan">
    <label
      >所属项目<select v-model="planForm.project" :disabled="!!planForm.id || !!project">
        <option v-for="p in s.projects" :key="p" :value="p" :title="p">{{ displayProject(p) }}</option>
      </select></label
    >
    <label
      >计划名称<input ref="input" v-model="planForm.title" placeholder="例如 首期商品刊登" maxlength="80" required
    /></label>
    <label>验收目标<input v-model="planForm.goal" placeholder="怎样才算完成？" maxlength="180" required /></label>
    <label
      >阶段与任务<textarea
        v-model="planForm.source"
        rows="7"
        required
        :placeholder="'B 选款与加工草稿\nB1 选款与类目确认 P0\nB2 云端保存与恢复 P0\nC 属性与定价'"
      ></textarea>
    </label>
    <small>每行一项。支持粘贴「顺序 | 开发内容 | 优先级」三列 Markdown 表格。保留原顺序，不自动判定进度。</small>
    <p v-if="planError" role="alert" class="c3">{{ planError }}</p>
    <div class="bottom"><button type="submit" class="primary" :disabled="busy">保存路线</button></div>
  </form>
</template>
