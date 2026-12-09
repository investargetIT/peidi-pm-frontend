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

.low {
  color: #0958d9;
  background-color: #e6f0ff;
}

.middle {
  color: #ad6800;
  background-color: #fff7e6;
}

.close {
  color: #8c8c8c;
  background-color: #f2f3f5;
}

.high {
  color: #389e0d;
  background-color: #f6ffed;
}
</style>
