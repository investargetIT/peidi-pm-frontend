<template>
  <div>
    <el-dialog v-model="dialogVisible" title="关闭任务" width="560px" align-center :close-on-click-modal="false">
      <el-form :model="form" ref="formRef" :rules="rules" label-position="top">
        <el-form-item label="工作内容" prop="workContent">
          <div class="close-workcontent">{{ form.workContent }}</div>
        </el-form-item>
        <el-form-item label="附加描述" prop="description">
          <el-input type="textarea" :rows="4" resize="vertical" placeholder="填写关闭原因 / 附加说明（必填）"
            v-model="form.description"></el-input>
        </el-form-item>
      </el-form>
      <template #footer>
        <div class="dialog-footer">
          <el-button @click="dialogVisible = false">取消</el-button>
          <el-button type="primary" @click="submitForm">确认关闭</el-button>
        </div>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { ref, watch } from 'vue';
import {
  getTaskRecord,
  newTaskRecord,
  deleteTaskRecord,
  updateTaskRecord,
  getOneTask,
  updateTask
} from "../../api/pmApi";
import dayjs from 'dayjs';
import { message } from "@/utils/message";
import { isExternalTask } from "./utils";
const dialogVisible = defineModel('closeModalShow');

const { closeData } = defineProps(['closeData']);
const emits = defineEmits(['refresh']);
const rules = ref({
  workContent: [
    { required: true, message: '请输入工作内容', trigger: 'blur' }
  ],
  description: [
    { required: true, message: '请输入附加描述', trigger: 'blur' }
  ]
});
const pickerOptions = ref({
  shortcuts: [
    {
      text: '今天',
      onClick(picker) {
        const start = new Date();
        const end = new Date();
        picker.$emit('pick', [start, end]);
      }
    }
  ]
});
let ddUserInfo = localStorage.getItem("ddUserInfo");
if (ddUserInfo) {
  ddUserInfo = JSON.parse(ddUserInfo);
}
const username = ref(ddUserInfo.name); // 替换为获取当前登录用户名的逻辑
const form = ref({
  timeRange: [new Date(), new Date()],
  workContent: ddUserInfo.name + ' 标记为任务关闭',
  description: ''
});
const openDialog = () => {
  dialogVisible.value = true;
};
const formRef = ref(null);
let isLoading = false;
const submitForm = () => {
  formRef.value.validate(valid => {
    if (valid) {
      // 处理表单提交
      console.log('表单已提交:', form.value);
      if (isLoading) {
        return
      }
      isLoading=true;
      newTaskRecord({
        content: form.value.workContent,
        descriptionExt: form.value.description,
        endTime: dayjs(new Date()).format('YYYY-MM-DD HH:mm:ss'),
        startTime: dayjs(new Date()).format('YYYY-MM-DD HH:mm:ss'),
        taskId: closeData.id,
        worker: { userName: ddUserInfo.name, userId: ddUserInfo.userid }
      }).then(res => {
        const { code, data } = res;
        if (code == 200) {
          // 带上 workerIds：接口按 workerIds 重建承接人，缺失会被清空
          const payload = JSON.parse(JSON.stringify(closeData));
          payload.workers = (payload.workers || []).map(item => ({
            ...item,
            userName: item.userName || item.name,
            userId: item.emplId || item.userId,
            identify: isExternalTask(item.userId) ? 'worker_ex' : 'worker'
          }));
          payload.workerIds = payload.workers;
          payload.statusId = 70;
          updateTask(payload)
          .then(res => {
            const { code , data } = res;
            if (code == 200) {
              message("关闭任务成功", { type: "success" });
              dialogVisible.value = false;
              emits('refresh')
            }
          })
          .finally(() => {
            isLoading = false;
          });
        }
      });
      
    } else {
      console.log('表单验证失败');
      return false;
    }
  });
};
watch(() => dialogVisible.value, (newVal) => {
  if (!newVal) {
    // 重置表单
    form.value = {
      timeRange: [new Date(), new Date()],
      workContent: '',
      description: ''
    };
  }
});
</script>

<style scoped>
.close-workcontent {
  width: 100%;
  padding: 8px 12px;
  font-size: 14px;
  color: #1f2329;
  background: #f7f9fc;
  border: 1px solid var(--pure-border-color);
  border-radius: 8px;
}

.dialog-footer {
  display: flex;
  gap: 12px;
  justify-content: flex-end;
}

.dialog-footer .el-button + .el-button {
  margin-left: 0;
}
</style>