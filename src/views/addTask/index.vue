<script lang="ts" setup>
import addTask from "../classify/addTask.vue";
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
