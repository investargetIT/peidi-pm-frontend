<script lang="ts" setup>
import addTask from "../classify/addTask.vue";
import { ddAuthFun } from "@/utils/ddApi";

// 钉钉环境：配置 jsapi（dd.config），否则独立新建页的钉钉通讯录选人无法弹出
if (navigator.userAgent.includes("DingTalk")) {
  ddAuthFun();
}
</script>

<template>
  <div class="add-task-page">
    <div class="add-task-inner">
      <addTask actionType="new" autoSaveKey="peidi_task_draft" />
    </div>
  </div>
</template>

<style scoped lang="scss">
.add-task-page {
  box-sizing: border-box;
  width: 100%;
}

/* 靠左对齐、限宽；左边距与任务列表 .container 一致 */
.add-task-inner {
  box-sizing: border-box;
  width: 100%;
  max-width: 1120px;
  padding: 0 30px 24px;
}
</style>
