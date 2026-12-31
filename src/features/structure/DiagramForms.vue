<script setup lang="ts">
import Structure from './Structure.vue'
import { Copy } from 'lucide-vue-next'
import * as view from '../../stores/view'
import * as diagram from './diagram'
import * as formState from './draft'
import { close } from '../workspace/dialogs'
import { displayProject } from '../project/labels'
import { task } from '../../stores/tasks'

const { modal, busy, project, lens, input } = view
const {
  saveRename,
  saveDiagram,
  copyStructureRequest,
  exampleText,
  diagramReview,
  model,
  pendingRows,
  mergePages,
  mergePage,
  showMergePage,
  showPending,
  visibleMerge,
  mergePath,
  activeMerge,
  chooseMerge,
  needsRemoval,
  confirmUnlink,
  canSaveDiagram,
  mergePanel,
} = diagram
const { renameDraft, renameError, diagramText } = formState
</script>
<template>
  <form v-if="modal === 'rename'" class="body" @submit.prevent="saveRename">
    <label
      >新名称
      <input
        ref="input"
        data-action="rename-input"
        v-model="renameDraft.value"
        required
        maxlength="48"
        :disabled="busy"
        @input="renameError = ''"
      />
    </label>
    <small>{{
      renameDraft.automatic
        ? '仅修改全景显示名，沿用原能力的任务和资料。'
        : '同步更新子节点路径，保留关联任务、原文定位和手调位置。'
    }}</small>
    <p v-if="renameError" role="alert">{{ renameError }}</p>
    <div class="bottom">
      <button type="button" data-action="cancel-rename" :disabled="busy" @click="close(true)">取消</button>
      <button
        type="submit"
        data-action="save-rename"
        class="primary"
        :disabled="busy || !renameDraft.value.trim() || renameDraft.value.trim() === renameDraft.oldName"
      >
        保存名称
      </button>
    </div>
  </form>
  <form v-if="modal === 'diagram'" class="body diagramForm" @submit.prevent="saveDiagram()">
    <div class="diagramTools">
      <strong>{{ displayProject(project) }}</strong>
      <button type="button" data-action="copy-request" @click="copyStructureRequest"><Copy />复制整理请求</button>
      <button type="button" :disabled="!!diagramText" @click="diagramText = exampleText">填入演示示例</button>
    </div>
    <label
      >结构 · 每行 2–8 项，用 {{ lens === 'product' ? ' > ' : ' → ' }} 分隔，每项最多 48 字
      <textarea
        v-model="diagramText"
        :disabled="busy"
        rows="5"
        :placeholder="exampleText"
        :aria-invalid="!!diagramReview.error"
      />
    </label>
    <p v-if="diagramReview.error" role="alert">{{ diagramReview.error }}</p>
    <template v-else-if="diagramReview.result">
      <div class="diagramPreview">
        <Structure
          v-if="diagramReview.result.model.text"
          :model="diagramReview.result.model"
          :project="project"
          :project-label="displayProject(project)"
          :process="lens === 'process'"
          :scale="1"
          busy
          readonly
        />
        <p v-else>{{ model.text ? '保存后将清空本视图的结构与位置' : '粘贴路径后在这里预览' }}</p>
      </div>
      <div class="diagramDiff" aria-live="polite">
        <strong v-if="!diagramReview.result.changed">结构未变化</strong>
        <template v-else>
          <strong v-if="diagramReview.result.renamed" data-change="renamed"
            >改名 {{ diagramReview.result.renamed }} 个节点</strong
          >
          <strong v-if="diagramReview.result.added.length || diagramReview.result.removed.length"
            >新增 {{ diagramReview.result.added.length }} 条 · 移除 {{ diagramReview.result.removed.length }} 条</strong
          >
          <div v-for="line in diagramReview.result.added" :key="'+' + line" data-change="added">
            ＋ 新增　{{ line }}
          </div>
          <div v-for="line in diagramReview.result.removed" :key="'-' + line" data-change="removed">
            − 移除　{{ line }}
          </div>
        </template>
      </div>
      <div v-if="diagramReview.result.rows.length" class="mergeReview" ref="mergePanel">
        <div class="mergeHead">
          <strong
            >节点改名 · 已对应 {{ diagramReview.result.renamed }} 项<span v-if="pendingRows.length">
              · 待核对 {{ pendingRows.length }} 项</span
            ></strong
          >
          <small>同一父节点下可保留关联。保存结构时确认所选对应关系。</small>
          <div v-if="mergePages > 1" class="mergePager">
            <button type="button" data-action="merge-prev" :disabled="!mergePage" @click="showMergePage(mergePage - 1)">
              上一页
            </button>
            {{ mergePage + 1 }} / {{ mergePages }}
            <button
              type="button"
              data-action="merge-next"
              :disabled="mergePage + 1 >= mergePages"
              @click="showMergePage(mergePage + 1)"
            >
              下一页
            </button>
            <button v-if="pendingRows.length" type="button" data-action="merge-pending" @click="showPending">
              查看待核对
            </button>
          </div>
        </div>
        <div
          v-for="row in visibleMerge"
          :key="row.from"
          class="mergeRow"
          :data-from="row.from"
          :data-state="row.choice === 'delete' ? 'delete' : row.choice ? 'mapped' : 'pending'"
          :data-suggested="!!row.suggestion && row.choice === row.suggestion"
        >
          <div class="mergeOrigin">
            <strong>{{ mergePath(row.from) }}</strong>
            <small
              >原分支 · {{ row.taskCount }} 项任务 · {{ row.positions }} 处手调位置{{
                row.sources ? ' · ' + row.sources + ' 处原名' : ''
              }}</small
            >
          </div>
          <div class="mergeChoice">
            <select
              :aria-label="'对应新路径 ' + mergePath(row.from)"
              data-action="merge-target"
              :value="row.choice"
              @focus="activeMerge = row.from"
              @pointerdown="activeMerge = row.from"
              :disabled="busy"
              @change="chooseMerge(row.from, ($event.target as HTMLSelectElement).value)"
            >
              <option value="">{{ row.required ? '选择新路径或删除' : '独立增删' }}</option>
              <option
                v-for="path in row.options.length <= 100 || activeMerge === row.from
                  ? row.options
                  : row.choice && row.choice !== 'delete'
                    ? [row.choice]
                    : []"
                :key="path"
                :value="path"
              >
                {{ mergePath(path) }}
              </option>
              <option value="delete">删除原节点</option>
            </select>
            <button
              v-if="row.choice"
              type="button"
              data-action="reset-mapping"
              :disabled="busy"
              @click="chooseMerge(row.from, '')"
            >
              撤销
            </button>
            <button
              v-if="row.suggestion && row.choice !== row.suggestion"
              type="button"
              data-action="apply-suggestion"
              :disabled="busy"
              @click="chooseMerge(row.from, row.suggestion)"
            >
              采用建议
            </button>
          </div>
          <div class="mergeReason">
            <template v-if="row.choice === 'delete'">移除原分支，保留任务。</template>
            <template v-else-if="row.choice">
              {{ row.choice === row.suggestion ? '子树完全一致且唯一，建议对应' : '已指定' }} ·
              {{ mergePath(row.choice) }}
            </template>
            <template v-else-if="row.suggestion">子树完全一致且唯一 · {{ mergePath(row.suggestion) }}</template>
            <template v-else>缺少唯一的子树依据{{ row.required ? '，请核对对应关系。' : '。' }}</template>
          </div>
        </div>
      </div>
      <p v-if="diagramReview.result.conflict" role="alert">{{ diagramReview.result.conflict }}</p>
      <div v-if="needsRemoval" class="lostLinks" role="alert">
        <strong>以下节点将移除，相关任务链接、原文定位和手调位置将清除。</strong>
        <p>改名仅支持同一父节点下的迁移。换父节点后请重新关联任务。</p>
        <p v-for="path in diagramReview.result.removedMetadata" :key="path">{{ mergePath(path) }}</p>
        <p v-for="[path, ids] in diagramReview.result.lost" :key="path">
          {{ mergePath(path) }} · {{ ids.map((id) => task(id)?.title || '任务已失联').join('、') }}
        </p>
        <label
          ><input
            v-model="confirmUnlink"
            type="checkbox"
            data-action="confirm-unlink"
          />确认移除上述节点和关联，保留任务</label
        >
      </div>
    </template>
    <div class="diagramTools">
      <small>{{ diagramReview.result?.pending ? '请先核对改名或删除' : '换父节点时需重新关联' }}</small>
      <button type="button" data-action="cancel-diagram" @click="close(true)">取消</button>
      <button type="submit" class="primary" :disabled="busy || !canSaveDiagram">
        {{ diagramText.trim() || !model.text ? '保存结构' : '清空结构' }}
      </button>
    </div>
  </form>
</template>
