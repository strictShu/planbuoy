<script setup lang="ts">
import { modal, page, busy, confirm } from '../../stores/view'
import * as formState from './draft'
import { updateDocument, selectDocument } from './document'
import { displayProject } from '../project/labels'
import { task, projectTasks } from '../../stores/tasks'

const { docTask, docVersion, docID, docDirty, docPath, docSection } = formState
</script>
<template>
  <form v-if="modal === 'document' && docTask" class="body documentForm" @submit.prevent="updateDocument('save')">
    <b>{{ displayProject(docTask.project) || '收集箱' }} · {{ docTask.id }} · 版本 {{ docVersion }}</b>
    <label v-if="page === 9"
      >关联到<select
        :value="docID"
        :disabled="busy || docDirty"
        @change="selectDocument(task(($event.target as HTMLSelectElement).value)!)"
      >
        <option v-for="item of projectTasks" :key="item.id" :value="item.id">{{ item.title }} · {{ item.id }}</option>
      </select></label
    >
    <h3 v-else>{{ docTask.title }}</h3>
    <label
      >文档位置<textarea
        name="location"
        rows="2"
        v-model="docPath"
        :disabled="busy"
        maxlength="1024"
        placeholder="本地绝对路径或链接"
      ></textarea>
    </label>
    <label
      >章节<input
        name="section"
        v-model="docSection"
        :disabled="busy"
        maxlength="160"
        placeholder="填写完整标题，省略开头的 #"
    /></label>
    <p>
      保存后，位置与章节会进入交接。点击核对只读取这一个本地文件，不访问链接。支持 4 MiB 以内的 UTF-8 Markdown 标题或
      TXT 独立行，需唯一匹配。
    </p>
    <div class="docState" v-if="docTask.document && !docDirty" :data-document-state="docTask.document.state">
      <b>{{ docTask.document.state }}</b>
      <small v-if="docTask.document.checkedAt">{{ new Date(docTask.document.checkedAt).toLocaleString() }}</small>
      <p v-if="docTask.document.state === '不可用'">无法读取或找不到唯一章节。请检查位置、格式和标题后重试。</p>
      <p v-else-if="docTask.document.state === '变化待核实'">
        文件已变化。请先自行查看原文，确认时将重新读取这篇文档。
      </p>
      <p v-else>仅记录上次核对结果，不自动检查变化，也不代表任务验收。</p>
    </div>
    <div class="docActions">
      <button
        v-if="docTask.document && !docDirty"
        data-action="remove-document"
        type="button"
        :disabled="busy"
        @click="updateDocument('remove')"
      >
        {{ confirm === 'remove' ? '确认解除' : '解除关联' }}
      </button>
      <button
        v-if="docTask.document && !docDirty"
        data-action="check-document"
        type="button"
        class="outline"
        :disabled="busy"
        @click="updateDocument('check')"
      >
        核对这篇资料
      </button>
      <button
        v-if="!docDirty && docTask.document?.state === '变化待核实'"
        type="button"
        class="primary"
        data-action="confirm-document"
        :disabled="busy"
        @click="updateDocument('confirm')"
      >
        确认变化
      </button>
      <button
        v-if="docDirty || !docTask.document"
        class="primary"
        data-action="save-document"
        :disabled="busy || !docPath.trim() || !docSection.trim()"
      >
        保存关联
      </button>
    </div>
  </form>
</template>
