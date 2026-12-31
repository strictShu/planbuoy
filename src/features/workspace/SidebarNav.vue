<script setup lang="ts">
import { PanelLeft, Search, Box, HardDrive, Settings2, Check } from 'lucide-vue-next'
import * as view from '../../stores/view'
import { go, navigate } from './navigation'
import { open } from './dialogs'
import { pages, icons } from './sidebar'
import { index } from '../../stores/tasks'
import { state as s } from '../../stores/workspace'
import { displayProject } from '../project/labels'
import { native } from '../../services/desktop'
import * as theme from './theme'

const { collapse, page, project } = view
const { themeInfo, showTheme, themes, themeSet } = theme
</script>
<template>
  <aside class="sidebar">
    <div class="handle">
      <button title="切换侧栏" @click="collapse = !collapse"><PanelLeft /></button>
    </div>
    <button class="brand" title="返回我的工作" @click="go(6)">
      <strong>PlanBuoy</strong>
    </button>
    <button class="navSearch" title="搜索任务" @click="open('search')">
      <Search /><span>搜索任务</span><kbd>⌘ K</kbd>
    </button>
    <nav>
      <button
        v-for="i in [6, 1, 7, 4, 0]"
        :key="i"
        :class="{ selected: (page === i && !project) || (i === 7 && !!project) }"
        @click="navigate(i)"
        :title="pages[i]"
      >
        <component :is="icons[i]" /><span>{{ pages[i] }}</span
        ><em v-if="i === 1">{{ index.pending.get('') || '' }}</em>
      </button>
    </nav>
    <div class="sideTitle">项目</div>
    <nav class="projects">
      <button v-for="p of s.projects" :title="p" :key="p" :class="{ selected: project === p }" @click="go(8, p)">
        <Box /><span :class="{ namedProject: displayProject(p) !== p }">{{ displayProject(p) }}</span
        ><em>{{ index.pending.get(p) || 0 }}</em>
      </button>
    </nav>
    <div class="local">
      <HardDrive /><span>{{ native ? '0.9.2 隔离预览' : '本地工作区' }}</span
      ><i></i>
    </div>
    <div class="foot">
      <button @click="open('settings')" title="偏好设置"><Settings2 /><span>偏好设置</span></button>
      <div class="themePicker">
        <button
          :title="'外观 · ' + themeInfo.title"
          aria-label="切换主题"
          :aria-expanded="showTheme"
          @click="showTheme = !showTheme"
        >
          <component :is="themeInfo.icon" />
        </button>
        <div class="filterMenu" v-if="showTheme">
          <button v-for="t of themes" :aria-pressed="s.theme === t.value" @click="themeSet(t.value)">
            <component :is="t.icon" />{{ t.title }}<Check v-if="t.value === s.theme" />
          </button>
        </div>
      </div>
    </div>
  </aside>
</template>

<style scoped>
.app .projects button .namedProject {
  white-space: normal;
  overflow-wrap: anywhere;
  line-height: 1.25;
  text-align: left;
}
.app:not(.compact) .projects button:has(.namedProject) {
  height: auto;
  min-height: 36px;
  padding-block: 4px;
}
</style>
