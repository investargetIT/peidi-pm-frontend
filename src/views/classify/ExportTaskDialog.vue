<script setup lang="ts">
import { ref } from "vue";
import { getTaskPage, getOneTask } from "../../api/pmApi";
import { message, closeAllMessage } from "@/utils/message";
import { extractInfo, extractEmplId } from "./utils";
import WorkerDetailModal from "./workerDetailModal.vue";
import { Plus } from "@element-plus/icons-vue";
import FileExcel from "@iconify-icons/ri/file-excel-2-line";

// 读取当前钉钉登录用户
let ddUserInfo: any = localStorage.getItem("ddUserInfo");
if (ddUserInfo) {
  ddUserInfo = JSON.parse(ddUserInfo);
}

const emit = defineEmits(["close"]);

const dialogVisible = ref(true);
const exporting = ref(false);
// 交付时间（期望完成时间）范围
const dateRange = ref<[string, string] | null>(null);

// 当前登录用户，作为承接人默认值
const currentUser = ref({
  name: ddUserInfo?.name || "",
  userId: ddUserInfo?.userid || ""
});

// 多选承接人仅对以下用户开放
const MULTI_WORKER_EXPORT_USER_IDS = [
  "1926449443739600965", // 沈皓钰
  "1874713377599172609" // 熊玉葵
];
const getCurrentUserIds = () => {
  let checkInfo: any = {};
  try {
    checkInfo = JSON.parse(localStorage.getItem("user-check-info") || "{}");
  } catch {
    checkInfo = {};
  }
  return [
    ddUserInfo?.userid,
    ddUserInfo?.userId,
    ddUserInfo?.id,
    checkInfo?.userid,
    checkInfo?.userId,
    checkInfo?.id
  ]
    .filter(Boolean)
    .map(id => String(id).trim());
};
const canMultiSelect = getCurrentUserIds().some(id =>
  MULTI_WORKER_EXPORT_USER_IDS.includes(id)
);

// 已选承接人，默认本人
const selectedWorkers = ref<any[]>([
  {
    userId: currentUser.value.userId,
    userName: currentUser.value.name,
    name: currentUser.value.name,
    identify: "worker",
    emplId: currentUser.value.userId
  }
]);

const workerModalRef = ref();
const handleRemoveWorker = (index: number) => {
  selectedWorkers.value.splice(index, 1);
};
const handleWorkerRefresh = (data: any[]) => {
  selectedWorkers.value = data || [];
};

/** 组合人名字符串 */
const joinNames = (list: any[]) => {
  if (!list || !list.length) return "";
  return list
    .map((item: any) => item?.name || item?.userName || item?.userId || "")
    .filter(Boolean)
    .join("、");
};

/** 拼接任务描述里的工作记录 */
const formatWorkRecords = (records: any[]) => {
  if (!records || !records.length) return "";
  return records
    .map((r: any) => {
      const timeRange = r?.timeRange
        ? r.timeRange
        : r?.startTime
          ? `${r.startTime}至${r.endTime}`
          : "";
      return `${r?.workerName || ""} ${timeRange} ${r?.content || ""}`.trim();
    })
    .filter(Boolean)
    .join("；");
};

/** 拼接附件名 */
const formatAttachments = (attachments: any[]) => {
  if (!attachments || !attachments.length) return "";
  return attachments
    .map((a: any) => {
      const name = a?.name || a?.realFileName || a?.raw?.name || "";
      if (typeof name === "string") return name;
      return JSON.stringify(name);
    })
    .filter(Boolean)
    .join("、");
};

/** 导出列配置 */
const exportColumns = [
  { prop: "id", label: "任务ID", width: 16 },
  { prop: "title", label: "任务主题", width: 30 },
  { prop: "workContent", label: "工作内容", width: 30 },
  {
    prop: "taskTypeName",
    label: "任务类型",
    width: 15,
    format: (v: any) => (v ? String(v).split("&")[0] : "")
  },
  {
    prop: "workTypeName",
    label: "工作类型",
    width: 15,
    format: (v: any) => (v ? extractInfo(v).name : "")
  },
  { prop: "difficulty", label: "任务等级", width: 12 },
  { prop: "priorityName", label: "优先级", width: 12 },
  {
    prop: "contacters",
    label: "对接人（原需求发起人）",
    width: 20,
    format: (v: any) => joinNames(v)
  },
  {
    prop: "creator",
    label: "创建人",
    width: 14,
    format: (v: any) => v?.userName || v?.name || ""
  },
  {
    prop: "workers",
    label: "承接人",
    width: 20,
    format: (v: any) => joinNames(v)
  },
  { prop: "predictDuration", label: "预计工时", width: 12 },
  { prop: "expectEndDate", label: "交付时间", width: 18 },
  { prop: "statusName", label: "任务状态", width: 15 },
  { prop: "description", label: "任务描述", width: 40 },
  { prop: "createdAt", label: "创建时间", width: 18 },
  { prop: "updateAt", label: "更新时间", width: 18 },
  { prop: "closeDescriptionExt", label: "关闭原因", width: 25 },
  {
    prop: "workRecords",
    label: "工作记录",
    width: 60,
    format: (v: any) => formatWorkRecords(v)
  },
  {
    prop: "attachments",
    label: "文件附件",
    width: 40,
    format: (v: any) => formatAttachments(v)
  },
  {
    prop: "links",
    label: "关联链接",
    width: 30,
    format: (v: any) => (v && v.length ? v.join("、") : "")
  }
];

/** 导出核心逻辑 */
const handleExport = async () => {
  if (!dateRange.value || !dateRange.value.length) {
    message("请选择交付时间范围", { type: "warning" });
    return;
  }

  // 未开放多选的用户固定导出本人
  const workerIds = canMultiSelect
    ? extractEmplId(selectedWorkers.value).filter(Boolean)
    : [currentUser.value.userId].filter(Boolean);
  if (!workerIds.length) {
    message("请至少选择一位承接人", { type: "warning" });
    return;
  }

  const [startDate, endDate] = dateRange.value;

  exporting.value = true;

  // 查询条件：交付时间范围 + 承接人（多选用 &#& 拼接，与任务列表筛选一致）
  // 日期范围查询类型约定为 betweenStr，searchValue 传 "开始日期,结束日期"（逗号分隔字符串）
  const searchArr: any[] = [
    {
      searchName: "expectEndDate",
      searchType: "betweenStr",
      searchValue: `${startDate},${endDate}`
    },
    {
      searchName: "worker",
      searchType: "like",
      searchValue: workerIds.join("&#&")
    }
  ];

  message("正在查询并导出，请稍候...", {
    type: "info",
    duration: 0,
    showClose: true
  });

  try {
    // 1. 不分页拉取全部任务（循环翻页）
    let pageNo = 1;
    const pageSize = 100;
    let total = 0;
    let allRecords: any[] = [];

    do {
      const res: any = await getTaskPage({
        pageNo,
        pageSize,
        userId: currentUser.value.userId,
        searchStr: JSON.stringify(searchArr),
        sortStr: "[]"
      });
      if (res?.code !== 200) break;
      total = res?.data?.total || 0;
      const records = res?.data?.records || [];
      allRecords = allRecords.concat(records);
      pageNo++;
    } while (allRecords.length < total);

    if (!allRecords.length) {
      message("当前条件下没有任务数据", { type: "warning" });
      return;
    }

    // 2. 拉取每条任务的全量详情（含工作记录、附件、链接等）
    const detailList = await Promise.all(
      allRecords.map((task: any) =>
        getOneTask({ id: task.id })
          .then((res: any) => (res?.code === 200 ? res?.data : task))
          .catch(() => task)
      )
    );

    // 3. 动态引入导出工具，生成 Excel
    const { exportToExcel } = await import(
      "../examination/utils/export"
    );
    await exportToExcel(
      detailList,
      exportColumns,
      `任务导出_${currentUser.value.name}`,
      "任务列表"
    );

    closeAllMessage();
    message("任务导出成功", { type: "success" });
    emit("close");
  } catch (error) {
    console.error("导出失败:", error);
    closeAllMessage();
    message("导出失败，请重试", { type: "error" });
  } finally {
    exporting.value = false;
  }
};

const handleCancel = () => {
  emit("close");
};
</script>

<template>
  <el-dialog v-model="dialogVisible" width="520" :close-on-click-modal="false" @close="handleCancel" class="export-dialog">
    <template #header>
      <div class="export-header">
        <span class="export-header-icon"><IconifyIconOffline :icon="FileExcel" /></span>
        <span>导出任务</span>
      </div>
    </template>
    <el-form label-width="90px" class="export-form">
      <el-form-item label="交付时间">
        <el-date-picker
          v-model="dateRange"
          type="daterange"
          range-separator="至"
          start-placeholder="开始日期"
          end-placeholder="结束日期"
          value-format="YYYY-MM-DD"
          format="YYYY/MM/DD"
          style="width: 100%"
        />
      </el-form-item>
      <el-form-item label="承接人">
        <div class="worker-select">
          <el-tag
            v-for="(item, index) in selectedWorkers"
            :key="item.userId || item.emplId || index"
            :closable="canMultiSelect"
            :disable-transitions="false"
            type="info"
            @close="handleRemoveWorker(index)"
          >
            {{ item.userName || item.name }}
          </el-tag>
          <el-button v-if="canMultiSelect" size="small" class="worker-add" @click="workerModalRef?.handleShow()">
            <el-icon><Plus /></el-icon>
            <span>选择承接人</span>
          </el-button>
        </div>
        <span class="tip-text">
          {{
            canMultiSelect
              ? "默认导出本人，可添加其他承接人一起导出"
              : "当前账号仅可导出本人任务（多人导出需权限）"
          }}
        </span>
      </el-form-item>
    </el-form>
    <template #footer>
      <div class="export-footer">
        <el-button @click="handleCancel">取消</el-button>
        <el-button type="primary" :loading="exporting" @click="handleExport">
          <span v-if="!exporting" class="export-btn-icon"><IconifyIconOffline :icon="FileExcel" /></span>
          <span>导出 Excel</span>
        </el-button>
      </div>
    </template>

    <WorkerDetailModal
      v-if="canMultiSelect"
      ref="workerModalRef"
      :workersData="selectedWorkers"
      @refresh="handleWorkerRefresh"
    />
  </el-dialog>
</template>

<style scoped>
.export-header {
  display: flex;
  gap: 8px;
  align-items: center;
  font-size: 16px;
  font-weight: 700;
  color: #1f2329;
}

.export-header-icon {
  display: inline-flex;
  align-items: center;
  color: var(--el-color-primary);

  svg {
    width: 18px;
    height: 18px;
  }
}

.export-btn-icon {
  display: inline-flex;
  margin-right: 6px;

  svg {
    width: 16px;
    height: 16px;
  }
}

.export-form :deep(.el-form-item__label) {
  font-weight: 600;
  color: #1f2329;
}

.worker-select {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
  width: 100%;
}

.worker-select .el-tag {
  color: #1f2329;
  background: var(--el-color-primary-light-9);
  border-color: var(--el-color-primary-light-7);
  border-radius: 999px;
}

.worker-add {
  color: var(--el-color-primary);
}

.tip-text {
  display: block;
  margin-top: 6px;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}

.export-footer {
  display: flex;
  gap: 12px;
  justify-content: flex-end;
}

.export-footer .el-button + .el-button {
  margin-left: 0;
}
</style>
