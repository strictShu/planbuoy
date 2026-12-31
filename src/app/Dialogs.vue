<script setup lang="ts">
import AssignForm from '../features/inbox/AssignForm.vue'
import SettingsPanel from '../features/workspace/SettingsPanel.vue'
import PlanForm from '../features/roadmap/PlanForm.vue'
import DiagramForms from '../features/structure/DiagramForms.vue'
import DocumentForm from '../features/knowledge/DocumentForm.vue'
import ProjectForms from '../features/project/ProjectForms.vue'
import SearchResults from '../features/task/SearchResults.vue'
import TaskEditor from '../features/task/TaskEditor.vue'
import { X } from 'lucide-vue-next'
import { modal, create, lens, draft, toast } from '../stores/view'
import { close } from '../features/workspace/dialogs'
import { planForm } from '../features/roadmap/draft'
import { routeDraft } from '../features/task/draft'
import { intake } from '../features/project/draft'
</script>
<template>
  <div v-if="modal" class="shade" @click.self="close()">
    <section
      class="modal"
      role="dialog"
      aria-modal="true"
      :class="{ drawer: modal === 'edit' && !create, diagramDialog: modal === 'diagram' }"
    >
      <div class="mhead">
        <strong>{{
          modal === 'plan'
            ? planForm.id
              ? '编辑路线'
              : '导入计划'
            : modal === 'edit' && routeDraft
              ? '记录断点 · ' + routeDraft.step.code + ' · ' + routeDraft.step.priority
              : modal === 'edit'
                ? create
                  ? '记录任务'
                  : '任务详情'
                : modal === 'search'
                  ? '搜索任务'
                  : modal === 'project'
                    ? intake.existing
                      ? '接入已有项目'
                      : '新建项目'
                    : modal === 'rename'
                      ? '节点改名'
                      : modal === 'assign'
                        ? '整理收集箱'
                        : modal === 'document'
                          ? '任务文档'
                          : modal === 'source'
                            ? '关联资料'
                            : modal === 'diagram'
                              ? lens === 'product'
                                ? '产品全景'
                                : '业务流程'
                              : '偏好设置'
        }}</strong
        ><small v-if="modal === 'edit' && draft?.demo">示例数据</small
        ><button @click="close()" title="关闭"><X /></button>
      </div>
      <AssignForm />
      <SettingsPanel />
      <PlanForm />
      <DiagramForms />
      <DocumentForm />
      <ProjectForms />
      <SearchResults />
      <TaskEditor />
    </section>
  </div>
  <div v-if="toast" class="toast">{{ toast }}</div>
</template>
