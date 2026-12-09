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

.low {
  color: #606266;
  background-color: #f2f3f5;
}

.middle {
  color: #ad6800;
  background-color: #fff7e6;
}

.high {
  color: #cf1322;
  background-color: #fff1f0;
}
</style>
