<template>
  <div
    :class="{
      item: true,
      low: level == '低',
      middle: level == '中',
      high: level == '高'
    }"
  >
    {{ level }}
  </div>
</template>

<script setup lang="ts">
const { level } = defineProps(["level"]);
</script>

<style lang="scss" scoped>
.item {
  display: flex;
  align-items: center;
  justify-content: center;
  min-width: 34px;
  height: 22px;
  padding: 0 8px;
  font-size: 12px;
  font-weight: 600;
  border-radius: 6px;
}

/* 单色系：灰 → 主色浅底 → 主色实底，用深浅表达轻重 */
.low {
  color: #8c8c8c;
  background-color: #f2f3f5;
}

.middle {
  color: var(--el-color-primary);
  background-color: var(--el-color-primary-light-9);
}

.high {
  color: #fff;
  background-color: var(--el-color-primary);
}
</style>
