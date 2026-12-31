<script setup lang="ts">
import EvidenceList from '../evidence/EvidenceList.vue'
import { ChevronDown, Copy, Pin, Compass, ArrowUpRight, Check, Trash2 } from 'lucide-vue-next'
import * as view from '../../stores/view'
import { submitTitle, save, remove } from './editor'
import * as formState from './draft'
import { displayProject } from '../project/labels'
import { planned } from '../roadmap/selection'
import { state as s, statuses } from '../../stores/workspace'
import { message } from '../../stores/transactions'
import { handoff } from '../agent/handoff'
import { task } from '../../stores/tasks'
import { hasEdits, close } from '../workspace/dialogs'
import { go } from '../workspace/navigation'

const { modal, draft, create, newMod, confirm, busy, input } = view
const {
  routeDraft,
  advanced,
  clearDependencies,
  dirty,
  proofForm,
  toggle,
  addMod,
  dependencyQuery,
  dependencyResults,
  dependencyLimit,
  detailNext,
  proofDetails,
  proofText,
} = formState
</script>
<template>
  <template v-if="modal === 'edit' && draft">
    <div class="body">
      <input
        ref="input"
        class="titleInput"
        aria-label="任务标题"
        placeholder="记下你要做的事…"
        maxlength="140"
        v-model="draft.title"
        @keydown.enter.stop="submitTitle"
      />
      <button v-if="create && !routeDraft" class="disclose" @click="advanced = !advanced">
        <ChevronDown :class="{ flip: advanced }" />{{ advanced ? '收起详情' : '添加项目、执行者或下一步'
        }}<span>{{ displayProject(draft.project) || '收集箱' }}</span>
      </button>
      <div v-show="advanced" class="extra">
        <div class="fields">
          <label
            >归属<select
              v-model="draft.project"
              :disabled="!!routeDraft || !!planned(draft)"
              @change="clearDependencies()"
            >
              <option value="">收集箱</option>
              <option v-for="p in s.projects" :key="p" :value="p" :title="p">{{ displayProject(p) }}</option>
            </select></label
          >
          <label
            >状态<select v-model="draft.status">
              <option v-for="st of statuses">{{ st }}</option>
            </select></label
          >
          <label
            >执行者<input v-model="draft.agent" maxlength="30" list="agents" /><datalist id="agents">
              <option>我</option>
              <option>Codex</option>
              <option>Claude</option>
              <option>WorkBuddy</option>
            </datalist></label
          >
        </div>
        <div class="quick" v-if="!create && !routeDraft">
          <button class="plain" @click="dirty ? message('请先保存修改，再复制交接') : handoff(task(draft.id)!)">
            <Copy />复制交接</button
          ><button v-if="draft.id !== s.focus" class="plain" @click="save(true)"><Pin />设为个人主线</button
          ><span v-else class="label"><Compass />个人主线</span>
        </div>
        <label
          >进展与验收依据<textarea v-model="draft.note" rows="3" placeholder="已做了什么，在哪里验证的？"></textarea>
        </label>
        <label
          >下一步<textarea ref="detailNext" v-model="draft.next" rows="2" placeholder="回来时从哪里继续？"></textarea>
        </label>
        <label>意图<input v-model="draft.intent" maxlength="80" placeholder="例如，只讨论" /></label>
        <label>待定问题<input v-model="draft.question" maxlength="500" /></label>
        <label>资料引用<input v-model="draft.reference" maxlength="500" placeholder="文档章节或链接" /></label>
        <EvidenceList :history="draft.evidence" />
        <details class="addEvidence" ref="proofDetails">
          <summary>记录代码版本与验证</summary>
          <div class="proofFields">
            <label
              >改动模块<input list="proofModules" v-model="proofForm.module" maxlength="60" placeholder="如 任务与断点"
            /></label>
            <datalist id="proofModules">
              <option
                v-for="m in new Set([
                  ...draft.modules,
                  ...(draft.evidence || []).map((x) => x.module),
                  ...(s.modules[draft.project] || []),
                ])"
                :value="m"
              />
            </datalist>
            <label>代码版本<input v-model="proofForm.revision" placeholder="提交号或版本名" maxlength="100" /></label>
          </div>
          <label
            >验证环境<input
              list="envOptions"
              v-model="proofForm.environment"
              maxlength="40"
              placeholder="仅验证通过后填写"
          /></label>
          <datalist id="envOptions">
            <option
              v-for="env in new Set([
                '模拟',
                '实机',
                ...(draft.evidence || []).map((x) => x.environment).filter(Boolean),
              ])"
              :value="env"
            />
          </datalist>
          <label
            >通过依据<textarea
              ref="proofText"
              v-model="proofForm.proof"
              rows="2"
              maxlength="800"
              placeholder="通过的测试或验收结果"
            />
          </label>
          <small>只填模块和版本记录实现。验证通过后再填环境和依据。复验时请沿用原模块名和环境名。</small>
        </details>
        <p v-if="routeDraft">{{ s.focus ? '保存路线断点，保留个人主线。' : '保存后将此项设为主线。' }}</p>
        <template v-if="draft.project && !routeDraft">
          <div class="subhead">
            关联模块<button
              v-if="!create && draft.modules.length"
              @click="hasEdits() ? message('请先保存修改，再查看架构') : go(2, draft.project, draft.modules[0])"
            >
              查看架构<ArrowUpRight />
            </button>
          </div>
          <div class="chips">
            <button
              v-for="m of new Set([...(s.modules[draft.project] || []), ...draft.modules])"
              @click="toggle(draft.modules, m)"
              :class="{ on: draft.modules.includes(m) }"
            >
              {{ m }}
            </button>
          </div>
          <div class="addmod">
            <input
              placeholder="添加模块"
              maxlength="25"
              v-model="newMod"
              @keydown.enter.prevent="!$event.isComposing && addMod()"
            /><button class="ghost" @click="addMod">关联</button>
          </div>
          <div class="subhead">
            前置任务<button
              v-if="!create"
              @click="hasEdits() ? message('请先保存修改，再查看依赖') : go(3, draft.project, draft.id)"
            >
              查看依赖<ArrowUpRight />
            </button>
          </div>
          <input
            type="search"
            data-testid="dependency-search"
            aria-label="搜索前置任务"
            placeholder="搜索本项目编号或标题"
            v-model="dependencyQuery"
          />
          <small v-if="dependencyQuery"
            >匹配 {{ dependencyResults.matches }} 项 · 已选 {{ draft.deps.length }} 项</small
          >
          <p v-if="!dependencyResults.matches">没有符合条件的前置任务</p>
          <button
            v-for="t in dependencyResults.rows"
            :key="t.id"
            class="dependency"
            :data-id="t.id"
            :aria-pressed="draft.deps.includes(t.id)"
            @click="toggle(draft.deps, t.id)"
          >
            <span :class="{ on: draft.deps.includes(t.id) }"><Check v-if="draft.deps.includes(t.id)" /></span
            >{{ t.id }} · {{ t.title }}<small>{{ t.status }}</small>
          </button>
          <button v-if="dependencyResults.more" @click="dependencyLimit += 40">显示更多前置任务</button>
        </template>
      </div>
    </div>
    <div class="bottom fixed">
      <button class="delete" v-if="!create" @click="remove(draft)">
        <Trash2 />{{ confirm === draft.id ? '再次点击删除' : '删除' }}</button
      ><button class="ghost" @click="close()">取消</button
      ><button class="primary" :disabled="busy || !draft.title.trim()" @click="save()">
        {{ routeDraft ? (s.focus ? '保存断点' : '保存断点并设为主线') : create ? '记录' : '保存进度' }}<kbd>⌘ ↵</kbd>
      </button>
    </div>
  </template>
</template>
