<script setup lang="ts">
import { modal, busy } from '../../stores/view'
import { moveInbox } from './actions'
import * as assignment from './assignment'
import { state as s } from '../../stores/workspace'
import { displayProject } from '../project/labels'

const { assigning, destination } = assignment
</script>
<template>
  <form v-if="modal === 'assign'" class="body assignForm" @submit.prevent="moveInbox">
    <h3>{{ assigning?.title }}</h3>
    <label
      >整理到<select v-model="destination">
        <option value="">个人待办</option>
        <option v-for="p in s.projects" :key="p" :value="p" :title="p">{{ displayProject(p) }}</option>
      </select></label
    >
    <p>只整理归属，保留状态、当前关注和个人主线。</p>
    <button type="submit" class="primary" :disabled="busy">{{ destination ? '移入项目' : '加入个人待办' }}</button>
  </form>
</template>
