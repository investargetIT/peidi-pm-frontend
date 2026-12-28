<template>
  <el-dialog :close-on-click-modal="false" :width="'80%'" :close-on-press-escape="false" :show-close="false"
    v-model="jjj">
    <template #header>
      <div class="card-detail-header">
        <span class="card-detail-title">任务详情</span>
        <el-icon class="card-detail-close" @click="emit('close')">
          <Close />
        </el-icon>
      </div>
    </template>
    <div v-if="detail.contacters" class="card-detail-body">
      <el-descriptions :column="2" border>
        <el-descriptions-item label="工作内容">
          {{ detail.workContent || "-" }}
        </el-descriptions-item>
        <el-descriptions-item label="优先级">
          <Level :level="detail.priorityName" />
        </el-descriptions-item>
        <el-descriptions-item label="任务主题">
          {{ detail.workTypeName || "-" }}
        </el-descriptions-item>
        <el-descriptions-item label="对接人（原需求发起人）">
          {{ detail.contacters?.length ? detail.contacters.map(i => i.userName).join("、") : "-" }}
        </el-descriptions-item>
        <el-descriptions-item label="创建人">
          {{ detail.creator?.userName || "-" }}
        </el-descriptions-item>
        <el-descriptions-item label="负责人">
          {{ leaderNamesFromWorkers(detail.workerAds, userNameMap) || "-" }}
        </el-descriptions-item>
        <el-descriptions-item label="期望完成时间">
          {{ detail.expectEndDate || "-" }}
        </el-descriptions-item>
        <el-descriptions-item label="任务状态">
          <TaskStatus :statusName="detail.statusName" />
        </el-descriptions-item>
      </el-descriptions>
    </div>
    <template #footer>
      <div class="card-detail-footer">
        <el-button :disabled="detail.workers?.length || detail.statusName != '待处理'" @click="close">关闭任务</el-button>
        <el-tag v-if="detail.workers?.length" type="primary" effect="light" round>已分配</el-tag>
        <el-button type="primary" v-if="!detail.workers?.length" :disabled="detail.statusName != '待处理'"
          @click="examine">分配任务</el-button>
      </div>
    </template>
  </el-dialog>
</template>

<script setup lang="ts">
import { ref } from 'vue';
import {
  getTaskRecord,
  newTaskRecord,
  deleteTaskRecord,
  updateTaskRecord,
  getOneTask,
  updateTask
} from "../../api/pmApi";
import { useRouter } from 'vue-router';
import { ElMessageBox } from 'element-plus';
import Level from "../../components/Common/level.vue";
import TaskStatus from "../../components/Common/taskStatus.vue";
import { useUserNameMap, leaderNamesFromWorkers } from "@/utils/userNameMap";
const router = useRouter();
const jjj = ref(true)
const { visible, detailId } = defineProps(['visible', 'detailId'])
const emit = defineEmits(['closeTask', 'close','examine'])
const detail = ref({})
const userNameMap = useUserNameMap();
getOneTask({
  id: detailId
}).then(res => {
  const { code, data } = res;
  if (code == 200) {
    detail.value = data;
    if (detail.value?.workers?.length || detail.value?.statusName != '待处理') {
      // 把当前url的detailId的参数给去掉
      const query = { ...router.currentRoute.value.query };
      delete query.detailId;
      router.replace({ query });
      emit('close')
    }
  }else{
    emit('close')
  }
});

const close = () => {
  ElMessageBox.confirm("确定要关闭该任务吗？", "关闭确认", {
    type: "warning",
    confirmButtonText: "关闭",
    cancelButtonText: "取消"
  })
    .then(() => {
      emit('closeTask', detail.value);
      emit('close');
    })
    .catch(() => {});
}

const examine = () => {
  emit('examine', detail.value);
  emit('close')

}




</script>

<style scoped>
.card-detail-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.card-detail-title {
  font-size: 16px;
  font-weight: 700;
  color: #1f2329;
}

.card-detail-close {
  font-size: 18px;
  color: var(--el-color-danger);
  cursor: pointer;
}

.card-detail-body {
  overflow: hidden;
  border-radius: 10px;
}

.card-detail-body :deep(.el-descriptions__label) {
  width: 120px;
  font-size: 14px;
  font-weight: 600;
  color: #606266;
  background: #f7f9fc;
}

.card-detail-body :deep(.el-descriptions__content) {
  font-size: 14px;
  color: #1f2329;
}

.card-detail-body :deep(.el-descriptions__cell) {
  padding: 14px 16px;
}

.card-detail-footer {
  display: flex;
  gap: 10px;
  align-items: center;
  justify-content: flex-end;
}

.card-detail-footer .el-button + .el-button {
  margin-left: 0;
}
</style>