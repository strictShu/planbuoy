<script setup lang="ts">
import { PanelLeft, ArrowLeft, Folders, ChevronRight, RotateCcw, Plus } from 'lucide-vue-next'
import * as view from '../../stores/view'
import { trail, back, go, locateMain, projectTab } from './navigation'
import { state as s } from '../../stores/workspace'
import { displayProject } from '../project/labels'
import { icons, pages, projectTabs } from './sidebar'
import { chosen } from '../task/queue'
import { focus } from '../../stores/tasks'
import { quickCapture } from '../inbox/actions'

const { collapse, project, page } = view
</script>
<template>
  <header>
    <div class="crumb">
      <button v-if="collapse" @click="collapse = false"><PanelLeft /></button>
      <button title="返回上一页" :disabled="!trail.length" @click="back"><ArrowLeft /></button>
      <template v-if="project">
        <button @click="go(7)"><Folders />我的项目</button><ChevronRight />
        <select
          aria-label="切换项目"
          :title="project"
          :value="project"
          @change="go(8, ($event.target as HTMLSelectElement).value)"
        >
          <option v-for="p of s.projects" :key="p" :value="p" :title="p">{{ displayProject(p) }}</option>
        </select>
      </template>
      <template v-else>
        <component :is="icons[page]" /><b>{{ pages[page] }}</b>
        <template v-if="page === 0 && chosen"
          ><ChevronRight /><span>{{ displayProject(chosen.project) || '收集箱' }}</span></template
        >
      </template>
    </div>
    <div class="tools">
      <button
        class="focusBtn"
        v-if="page !== 6 && focus && (page > 0 || project || chosen?.id !== s.focus)"
        @click="locateMain"
      >
        <RotateCcw />回到主线
      </button>
      <button
        :class="page === 6 ? 'add' : 'plain'"
        title="手动记录 (⌘ N)"
        aria-label="手动记录"
        @click="quickCapture()"
      >
        <Plus /><template v-if="page === 6">快速记录 <kbd>⌘ N</kbd></template>
      </button>
    </div>
  </header>
  <div class="projectTabs" v-if="project" :data-project="project">
    <button
      v-for="tab in projectTabs"
      :key="tab.id"
      :data-tab="tab.id"
      :aria-current="page === tab.page || (tab.page === 2 && page === 3) ? 'page' : undefined"
      @click="projectTab(tab.page)"
    >
      <component :is="tab.icon" />{{ tab.title }}
    </button>
  </div>
</template>
