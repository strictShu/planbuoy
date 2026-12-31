<script setup lang="ts">
import { Route, Layers, Copy, SquarePen, Search } from 'lucide-vue-next'
import { modal } from '../../stores/view'
import { themes, themeSet } from './theme'
import { state as s } from '../../stores/workspace'
import { change } from '../../stores/transactions'
import { native } from '../../services/desktop'
import { cliGuide } from '../agent/handoff'
</script>
<template>
  <div class="body preferences" v-if="modal === 'settings'">
    <h3>外观与记录</h3>
    <p>Mac 隔离预览 0.9.2 · 独立本机工作区。默认允许本机 CLI 接入。</p>
    <div class="themes">
      <button
        v-for="t of themes"
        :class="'t-' + t.value"
        :aria-pressed="s.theme === t.value"
        @click="themeSet(t.value)"
      >
        <div class="thumb"><i></i><i></i><i></i></div>
        <span><component :is="t.icon" />{{ t.title }}</span>
      </button>
    </div>
    <div class="line">
      个人快速记录默认存入
      <div class="segments">
        <button :aria-pressed="!s.quickTodo" @click="change(() => (s.quickTodo = false))">收集箱</button>
        <button :aria-pressed="!!s.quickTodo" @click="change(() => (s.quickTodo = true))">我的待办</button>
      </div>
    </div>
    <h3>智能体接入</h3>
    <button class="line" v-if="native" :aria-pressed="!!s.allowCLI" @click="change(() => (s.allowCLI = !s.allowCLI))">
      <Route />允许本机 CLI 读写主线<span style="margin-left: auto">{{ s.allowCLI ? '已开启' : '已关闭' }}</span>
    </button>
    <small v-if="native">开启后，本机同一用户的程序可读取主线交接摘要和汇报进度。完成须由你确认。</small>
    <button
      class="line"
      v-if="native && s.allowCLI"
      :aria-pressed="!!s.allowTasks"
      @click="change(() => (s.allowTasks = !s.allowTasks))"
    >
      <Layers />允许按任务接入<span style="margin-left: auto">{{ s.allowTasks ? '已开启' : '已关闭' }}</span>
    </button>
    <small v-if="native && s.allowCLI"
      >允许本机程序按工程键创建项目和任务、读取交接与待确认清单、汇报进度。私有草稿除外。</small
    >
    <button class="line" v-if="native && s.allowCLI" @click="cliGuide"><Copy />复制智能体接入说明</button>
    <h3>键盘操作</h3>
    <div class="line">切换主导航<kbd>1 – 5</kbd></div>
    <div class="line">折叠或展开侧栏<kbd>[</kbd></div>
    <div class="line">返回上一页<kbd>⌥ ←</kbd></div>
    <div class="line">关闭弹层或取消<kbd>Esc</kbd></div>
    <div class="line">菜单栏速览<kbd>⌘ ⇧ J</kbd></div>
    <div class="line"><SquarePen />快速记录<kbd>⌘ N</kbd></div>
    <div class="line"><Search />搜索任务<kbd>⌘ K</kbd></div>
    <p>关窗后释放工作台，可从菜单栏或程序坞重新打开。按 ⌘ Q 完全退出。</p>
  </div>
</template>
