<script lang="ts" setup>
import { ref, computed } from "vue";
import * as dd from "dingtalk-jsapi";
import { message } from "@/utils/message";
import { extractEmplId } from "../utils";
import PersonPicker from "./PersonPicker.vue";

/**
 * 通用人员选择弹窗：与「承接人」弹窗保持同一形式。
 * 点字段上的 + 先打开本弹窗（已选标签 + 「+ 添加」+ 取消/确定），
 * 点「+ 添加」再打开钉钉通讯录 / 佩蒂智创组织树选人，点「确定」后回填。
 */
interface PersonItem {
  name?: string;
  userName?: string;
  emplId?: string;
  userId?: string;
  avatar?: string;
  hasDing?: boolean;
  dingId?: string;
  [key: string]: any;
}

const DINGTALK_CORP_ID = "dingfc722e531a4125b735c2f4657eb6378f";
const isDingTalk = navigator.userAgent.includes("DingTalk");

const props = withDefaults(
  defineProps<{
    /** 弹窗标题，如：需求发起人 / 负责人 */
    title: string;
    /** 已选人员 */
    selected?: PersonItem[];
    /** 是否多选（默认多选） */
    multiple?: boolean;
    /** 钉钉环境下「+ 添加」是否调起钉钉通讯录（承接人 / 需求发起人） */
    dingChoose?: boolean;
    /** 只允许选择已绑定钉钉的员工（个人事务负责人） */
    requireDing?: boolean;
    /** 组织树选择弹窗标题 */
    pickerTitle?: string;
  }>(),
  {
    selected: () => [],
    multiple: true,
    dingChoose: false,
    requireDing: false,
    pickerTitle: ""
  }
);

const emit = defineEmits<{
  (e: "confirm", list: PersonItem[]): void;
}>();

const visible = ref(false);
const pickerVisible = ref(false);
const list = ref<PersonItem[]>([]);

/** 统一成 { name, emplId, ... } 结构（兼容 name/userName、emplId/userId） */
const normalize = (items: PersonItem[]): PersonItem[] =>
  (items || [])
    .filter(it => it && (it.name || it.userName))
    .map(it => ({
      ...it,
      name: it.name || it.userName,
      emplId: it.emplId || it.userId
    }));

const pickerSelected = computed(() =>
  list.value.map(it => ({
    name: it.name,
    emplId: it.emplId,
    hasDing: it.hasDing,
    avatar: it.avatar
  }))
);

const removeAt = (index: number) => {
  list.value.splice(index, 1);
};

const openPicker = () => {
  // 钉钉环境 + 允许多选（需求发起人）：沿用钉钉通讯录
  if (props.dingChoose && isDingTalk) {
    try {
      dd.biz.contact.choose({
        multiple: props.multiple,
        users: extractEmplId(list.value),
        corpId: DINGTALK_CORP_ID,
        max: 10,
        onSuccess: (data: any[]) => {
          list.value = normalize(data || []).map(it => ({
            name: it.name,
            emplId: it.emplId,
            avatar: it.avatar || ""
          }));
        },
        onFail: () => {}
      });
    } catch (error) {
      message("打开钉钉通讯录失败", { type: "error" });
    }
    return;
  }
  // 非钉钉环境 / 负责人（单选，仅组织树）：佩蒂智创组织树
  pickerVisible.value = true;
};

const onPickerConfirm = (users: any[]) => {
  if (props.requireDing) {
    const bad = (users || []).find(u => !u?.hasDing);
    if (bad) {
      message(`该员工未绑定钉钉，不能作为${props.title}`, { type: "warning" });
      return;
    }
  }
  const picked = (users || []).map(u => ({
    name: u.name,
    emplId: u.emplId,
    avatar: u.avatar || "",
    ...(props.requireDing ? { dingId: u.emplId, hasDing: true } : {})
  }));
  list.value = props.multiple ? picked : picked.slice(0, 1);
};

const handleShow = () => {
  list.value = normalize(props.selected).map(it => ({ ...it }));
  visible.value = true;
};

const handleConfirm = () => {
  emit(
    "confirm",
    list.value.map(it => ({ ...it }))
  );
  visible.value = false;
};

defineExpose({ handleShow });
</script>

<template>
  <el-dialog
    v-model="visible"
    :title="title"
    width="500"
    :close-on-click-modal="false"
  >
    <div class="person-body">
      <el-divider content-position="left">{{ title }}</el-divider>
      <div class="person-tags">
        <el-tag
          v-for="(item, index) in list"
          :key="item.emplId || item.name"
          closable
          effect="light"
          @close="removeAt(index)"
        >
          {{ item.name }}
        </el-tag>
        <el-button class="person-tag-add" size="small" @click="openPicker()">
          + 添加
        </el-button>
      </div>
    </div>

    <template #footer>
      <div class="dialog-footer">
        <el-button @click="visible = false">取消</el-button>
        <el-button type="primary" @click="handleConfirm">确定</el-button>
      </div>
    </template>
  </el-dialog>
  <PersonPicker
    v-model="pickerVisible"
    :title="pickerTitle || `选择${title}`"
    :single="!multiple"
    :selected="pickerSelected"
    @confirm="onPickerConfirm"
  />
</template>

<style scoped>
.person-body {
  padding: 0 2px;
}

.person-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
  margin-bottom: 8px;
}

.person-tags .el-tag {
  color: #1f2329;
  background: var(--el-color-primary-light-9);
  border-color: var(--el-color-primary-light-7);
  border-radius: 999px;
}

.person-tag-add {
  color: var(--el-color-primary);
}

.dialog-footer {
  display: flex;
  gap: 12px;
  justify-content: flex-end;
}

.dialog-footer .el-button + .el-button {
  margin-left: 0;
}

:deep(.el-divider__text) {
  font-weight: 600;
  color: #1f2329;
}
</style>
