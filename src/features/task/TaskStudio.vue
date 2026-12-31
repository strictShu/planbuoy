<script setup lang="ts">
import Agent from '../agent/Agent.vue'
import TaskBrief from './TaskBrief.vue'
import Continuity from '../continuity/Continuity.vue'
import EvidenceList from '../evidence/EvidenceList.vue'
import {
  SlidersHorizontal,
  ChevronDown,
  Check,
  Pin,
  Inbox,
  Route,
  ArrowUpRight,
  Box,
  Copy,
  SquarePen,
  Files,
  ChevronRight,
  Network,
  CircleCheck,
  History,
  Waypoints,
  Plus,
  GitFork,
  RotateCcw,
} from 'lucide-vue-next'
import { displayProject } from '../project/labels'
import * as view from '../../stores/view'
import { rows, filters, applyFilter, filterCounts, measureQueue, visibleGroups, chosen } from './queue'
import { type Status, statuses, state as s } from '../../stores/workspace'
import { edit, editDetail, completeDetail } from './editor'
import { statusIcons } from '../workspace/sidebar'
import { status, blocked, task, focus } from '../../stores/tasks'
import { timeAgo, when } from '../../stores/time'
import { position } from '../roadmap/selection'
import { toRoute, go, showTask, locateMain, trail } from '../workspace/navigation'
import { handoff } from '../agent/handoff'
import { message, change, record } from '../../stores/transactions'
import { pin, roleFor, continueWork } from '../continuity/actions'
import { openDocument } from '../knowledge/document'
import { chosenLinks, toggleDetails, historyOpen, history, connectionsOpen, relatedDone, related } from './details'
import { locateNode } from '../structure/diagram'
import TaskFeatureLinks from '../structure/TaskFeatureLinks.vue'
import { native } from '../../services/desktop'

const { project, showFilters, filter, selection, busy, interruption, panel, peek } = view
</script>
<template>
  <div class="studio">
    <section class="queue">
      <div class="qhead">
        <h1>
          {{ displayProject(project) || '任务列表' }}<em>{{ rows.length }}</em>
        </h1>
        <div class="filters">
          <button class="filterBtn" @click="showFilters = !showFilters" aria-label="筛选任务">
            <SlidersHorizontal />{{ filter }}<ChevronDown />
          </button>
          <div class="filterMenu" v-if="showFilters">
            <button v-for="opt in filters" @click="applyFilter(opt)">
              <Check v-if="opt === filter" />{{ opt }}<em>{{ filterCounts.get(opt) || 0 }}</em>
            </button>
          </div>
        </div>
      </div>
      <div class="scrollQueue" ref="panel" :data-total="rows.length" @scroll="measureQueue">
        <div v-for="g in visibleGroups" :key="g.title" class="group">
          <div class="grouphead">
            <Pin v-if="g.title === '个人主线'" /><span
              v-else
              class="dot"
              :class="'c' + statuses.indexOf(g.title as Status)"
            ></span
            >{{ g.title }}<em v-if="g.title !== '个人主线'">{{ g.list.length }}</em>
          </div>
          <div :style="{ paddingTop: g.before + 'px', paddingBottom: g.after + 'px' }" class="groupRows">
            <button
              v-for="t in g.visible"
              :data-task-id="t.id"
              class="taskrow"
              :class="{ picked: chosen?.id === t.id }"
              :key="t.id"
              @click="selection = t.id"
              @dblclick="edit(t)"
              :aria-pressed="chosen?.id === t.id"
            >
              <div class="taskline">
                <component :is="statusIcons[status(t)]" :class="'c' + status(t)" /><b>{{ t.title }}</b>
              </div>
              <div class="metaline">
                <span>{{ displayProject(t.project) || '收集箱' }}</span
                ><i></i><Agent :name="t.agent" />{{ t.agent }}<time>{{ timeAgo(t.date) }}</time>
              </div>
            </button>
          </div>
        </div>
        <div class="empty" v-if="!rows.length">
          <Inbox />
          <h3>这里暂时没有任务</h3>
        </div>
      </div>
      <div class="queuebottom"><kbd>↑</kbd><kbd>↓</kbd> 切换任务 <span></span><kbd>↵</kbd> 编辑</div>
    </section>
    <section v-if="chosen" class="reading" :data-desk-task="chosen.id" ref="peek" :key="chosen.id">
      <div class="topmeta">
        <button
          v-if="position"
          class="routeShortcut"
          :title="position.plan.title + ' · ' + chosen.id"
          @click="toRoute(position.plan.id, position.step.code)"
        >
          <Route /><span>{{ position.plan.title }}</span> / {{ position.step.code }} · {{ position.step.priority
          }}<ArrowUpRight />
        </button>
        <template v-else
          ><Box /><span>{{ displayProject(chosen.project) || '收集箱' }}</span
          ><code>{{ chosen.id }}</code></template
        >
        <small v-if="chosen.demo">示例</small>
        <div class="metaTools">
          <button data-action="handoff" title="复制交接摘要 (⌘ ↵)" @click="handoff(chosen)"><Copy />复制交接</button>
          <button
            :title="chosen.id === s.focus ? '个人主线' : '设为个人主线'"
            :class="{ pinned: chosen.id === s.focus }"
            @click="
              chosen.id === s.focus
                ? message('这是当前主线')
                : change(() => {
                    const target = chosen!
                    pin(target)
                    record(target, '设为主线')
                  }, '已设为主线')
            "
          >
            <Pin />
          </button>
          <button title="编辑任务" @click="edit(chosen)"><SquarePen /></button>
        </div>
      </div>
      <h2>{{ chosen.title }}</h2>
      <div class="facts">
        <span :class="'badge c' + status(chosen)">
          <component :is="statusIcons[status(chosen)]" />{{ chosen.status }}
        </span>
        <span class="taskRole">{{ position ? chosen.id + ' · ' : '' }}{{ roleFor(chosen) }}</span>
        <span class="agent"><Agent :name="chosen.agent" />{{ chosen.agent }}</span>
        <span :title="when(chosen.date)">{{ timeAgo(chosen.date) }}更新</span>
      </div>
      <TaskBrief
        :key="chosen.date"
        :task="chosen"
        :planned="!!position"
        :prerequisites="blocked(chosen).map((id) => task(id)?.title || id)"
        :busy="busy"
        @edit="editDetail"
        @complete="completeDetail"
        @dependencies="go(3, chosen.project, chosen.id)"
      />
      <TaskFeatureLinks v-if="chosen.project" :task="chosen" :tasks="related"
        :origin="trail.at(-1)?.project === chosen.project ? trail.at(-1)?.canvas?.feature?.picked : undefined"
        @locate="locateNode(chosen, 'function', $event)" />
      <button v-if="chosen.document" data-action="document" class="docLine" @click="openDocument(chosen)">
        <Files /><span :title="chosen.document.location"
          >{{ chosen.document.section }} · {{ chosen.document.location }}</span
        >
        <small v-if="chosen.document" :data-document-state="chosen.document.state">{{ chosen.document.state }}</small>
        <ChevronRight />
      </button>
      <button
        v-for="link in chosenLinks"
        :key="link.lens + link.path"
        class="docLine"
        data-action="locate-node"
        :title="link.label"
        :data-automatic="link.automatic"
        :data-node="link.path"
        :data-lens="link.lens"
        @click="locateNode(chosen, link.lens, link.path)"
      >
        <Network /><span>{{ link.lens === 'product' ? '产品全景' : '业务流程' }} · {{ link.label }}</span
        ><ChevronRight />
      </button>
      <Continuity
        v-if="native"
        v-model="interruption"
        :task="chosen"
        :busy="busy"
        @act="continueWork"
        @view="showTask"
      />
      <div class="disclosures">
        <details v-if="chosen.evidence?.length" class="versions">
          <summary>
            <CircleCheck />版本与验证<small>{{ chosen.evidence.length }} 条记录</small><ChevronRight />
          </summary>
          <EvidenceList :history="chosen.evidence" />
        </details>
        <details class="progress" @toggle="toggleDetails($event, 'history')">
          <summary><History />进展历史<ChevronRight /></summary>
          <div v-if="historyOpen" class="trail">
            <div v-if="chosen.next" class="fullNext">
              <b>下一步原文</b>
              <p>{{ chosen.next }}</p>
            </div>
            <div v-for="(event, index) of history" :key="index" class="event">
              <div class="symbol"><Agent :name="event.agent.split(' · ')[0]" /></div>
              <div>
                <b>{{ event.agent }}</b
                ><time :title="when(event.time)">{{ timeAgo(event.time) }}</time>
                <p>{{ event.details }}</p>
              </div>
            </div>
            <button class="plain" @click="go(4)">全部工作记录<ArrowUpRight /></button>
          </div>
        </details>
        <details v-if="chosen.project" class="connections" @toggle="toggleDetails($event, 'connections')">
          <summary><Waypoints />关联关系<ChevronRight /></summary>
          <template v-if="connectionsOpen">
            <button v-if="!chosen.document" data-action="document" class="docLine" @click="openDocument(chosen)">
              <Files />关联任务文档
            </button>
            <div class="sectionhead">
              <h3>关联模块</h3>
              <button @click="go(2, chosen.project, chosen.modules[0])">项目架构<ArrowUpRight /></button>
            </div>
            <div class="mapline" v-if="chosen.modules.length">
              <template v-for="(m, i) in chosen.modules">
                <span class="join" v-if="i"></span
                ><button
                  :data-module-slot="(s.modules[chosen.project]?.indexOf(m) ?? -1) % 3"
                  @click="go(2, chosen.project, m)"
                >
                  <Box />{{ m }}
                </button>
              </template>
            </div>
            <button class="plain" v-else @click="edit(chosen)"><Plus />关联模块</button>
            <button class="prereq" @click="go(3, chosen.project, chosen.id)">
              <GitFork />任务依赖
              <span v-if="chosen.deps.length" :class="{ ok: !blocked(chosen).length }"
                >{{ chosen.deps.length - blocked(chosen).length }} / {{ chosen.deps.length }} 前置已完成</span
              ><span v-else>无前置任务</span><ChevronRight />
            </button>
            <div class="projectBar">
              <span>项目进度</span>
              <div class="bars" :title="relatedDone + ' / ' + related.length + ' 项完成'">
                <i
                  v-for="i in Math.min(related.length, 40)"
                  :class="{
                    filled: i <= Math.round((relatedDone / related.length) * Math.min(related.length, 40)),
                  }"
                ></i>
              </div>
              <small>{{ relatedDone }} / {{ related.length }} 已完成</small>
            </div>
            <div class="detailId">任务编号　{{ chosen.id }}</div>
          </template>
        </details>
        <details v-else>
          <summary><Waypoints />关联关系</summary>
          <button v-if="!chosen.document" data-action="document" class="docLine" @click="openDocument(chosen)">
            <Files />关联任务文档
          </button>
          <button class="prereq" @click="edit(chosen)"><Box />移入项目<ChevronRight /></button>
        </details>
      </div>
    </section>
    <section v-else class="quiet">
      <h2>{{ filter === '未完成' ? '没有未完成的任务' : '没有符合条件的任务' }}</h2>
      <p>{{ filter === '未完成' ? '新的工作进展会显示在这里。' : '换个筛选条件看看。' }}</p>
      <button v-if="focus" class="ghost" @click="locateMain"><RotateCcw />回到主线</button>
    </section>
  </div>
</template>
