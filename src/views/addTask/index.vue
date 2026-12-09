<script lang="ts" setup>
import addTask from "../classify/addTask.vue";
</script>

<template>
  <div class="container">
    <addTask actionType="new" autoSaveKey="peidi_task_draft" />
  </div>
</template>

<style scoped lang="scss">
.container {
  width: 100%;
  max-width: 1200px;
  padding: 8px 16px 24px;
  margin: 0 auto;
}
</style>
