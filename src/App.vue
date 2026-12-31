<script setup lang="ts">
import SidebarNav from './features/workspace/SidebarNav.vue'
import PageHeader from './features/workspace/PageHeader.vue'
import ProjectHub from './features/project/ProjectHub.vue'
import WorkHome from './features/home/WorkHome.vue'
import InboxPage from './features/inbox/InboxPage.vue'
import TaskStudio from './features/task/TaskStudio.vue'
import Roadmap from './features/roadmap/Roadmap.vue'
import Atlas from './features/structure/Atlas.vue'
import WorkLog from './features/project/WorkLog.vue'
import Dialogs from './app/Dialogs.vue'
import { Route, Plus } from 'lucide-vue-next'
import { dark } from './features/workspace/theme'
import { collapse, fatal, rendered, page, project, busy, routeVisit, graphSelect, selection, lens } from './stores/view'
import { projectTasks, projectPlans, current } from './stores/tasks'
import { displayPlan, plan } from './features/roadmap/selection'
import * as navigation from './features/workspace/navigation'
import { beginProject, editSource } from './features/project/intake'
import { openDocument } from './features/knowledge/document'
import { edit } from './features/task/editor'
import { switchMain, continueWork } from './features/continuity/actions'
import { timeAgo, when } from './stores/time'
import { assign } from './features/inbox/actions'
import { displayProject } from './features/project/labels'
import { editPlan, editStep, copyRequest } from './features/roadmap/actions'
import { handoff } from './features/agent/handoff'
import { model, beginRename, bindNode, updateLink, editDiagram, saveDiagram } from './features/structure/diagram'
import { useDesktop } from './app/useDesktop'
import './features/structure/merge.css'

const { go, viewProjectTask, toRoute, setLens, showTask, waitingQueue, visit, atlas } = navigation
useDesktop()
</script>
<template>
  <div class="app" :class="{ dark, compact: collapse }">
    <div v-if="fatal" class="fatal">未能打开本地工作区<br />{{ fatal }}</div>
    <template v-else-if="rendered">
      <SidebarNav />
      <main>
        <PageHeader />
        <ProjectHub
          v-if="[7, 8, 9].includes(page)"
          :key="page + project"
          :page="page"
          :project="project"
          :tasks="projectTasks"
          :plans="projectPlans"
          :plan="displayPlan"
          @go="go"
          @intake="beginProject"
          @task="viewProjectTask"
          @source="editSource"
          @document="openDocument"
          @route="toRoute"
          @edit="edit(undefined, project)"
          @switch-main="switchMain"
          @lens="setLens"
        />
        <WorkHome
          v-else-if="page === 6"
          :busy="busy"
          :ago="timeAgo"
          @view="showTask"
          @document="openDocument"
          @back="continueWork('return', '', $event)"
          @resume="continueWork('return-main', '', $event)"
          @waiting="waitingQueue"
          @tasks="go(0)"
          @capture="edit()"
          @route="toRoute"
          @overview="go(8, $event)"
        />
        <InboxPage
          v-else-if="page === 1"
          :busy="busy"
          @view="viewProjectTask"
          @assign="assign"
          @capture="edit(undefined, '')"
          @now="continueWork('now', '', $event)"
        />
        <TaskStudio v-else-if="page === 0" />
        <div v-else-if="page === 5 && !plan" class="noRoad empty">
          <Route />
          <h2>{{ displayProject(project) }} 尚无开发路线</h2>
          <p>未关联的步骤会显示为待核实。</p>
          <button class="primary" @click="editPlan()"><Plus />导入计划</button>
        </div>
        <Roadmap
          v-else-if="page === 5 && displayPlan"
          :plan="displayPlan"
          :key="routeVisit"
          :initial="graphSelect"
          :when="when"
          @plan="editPlan"
          @switch="toRoute"
          @edit="editStep"
          @copy="copyRequest"
          @handoff="handoff"
          @task="viewProjectTask"
        />
        <Atlas
          v-else-if="page === 2 || page === 3"
          ref="atlas"
          :key="visit"
          :project="current"
          :items="projectTasks"
          :busy="busy"
          :initial="graphSelect"
          :initial-task="selection"
          :lens="lens"
          :model="model"
          @lens="setLens"
          @edit="edit($event, current)"
          @view="viewProjectTask"
          @rename="beginRename"
          @bind="bindNode"
          @document="openDocument"
          @link="updateLink"
          @diagram="editDiagram"
          @move="saveDiagram"
        />
        <WorkLog v-else />
      </main>
      <Dialogs />
    </template>
  </div>
</template>
