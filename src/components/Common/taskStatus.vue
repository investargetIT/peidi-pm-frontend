<template>
  <div
    :class="{
      item: true,
  low: statusName == '待处理',
  middle: statusName == '进行中',
  high: statusName == '已完成',
  close: statusName == '已关闭',
      
    }"
  >
    {{ statusName }}
  </div>
</template>

<script setup lang="ts">
const { statusName } = defineProps(["statusName"]);
</script>

<style lang="scss" scoped>
.item {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 54px;
  height: 22px;
  padding: 0 8px;
  font-size: 12px;
  font-weight: 600;
  color: #606266;
  white-space: nowrap;
  border-radius: 6px;
}

/* 单色系：待处理(最浅) → 进行中(中) → 已完成(实)；已关闭用中性灰 */
.low {
  color: var(--el-color-primary);
  background-color: var(--el-color-primary-light-9);
}

.middle {
  color: var(--el-color-primary);
  background-color: var(--el-color-primary-light-7);
}

.high {
  color: #fff;
  background-color: var(--el-color-primary);
}

.close {
  color: #8c8c8c;
  background-color: #f2f3f5;
}
</style>
