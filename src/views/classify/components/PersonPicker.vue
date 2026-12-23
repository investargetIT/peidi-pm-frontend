<script setup lang="ts">
import { ref, watch, computed, nextTick } from "vue";
import { getDeptTree } from "@/api/attendance";
import { getUserPage } from "@/api/ui";
import { message } from "@/utils/message";
import { Search } from "@element-plus/icons-vue";
import DefaultAvatar from "@/assets/user.jpg";

export interface PickerUser {
  name: string;
  /** 任务系统人员 id：有钉钉时为 dingId，未绑钉钉时为内部 id */
  emplId: string;
  /** 是否绑定了钉钉（个人事务负责人只允许选已绑定的） */
  hasDing?: boolean;
  avatar?: string;
}

const props = defineProps<{
  modelValue: boolean;
  title?: string;
  selected?: PickerUser[];
  /** 单选模式（个人事务负责人等） */
  single?: boolean;
}>();
const emit = defineEmits<{
  (e: "update:modelValue", v: boolean): void;
  (e: "confirm", users: PickerUser[]): void;
}>();

/** 只取佩蒂智创（杭州）基地 */
const SITE = "佩蒂智创（杭州）宠物科技有限公司";

const loading = ref(false);
const keyword = ref("");
const treeRef = ref<any>();
const treeData = ref<any[]>([]);

const visible = computed({
  get: () => props.modelValue,
  set: v => emit("update:modelValue", v)
});

const defaultChecked = computed(() =>
  (props.selected || [])
    .filter(u => u && u.emplId)
    .map(u => `emp_${u.emplId}`)
);

function empNode(r: any) {
  // 没绑钉钉的员工没有 dingId，用内部 userId 兜底，保证仍能被选择
  const id = r.dingId || r.userId;
  return {
    id: `emp_${id}`,
    label: r.fullName,
    emplId: id,
    hasDing: !!r.dingId,
    avatar: r.avatarUrl || "",
    isEmp: true
  };
}

function buildTree(depts: any[], emps: any[]) {
  const byDept = new Map<string, any[]>();
  emps.forEach(e => {
    const k = String(e.deptId ?? "");
    if (!byDept.has(k)) byDept.set(k, []);
    byDept.get(k)!.push(e);
  });
  const assigned = new Set<string>();
  const walk = (nodes: any[]): any[] => {
    const out: any[] = [];
    (nodes || []).forEach(n => {
      assigned.add(String(n.deptId));
      const children = walk(n.children || []);
      const here = (byDept.get(String(n.deptId)) || []).map(empNode);
      const all = [...children, ...here];
      if (all.length) {
        out.push({
          id: `dept_${n.deptId}`,
          label: n.deptName || String(n.deptId),
          children: all
        });
      }
    });
    return out;
  };
  const children = walk(depts);
  const unassigned = emps
    .filter(e => !assigned.has(String(e.deptId)))
    .map(empNode);
  if (unassigned.length) {
    children.push({
      id: "dept_unassigned",
      label: "未分配部门",
      children: unassigned
    });
  }
  return [{ id: "company", label: "佩蒂智创", children }];
}

async function loadData() {
  loading.value = true;
  try {
    const [deptRes, userRes]: any = await Promise.all([
      getDeptTree().catch(() => ({ data: [] })),
      getUserPage({ pageNo: 1, pageSize: 10000 })
    ]);
    const depts: any[] = Array.isArray(deptRes)
      ? deptRes
      : deptRes?.data || [];
    const records: any[] = userRes?.data?.records || [];
    const emps = records.filter(
      (r: any) => r.site === SITE && (r.dingId || r.userId)
    );
    treeData.value = buildTree(depts, emps);
    await nextTick();
    if (props.single) {
      // 单选模式：回显已选人员
      const cur = (props.selected || [])[0];
      singlePicked.value = null;
      treeRef.value?.setCurrentKey(
        cur?.emplId ? `emp_${cur.emplId}` : undefined
      );
    } else {
      treeRef.value?.setCheckedKeys(defaultChecked.value);
    }
  } catch (e) {
    console.error(e);
    message("加载员工列表失败，请稍后重试", { type: "error" });
  } finally {
    loading.value = false;
  }
}

/** 单选模式：点节点即选中（仅员工节点） */
const singlePicked = ref<any>(null);
function onNodeClick(data: any) {
  if (!props.single) return;
  if (!data?.isEmp) return;
  singlePicked.value = data;
}

function filterNode(value: string, data: any) {
  if (!value) return true;
  return String(data?.label || "")
    .toLowerCase()
    .includes(value.toLowerCase());
}

watch(keyword, v => treeRef.value?.filter(v));
watch(
  () => props.modelValue,
  v => {
    if (v) {
      keyword.value = "";
      loadData();
    }
  }
);

function confirm() {
  if (props.single) {
    const n = singlePicked.value;
    const users: PickerUser[] = n?.isEmp
      ? [
          {
            name: n.label,
            emplId: n.emplId,
            hasDing: !!n.hasDing,
            avatar: n.avatar
          }
        ]
      : [];
    emit("confirm", users);
    visible.value = false;
    return;
  }
  const nodes = treeRef.value?.getCheckedNodes?.() || [];
  const users: PickerUser[] = nodes
    .filter((n: any) => n.isEmp)
    .map((n: any) => ({
      name: n.label,
      emplId: n.emplId,
      hasDing: !!n.hasDing,
      avatar: n.avatar
    }));
  emit("confirm", users);
  visible.value = false;
}
</script>

<template>
  <el-dialog
    v-model="visible"
    :title="title || '选择人员'"
    width="520px"
    append-to-body
    class="person-picker-dialog"
  >
    <el-input
      v-model="keyword"
      placeholder="搜索姓名"
      clearable
      class="picker-search"
    >
      <template #prefix>
        <el-icon><Search /></el-icon>
      </template>
    </el-input>
    <div v-loading="loading" class="picker-tree">
      <el-tree
        ref="treeRef"
        :data="treeData"
        :show-checkbox="!single"
        :highlight-current="single"
        node-key="id"
        default-expand-all
        :filter-node-method="filterNode"
        :props="{ label: 'label', children: 'children' }"
        empty-text="暂无人员"
        @node-click="onNodeClick"
      >
        <template #default="{ data }">
          <span class="picker-node">
            <img
              v-if="data.isEmp"
              :src="data.avatar || DefaultAvatar"
              class="picker-avatar"
            />
            <span :class="{ 'picker-emp': data.isEmp }">{{ data.label }}</span>
          </span>
        </template>
      </el-tree>
    </div>
    <template #footer>
      <el-button @click="visible = false">取消</el-button>
      <el-button type="primary" @click="confirm">确定</el-button>
    </template>
  </el-dialog>
</template>

<style scoped lang="scss">
.picker-search {
  margin-bottom: 10px;
}
.picker-tree {
  height: 420px;
  overflow: auto;
  padding: 4px;
  border: 1px solid var(--pure-border-color);
  border-radius: 8px;
}
.picker-node {
  display: flex;
  align-items: center;
  gap: 6px;
}
.picker-avatar {
  width: 18px;
  height: 18px;
  border-radius: 50%;
}
.picker-emp {
  font-size: 13px;
}
</style>
