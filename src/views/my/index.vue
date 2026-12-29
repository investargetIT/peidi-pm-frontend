<script setup lang="ts">
import {
  getAllCate,
  addCate,
  updateCate,
  deleteCate,
  getPageCate,
  getJsApi
} from "@/api/user";
import { ddAuthFun } from "../../utils/ddApi";
import Cookies from "js-cookie";
import { ref, computed, watch } from "vue";
import * as dd from "dingtalk-jsapi";
import { initDingH5RemoteDebug } from "dingtalk-h5-remote-debug";
import TaskDetailModal from "../classify/TaskDetailModal.vue";
import { message } from "@/utils/message";
import {
  getTaskPage,
  getPriorty,
  getStatusEnum,
  getPriorityEnum,
  getWorkTypeEnum,
  getTaskTypeEnum,
  getTaskTypeApi,
  updateTask
} from "../../api/pmApi";
import axios from "axios";
import { extractInfo, extractEmplId, isExternalTask, sortTaskTypeOptions, sortWorkTypeOptions, workTypeDotColor, isPublicWorkType, isDesignWorkTypeItem, isPrimaryTaskType } from "../classify/utils";
import PersonPicker from "../classify/components/PersonPicker.vue";
import WorkerDetailModal from "../classify/workerDetailModal.vue";
import AddTask from "../classify/addTask.vue";
import {
  ElDialog,
  ElCard,
  ElRow,
  ElCol,
  ElFormItem,
  ElTable,
  ElTableColumn,
  ElButton,
  ElMessageBox,
  dayjs
} from "element-plus";
import { updateExpectData, canUpdateTaskStatus, canExamineTask, isSuperAdmin } from "../../utils/permission";
import Level from "../../components/Common/level.vue";
import TaskStatus from "../../components/Common/taskStatus.vue";
import { useRoute } from 'vue-router'
import SettingIcon from "@iconify-icons/ri/settings-3-line";
import CloseTask from "../classify/closeTask.vue";
const route = useRoute()

/** 预计工时展示：后端统一存小时（1 天 = 8 小时），可整除 8 时同时换算显示天数 */
const formatDuration = v => {
  const n = Number(v);
  if (!n || n <= 0) return "-";
  return n % 8 === 0 ? `${n} 小时（${n / 8} 天）` : `${n} 小时`;
};

ddAuthFun();

const DINGTALK_CORP_ID = "dingfc722e531a4125b735c2f4657eb6378f";
let ddUserInfo = localStorage.getItem("ddUserInfo");
if (ddUserInfo) {
  ddUserInfo = JSON.parse(ddUserInfo);
}
setTimeout(() => {
  initDingH5RemoteDebug();
}, 100);
const isSuperAdminUser = ref(false);
isSuperAdmin()
.then(res => {
  isSuperAdminUser.value = res;
})
const taskStatus = ref([]);
getStatusEnum().then(res => {
  taskStatus.value = res;
  console.log("taskStatus.value", taskStatus.value);
});

const priorityEnum = ref([]);
getPriorityEnum().then(res => {
  priorityEnum.value = res;
});

const workTypeEnum = ref([]);
getWorkTypeEnum().then(res => {
  workTypeEnum.value = res;
  workTypeEnum.value.map(item => {
    item.showValue = extractInfo(item.value).name;
    item.workerAds = extractInfo(item.value).workerMasterId;
    console.log("item.showValue", item.value, item.showValue, item.workerAds);
  });
  getCurrentPage();
});

const taskTypeEnum = ref([]);
getTaskTypeEnum().then(res => {
  taskTypeEnum.value = sortTaskTypeOptions(res);
});
const nonceStr = "pmUsed";

// const tableData = ref([]);

const currentPage = ref([]);
const pageSizeArr = ref([5, 10, 15, 20]);
const MY_PAGE_SIZE_KEY = "peidi-my-pageSize";
const savedPageSize = Number(localStorage.getItem(MY_PAGE_SIZE_KEY));
const pageSize = ref(
  pageSizeArr.value.includes(savedPageSize)
    ? savedPageSize
    : pageSizeArr.value[1]
);

const handleSizeChange = (val: number) => {
  pageSize.value = val;
  localStorage.setItem(MY_PAGE_SIZE_KEY, String(val));
};
const MY_PAGE_NUM_KEY = "peidi-my-pageNum";
const savedPageNum = Number(localStorage.getItem(MY_PAGE_NUM_KEY));
const currentPageNum = ref(savedPageNum >= 1 ? savedPageNum : 1);
watch(currentPageNum, val => {
  if (val >= 1) localStorage.setItem(MY_PAGE_NUM_KEY, String(val));
});

const getAllCateFun = () => {
  getAllCate({}).then(res => {
    console.log("res", res);
    if (res?.code) {
      tableData.value = res?.data || [];
    }
  });
};

// 表格 loading：切换 tab / 搜索时给出明确反馈，避免以为没切成功
const tableLoading = ref(false);
let pageSeq = 0;

const getCurrentPage = () => {
  console.log("form.value", form.value);
  const seq = ++pageSeq;
  tableLoading.value = true;
  // 统一走 role 模式：creator / worker / myScope（我负责的 + 我下级发起/对接/承接的）
  // role 模式下不传 userId，后端从登录态识别当前人
  const roleParam = activeTab.value === "supervisor" ? "myScope" : activeTab.value;
  let searchArr: any = [];

  // 工作类型筛选（多选，按一级名称 like 拼接，与承接人/发起人一致）
  if (form.value.workType?.length) {
    searchArr.push({
      searchName: "workTypeName",
      searchType: "like",
      searchValue: form.value.workType.join("&#&")
    });
  }
  // 需求发起人筛选（多选，与任务列表一致）
  if (form.value.requester?.length) {
    searchArr.push({
      searchName: "contacter",
      searchType: "like",
      searchValue: extractEmplId(form.value.requester).join("&#&")
    });
  }
  // 承接人筛选（多选）
  if (form.value.assignee?.length) {
    searchArr.push({
      searchName: "worker",
      searchType: "like",
      searchValue: extractEmplId(form.value.assignee).join("&#&")
    });
  }
  // 任务类型筛选（多选）
  if (form.value.taskType?.length) {
    searchArr.push({
      searchName: "taskTypeId",
      searchType: "like",
      searchValue: form.value.taskType.join("&#&")
    });
  }
  // 任务优先级筛选（多选）
  if (form.value.priority?.length) {
    searchArr.push({
      searchName: "priorityId",
      searchType: "like",
      searchValue: form.value.priority.join("&#&")
    });
  }
  // 任务状态筛选（多选）
  if (form.value.status?.length) {
    searchArr.push({
      searchName: "statusId",
      searchType: "like",
      searchValue: form.value.status.join("&#&")
    });
  }
  // 添加任务主题筛选
  if (form.value.topic) {
    searchArr.push({
      searchName: "title",
      searchType: "like",
      searchValue: form.value.topic
    });
  }

  // 添加任务描述
  if (form.value.description) {
    searchArr.push({
      searchName: "description",
      searchType: "like",
      searchValue: form.value.description
    });
  }

  // [{ "searchName": "worker", "searchType": "equal", "searchValue": "userid" }]
  getTaskPage({
    pageNo: Number(currentPageNum.value),
    pageSize: Number(pageSize.value),
    role: roleParam,
    searchStr: JSON.stringify(searchArr),
    sortStr: JSON.stringify([{ "sortName": "expectEndDate", "sortType": "desc" }])
  })
    .then(res => {
      if (seq !== pageSeq) return;
      if (res?.code) {
        const total = res?.data?.total || 0;
        const pages = Math.max(1, Math.ceil(total / Number(pageSize.value)));
        // 页码越界兜底，和任务列表一致
        if (total > 0 && currentPageNum.value > pages) {
          currentPageNum.value = pages;
          return;
        }
        if (total === 0 && currentPageNum.value !== 1) {
          currentPageNum.value = 1;
          return;
        }
        currentPage.value = res?.data?.records || [];
        allLength.value = total;
      }
    })
    .catch(() => {})
    .finally(() => {
      if (seq === pageSeq) tableLoading.value = false;
    });
};

// getAllCateFun();

const dialogFormVisible = ref(false);
const formLabelWidth = "140px";
const newCateData = ref({
  name: "",
  code: "",
  date1: "",
  date2: "",
  delivery: false,
  type: [],
  resource: "",
  desc: ""
});

const activeCateData = ref({});
const dialogUpdateVisible = ref(false);
const dialogDeleteVisible = ref(false);

const changeCurrentPage = val => {
  console.log("val", val);
};

const formRef = ref(null);
const rules = ref({
  name: [{ required: true, message: "Please input name", trigger: "blur" }],
  code: [{ required: true, message: "Please input code", trigger: "blur" }]
});

// 定义数据
const MY_TAB_KEY = "peidi-my-activeTab";
const savedTab = localStorage.getItem(MY_TAB_KEY);
const activeTab = ref(
  savedTab === "worker" || savedTab === "creator" || savedTab === "supervisor" ? savedTab : "worker"
);
if (route.query.tabName == 'worker') {
  activeTab.value = 'worker'
}
if (route.query.tabName == 'supervisor') {
  activeTab.value = 'supervisor'
}
watch(activeTab, val => {
  if (val) localStorage.setItem(MY_TAB_KEY, String(val));
});
// 三个 tab 各自独立的搜索条件，互不影响
const makeForm = () => ({
  status: [] as any[],
  priority: [] as any[],
  workType: [] as any[],
  taskType: [] as any[],
  requester: [] as any[],
  assignee: [] as any[],
  range: "",
  topic: "",
  description: ""
});
// 三个 tab 的搜索条件分别持久化，刷新后保持
const FILTER_KEYS = {
  creator: "peidi-my-filter-creator",
  worker: "peidi-my-filter-worker",
  supervisor: "peidi-my-filter-supervisor"
};
const toArr = (v: any) =>
  Array.isArray(v) ? v : v === "" || v === null || v === undefined ? [] : [v];
const loadSavedForm = (tab: "creator" | "worker") => {
  try {
    const raw = localStorage.getItem(FILTER_KEYS[tab]);
    if (!raw) return makeForm();
    const saved = JSON.parse(raw) || {};
    // 兼容旧版本存的是单值（字符串）
    return {
      ...makeForm(),
      ...saved,
      status: toArr(saved.status),
      priority: toArr(saved.priority),
      workType: toArr(saved.workType),
      taskType: toArr(saved.taskType),
      requester: toArr(saved.requester),
      assignee: toArr(saved.assignee)
    };
  } catch {
    return makeForm();
  }
};
const creatorForm = ref(loadSavedForm("creator"));
const workerForm = ref(loadSavedForm("worker"));
const supervisorForm = ref(loadSavedForm("supervisor"));
watch(
  creatorForm,
  v => localStorage.setItem(FILTER_KEYS.creator, JSON.stringify(v)),
  { deep: true }
);
watch(
  workerForm,
  v => localStorage.setItem(FILTER_KEYS.worker, JSON.stringify(v)),
  { deep: true }
);
watch(
  supervisorForm,
  v => localStorage.setItem(FILTER_KEYS.supervisor, JSON.stringify(v)),
  { deep: true }
);
const form = computed(() => {
  if (activeTab.value === "worker") return workerForm.value;
  if (activeTab.value === "supervisor") return supervisorForm.value;
  return creatorForm.value;
});
// 切换 tab：各自独立的筛选保留，页码回到第 1 页（watch 会触发一次请求）
const switchTab = (tab: "creator" | "worker" | "supervisor") => {
  if (activeTab.value === tab) return;
  activeTab.value = tab;
  if (currentPageNum.value !== 1) currentPageNum.value = 1;
};

// 快捷操作列宽：按当前页最多可见按钮数动态计算
const countMyRowActions = row => {
  let n = 0;
  if (activeTab.value === "supervisor" && !row.workers?.length && row.statusName != '已完成' && row.statusName != '已关闭') n++; // 分配
  if (row.statusName != '已完成' && row.statusName != '已关闭' && row.workers?.length) n++;
  if (row.statusName != '已关闭') n++;
  return n;
};
const myActionsColWidth = computed(() => {
  const maxN = currentPage.value.reduce((m, r) => Math.max(m, countMyRowActions(r)), 0);
  if (!maxN) return 80;
  return Math.min(210, 24 + maxN * 62 + (maxN - 1) * 8);
});

// #region 自定义列（每个 tab 独立配置，保存在 localStorage）
const DEFAULT_MY_COLUMNS = tab => [
  { key: "workType", label: "工作类型", show: true, fixed: "" },
  { key: "workContent", label: "工作内容", show: true, fixed: "" },
  { key: "priority", label: "优先级", show: true, fixed: "" },
  { key: "title", label: "任务主题", show: true, fixed: "" },
  { key: "creator", label: "创建人", show: true, fixed: "" },
  { key: "description", label: "任务描述", show: true, fixed: "" },
  { key: "contacters", label: "对接人（原需求发起人）", show: true, fixed: "" },
  { key: "workers", label: "承接人", show: true, fixed: "" },
  { key: "predictDuration", label: "预计工时（小时）", show: true, fixed: "" },
  { key: "expectEndDate", label: "期望完成时间", show: true, fixed: "" },
  { key: "endTime", label: "交付时间", show: true, fixed: "" },
  { key: "status", label: "任务状态", show: true, fixed: "" },
  { key: "closeReason", label: "关闭原因", show: true, fixed: "" },
  // 快捷操作统一固定右侧
  { key: "actions", label: "快捷操作", show: true, fixed: "right" }
];
const myColumnsKey = tab => `peidi-my-columns-${tab}`;
const loadMyColumns = tab => {
  const defaults = DEFAULT_MY_COLUMNS(tab);
  try {
    const raw = localStorage.getItem(myColumnsKey(tab));
    const saved = raw ? JSON.parse(raw) : null;
    const savedArr = Array.isArray(saved) ? saved : [];
    const defMap = new Map(defaults.map(c => [c.key, c]));
    const out = [];
    const used = new Set();
    savedArr.forEach(item => {
      const def = defMap.get(item && item.key);
      if (!def || used.has(item.key)) return;
      used.add(item.key);
      const fixed = item && ["left", "right"].includes(item.fixed) ? item.fixed : "";
      out.push({
        key: def.key,
        label: def.label,
        show: item.show !== false,
        // 我负责/主管：快捷操作固定右侧（忽略本地旧配置）
        fixed: def.key === "actions" && tab === "supervisor" ? "right" : fixed
      });
    });
    defaults.forEach(def => {
      if (!used.has(def.key)) out.push({ ...def });
    });
    return out;
  } catch (e) {
    return defaults.map(c => ({ ...c }));
  }
};
const myColumns = ref<any[]>(loadMyColumns(activeTab.value));
// 切换 tab 时载入该 tab 自己的列配置
watch(activeTab, val => {
  myColumns.value = loadMyColumns(val);
});
const myDialogColumns = ref<any[]>([]);
const myColumnDialogVisible = ref(false);
const saveMyColumns = () => {
  const data = myColumns.value.map(c => ({
    key: c.key,
    show: c.show !== false,
    fixed: c.fixed || ""
  }));
  localStorage.setItem(myColumnsKey(activeTab.value), JSON.stringify(data));
};
const openMyColumnDialog = () => {
  myDialogColumns.value = myColumns.value.map(c => ({ ...c }));
  myColumnDialogVisible.value = true;
};
const saveMyColumnConfig = () => {
  const cols = myDialogColumns.value.map(c => ({ ...c }));
  if (activeTab.value === "supervisor") {
    const actionCol = cols.find(c => c.key === "actions");
    if (actionCol) actionCol.fixed = "right";
  }
  myColumns.value = cols;
  saveMyColumns();
  myColumnDialogVisible.value = false;
};
const cancelMyColumnConfig = () => {
  myColumnDialogVisible.value = false;
};
const myDragIdx = ref(-1);
const myDragStart = idx => {
  myDragIdx.value = idx;
};
const myDragOver = idx => {
  if (myDragIdx.value === -1 || myDragIdx.value === idx) return;
  const arr = [...myDialogColumns.value];
  const item = arr.splice(myDragIdx.value, 1)[0];
  arr.splice(idx, 0, item);
  myDialogColumns.value = arr;
  myDragIdx.value = idx;
};
const myDragEnd = () => {
  myDragIdx.value = -1;
};
const resetMyColumns = () => {
  myDialogColumns.value = DEFAULT_MY_COLUMNS(activeTab.value).map(c => ({ ...c }));
};
const visibleMyColumns = computed(() => {
  const shown = myColumns.value.filter(c => c.show !== false);
  const left = shown.filter(c => c.fixed === "left");
  const normal = shown.filter(c => !c.fixed);
  const right = shown.filter(c => c.fixed === "right");
  return [...left, ...normal, ...right];
});
// #endregion

// 工作类型（一级）选项：用于列表筛选，公共类型置顶
const workTypeOptions = ref<any[]>([]);
getTaskTypeApi({}).then((res: any) => {
  const list = (res?.data || [])
    .filter((i: any) => i.level == 1)
    .map((i: any) => ({ ...i, level1: i.level1 || "" }));
  workTypeOptions.value = sortWorkTypeOptions(list);
});
// 工作类型分组：与新建任务下拉一致（公共类型 / 设计部 / 其他部门类型）
const workTypeGroups = computed(() => {
  const pub: any[] = [];
  const design: any[] = [];
  const others: any[] = [];
  workTypeOptions.value.forEach(item => {
    if (isPublicWorkType(item)) pub.push(item);
    else if (isDesignWorkTypeItem(item)) design.push(item);
    else others.push(item);
  });
  return [
    { label: "公共类型", options: pub },
    { label: "设计部", options: design },
    { label: "其他部门类型", options: others }
  ].filter(g => g.options.length);
});
// 任务类型分组：常用 / 其他（与任务列表、新建任务一致）
const taskTypeGroups = computed(() => {
  const primary: any[] = [];
  const others: any[] = [];
  taskTypeEnum.value.forEach((item: any) => {
    const name = String(item?.value || "").split("&")[0];
    (isPrimaryTaskType(name) ? primary : others).push(item);
  });
  return [
    { label: "常用任务类型", options: primary },
    { label: "其他任务类型", options: others }
  ].filter(g => g.options.length);
});
// 需求发起人 / 承接人选择（与任务列表一致：组织树选人、承接人弹窗）
const requesterPickerVisible = ref(false);
const requesterPickerSelected = computed(() =>
  (form.value.requester || []).map((it: any) => ({
    name: it.name || it.userName,
    emplId: it.emplId || it.userId
  }))
);
const onRequesterConfirm = (users: any[]) => {
  form.value.requester = users.map(u => ({
    name: u.name,
    emplId: u.emplId,
    avatar: u.avatar || ""
  }));
};
const workerDetailModalRef = ref(null);
const workerDetailModalRefresh = (data: any[]) => {
  form.value.assignee = data || [];
};
/** 取工作类型一级名称（workTypeName 形如 "信息部需求/xxx#file"） */
const workTypeLevel1 = (name: any) =>
  String(name || "").split("/")[0].split("#")[0];

// 当前登录人可能的 id：钉钉 id + 内部 id 都比（后端数组里两种都可能出现）
const currentUserIds = () => {
  let dd: any = {};
  let check: any = {};
  try {
    dd = JSON.parse(localStorage.getItem("ddUserInfo") || "{}") || {};
  } catch {
    dd = {};
  }
  try {
    check = JSON.parse(localStorage.getItem("user-check-info") || "{}") || {};
  } catch {
    check = {};
  }
  return [dd?.userid, check?.dingId, check?.id].filter(Boolean).map(String);
};
/** 「我主管的」行内标记：我在创建人主管 / 承接人主管里 */
const supervisorTags = (row: any) => {
  const ids = currentUserIds();
  const has = (arr: any[]) =>
    (arr || []).some(a => ids.includes(String(a?.userId)));
  const tags: string[] = [];
  // 负责人（task_manage_user）
  if (row?.taskManageUser && ids.includes(String(row.taskManageUser))) {
    tags.push("负责人");
  }
  if (has(row?.creatorAds)) tags.push("创建人主管");
  if (has(row?.contacterAds)) tags.push("对接人主管");
  if (has(row?.workerAds)) tags.push("承接人主管");
  return tags;
};

// 仅分页/每页条数/切换变化自动请求；搜索条件变化需点击「搜索」
watch([currentPageNum, pageSize, activeTab], () => {
  getCurrentPage();
});
const tableData = ref([
  {
    id: "T1485",
    type: "需求",
    topic: "某科技公司任务",
    requester: "冶东",
    assignee: "欧阳产",
    workType: "需求调研",
    estimateTime: "10",
    endDate: "2024-12-10",
    status: "低",
    priority: "中",
    taskType: "普通任务( TASK )",
    actualTime: "4.5",
    workRecords: [
      {
        content: "qwe",
        timeRange: "2024-12-03 13:45至2024-12-03 18:15",
        worker: "欧阳产",
        recordTime: "2024-12-03 14:49"
      }
    ]
  }
]);

const handleTopicClick = row => {
  console.log("row", row);
  if (row.statusName == '已关闭') {
    message("该任务已关闭,无法查看详情", { type: "warning" });
    return
  }
  if (!row.workers?.length) {
    message("该任务暂无承接人,无法查看详情", { type: "warning" });
    return
  }
  taskDetailModal.value.taskDetail = row;
  taskDetailModal.value.isVisible = true;
};

const taskDetailModal = ref({
  isVisible: false,
  taskDetail: {}
});

// 定义方法
const handleTabClick = tab => {
  console.log("切换到", tab.name);
};
const search = () => {
  console.log("搜索", form.value);
};
const clear = () => {
  // 只清空当前 tab 的筛选条件
  Object.assign(form.value, makeForm());
  // 清空是显式操作，整理条件后重新查询
  getCurrentPage();
};


// 任务表单弹窗（AddTask）：my = 修改基本信息；edit + examine = 分配（与任务列表 /index 一致）
const dialogActionType = ref<"my" | "edit">("my");
const dialogExamine = ref(false);

const updateMyTask = val => {
  if (val.statusName == '已关闭') {
    message("该任务已关闭,无法修改", { type: "warning" });
    return
  }
  if (val.statusName == '待处理') {
    message(
      val.workers?.length
        ? "该任务待处理,暂不能修改"
        : "该任务待处理,暂无承接人,无法修改",
      { type: "warning" }
    );
    return
  }
  dialogActionType.value = "my";
  dialogExamine.value = false;
  taskData.value = val;
  dialogFormVisible.value = true;
};

// 分配任务：与任务列表 classify/index.vue 的 updateTaskFun 一致（edit 模式 + isExamine=true）
const updateTaskFun = data => {
  const row = JSON.parse(JSON.stringify(data));
  const newArr: any[] = [];
  if (row.attachments) {
    row.attachments.map(item => {
      if (!item) return;
      if (!item.response) {
        newArr.push({
          raw: { name: item },
          response: { success: true },
          name: item,
          status: "success",
          uid: Date.now()
        });
      } else {
        newArr.push({ ...item });
      }
    });
  }
  row.attachments = JSON.parse(JSON.stringify(newArr));
  dialogActionType.value = "edit";
  dialogExamine.value = true;
  taskData.value = row;
  dialogFormVisible.value = true;
};

const taskData = ref(null);

const getAllName = list => {
  let name = "";
  list.map(item => {
    name += item.userName + ",";
  });
  name = name.slice(0, -1);
  return name;
};

const updateDialogStatus = ref(false);
const updateCommunicateData = ref({});
let beforeexpectEndDate = "";
const doCommunicate = val => {
  if (!updateExpectData(val)) {
    message("当前角色没有权限更改", { type: "error" });

    return;
  }
  if (val.statusName != "待沟通") {
    return;
  }
  updateDialogStatus.value = true;
  beforeexpectEndDate = val.expectEndDate;
  updateCommunicateData.value = JSON.parse(JSON.stringify(val));
};

const updateCommunicate = () => {
  function compareDates() {
    const endTimeDate = new Date(updateCommunicateData.value.endTime);
    const expectEndDateDate = new Date(
      updateCommunicateData.value.expectEndDate
    );
    return expectEndDateDate >= endTimeDate;
  }

  let updateContent = `${dayjs(Date.now()).format("YYYY/MM/DD")}:从${beforeexpectEndDate}改为${dayjs(updateCommunicateData.value.expectEndDate).format("YYYY/MM/DD")}(by${ddUserInfo.name})`;
  // 如果当前期望时间 大=于 endTime 就可以变成待处理了
  // 接口按 workerIds 重建承接人：必须回传，否则承接人被清空、任务从「我的」消失；
  // 本页 workerAds 是前端派生的，真实行必带 identify，过滤掉派生行
  const workerIds = (updateCommunicateData.value.workers || []).map(item => ({
    ...item,
    userName: item.userName || item.name,
    userId: item.emplId || item.userId,
    identify: isExternalTask(item.userId) ? "worker_ex" : "worker"
  }));
  const realWorkerAds = (updateCommunicateData.value.workerAds || []).filter(
    w => w && w.userId && w.identify
  );

  updateTask({
    ...updateCommunicateData.value,
    workerIds,
    workerAds: realWorkerAds.length ? realWorkerAds : undefined,
    updateContent,
    expectEndDate: dayjs(updateCommunicateData.value.expectEndDate).format(
      "YYYY-MM-DD"
    ),
    updateUser: { userName: ddUserInfo.name, userId: ddUserInfo.userid },
    statusId: compareDates()
      ? taskStatus.value.find(item => item.value == "待处理").id
      : updateCommunicateData.value.statusId,
    statusName: compareDates()
      ? taskStatus.value.find(item => item.value == "待处理").value
      : updateCommunicateData.value.statusName
  }).then(res => {
    const { code } = res;
    if (code == 200) {
      message("更新成功", { type: "success" });
      updateDialogStatus.value = false;
      getCurrentPage();
    }
  });
};

const tableRowClassName = ({ row, rowIndex }) => {
  if (row.statusName === "待沟通") {
    return "warning-row";
  }
  return "";
};
const closeData = ref({});
const closeModalShow = ref(false);

const closeTask = (val) => {
  closeModalShow.value = true;
  closeData.value = JSON.parse(JSON.stringify(val));
}

// 一键完成：把任务状态置为已完成（statusId=22），带二次确认
const completeTask = val => {
  ElMessageBox.confirm(
    `确定将任务「${val.title}」标记为已完成吗？`,
    "完成确认",
    { type: "warning", confirmButtonText: "标记完成", cancelButtonText: "取消" }
  )
    .then(() => {
      // 注意：不能直接 {...val} 回传。
      // 本页的 workerAds 是前端根据工作类型派生覆盖的，回传会把真实负责人覆盖成 null；
      // 且接口按 workerIds 重建承接人，不带 workerIds 会清空承接人，导致员工"我的"里再也查不到该任务。
      const payload: any = JSON.parse(JSON.stringify(val));
      delete payload.workerAds;
      payload.statusId = 22;
      payload.workers = (payload.workers || []).map(item => ({
        ...item,
        userName: item.userName || item.name,
        userId: item.emplId || item.userId,
        identify: isExternalTask(item.userId) ? "worker_ex" : "worker"
      }));
      payload.workerIds = payload.workers;
      payload.updateUser = { userName: ddUserInfo.name, userId: ddUserInfo.userid };
      updateTask(payload).then(res => {
        const { code, msg } = res;
        if (code == 200) {
          message("任务已完成", { type: "success" });
          getCurrentPage();
        } else {
          message("操作失败" + (msg ? `：${msg}` : ""), { type: "error" });
        }
      });
    })
    .catch(() => {});
};

const allLength = ref(0);
</script>

<template>
  <div class="container">
    <el-card style="width: 100%" class="box-card">
      <!-- <el-tabs v-model="activeTab" @tab-click="handleTabClick">
        <el-tab-pane v-for="item in workTypeEnum" :label="item.showValue" :name="item.id"></el-tab-pane>
      </el-tabs> -->
      <div class="seg-tabs">
        <button type="button" class="seg-tab" :class="{ active: activeTab == 'worker' }"
          @click="switchTab('worker')">我承接</button>
        <button type="button" class="seg-tab" :class="{ active: activeTab == 'creator' }"
          @click="switchTab('creator')">我发起</button>
        <button type="button" class="seg-tab" :class="{ active: activeTab == 'supervisor' }"
          @click="switchTab('supervisor')">我负责/主管</button>
      </div>
      <div v-if="activeTab == 'supervisor'" class="tab-note">
        这里展示我负责的任务，以及我下级创建、或作为对接人 / 承接人的任务。任务主题前的标记表示我在该任务中的身份。
      </div>
      <div class="filter-card">
      <el-form :model="form" label-position="top" class="filter-form">
        <el-row :gutter="16">
          <el-col :xs="12" :sm="8" :md="6">
            <el-form-item label="工作类型">
              <el-select v-model="form.workType" placeholder="工作类型" multiple collapse-tags collapse-tags-tooltip clearable filterable>
                <el-option-group v-for="group in workTypeGroups" :key="group.label" :label="group.label">
                  <el-option v-for="item in group.options" :key="item.id" :label="item.level1" :value="item.level1">
                    <span class="tt-option">
                      <span class="tt-dot" :style="{ background: workTypeDotColor(item) }" />
                      <span>{{ item.level1 }}</span>
                    </span>
                  </el-option>
                </el-option-group>
              </el-select>
            </el-form-item>
          </el-col>
          <el-col :xs="12" :sm="8" :md="6">
            <el-form-item label="任务主题">
              <el-input v-model="form.topic" placeholder="任务主题"></el-input>
            </el-form-item>
          </el-col>
          <el-col :xs="12" :sm="8" :md="6">
            <el-form-item label="任务类型">
              <el-select v-model="form.taskType" placeholder="任务类型" multiple collapse-tags collapse-tags-tooltip
                clearable filterable>
                <el-option-group v-for="group in taskTypeGroups" :key="group.label" :label="group.label">
                  <el-option v-for="item in group.options" :key="item.id" :label="item.value?.split('&')[0]"
                    :value="item.id">
                    <span class="tt-option">
                      <span class="tt-dot" :style="{ background: 'var(--el-color-primary)' }" />
                      <span>{{ item.value?.split('&')[0] }}</span>
                    </span>
                  </el-option>
                </el-option-group>
              </el-select>
            </el-form-item>
          </el-col>
          <el-col :xs="12" :sm="8" :md="6">
            <el-form-item label="优先级">
              <el-select v-model="form.priority" placeholder="优先级" multiple collapse-tags collapse-tags-tooltip clearable>
                <el-option v-for="item in priorityEnum" :label="item.value" :value="item.id"></el-option>
              </el-select>
            </el-form-item>
          </el-col>
          <el-col :xs="12" :sm="8" :md="6">
            <el-form-item label="任务状态">
              <el-select v-model="form.status" placeholder="任务状态" multiple collapse-tags collapse-tags-tooltip clearable>
                <el-option v-for="item in taskStatus" :label="item.value" :value="item.id"></el-option>
              </el-select>
            </el-form-item>
          </el-col>
          <el-col :xs="12" :sm="8" :md="6">
            <el-form-item label="对接人（原需求发起人）">
              <div class="filter-person">
                <el-tag v-for="tag in form.requester" :key="tag.emplId || tag.name || tag.userId" :disable-transitions="false">
                  {{ tag.name || tag.userName }}
                </el-tag>
                <el-button size="small" @click="requesterPickerVisible = true">+ 对接人</el-button>
              </div>
            </el-form-item>
          </el-col>
          <el-col :xs="12" :sm="8" :md="6">
            <el-form-item label="承接人">
              <div class="filter-person">
                <el-tag v-for="tag in form.assignee" :key="tag.emplId || tag.name || tag.userId" :disable-transitions="false">
                  {{ tag.name || tag.userName }}
                </el-tag>
                <el-button size="small" @click="workerDetailModalRef && workerDetailModalRef.handleShow()">+ 承接人</el-button>
              </div>
            </el-form-item>
          </el-col>
          <el-col :xs="12" :sm="8" :md="6">
            <el-form-item label="任务描述">
              <el-input v-model="form.description" placeholder="任务描述"></el-input>
            </el-form-item>
          </el-col>
        </el-row>
        <div class="filter-actions">
          <div class="filter-actions-right">
            <el-button type="primary" icon="search" @click="getCurrentPage">搜索</el-button>
            <el-button icon="refresh" @click="clear">清空</el-button>
            <el-button @click="openMyColumnDialog">
              <span class="col-cfg-btn-icon"><IconifyIconOffline :icon="SettingIcon" /></span>
              <span>自定义列</span>
            </el-button>
          </div>
        </div>
      </el-form>
      </div>
      <el-table v-loading="tableLoading" :row-class-name="tableRowClassName" :data="currentPage" :fit="true" style="
          width: 100%;
          color: #000;
          border: 1px solid #eee;
          border-radius: 8px;
        ">
        <template v-for="col in visibleMyColumns" :key="col.key">          <el-table-column v-if="col.key === 'workType'" :fixed="col.fixed || undefined" prop="workTypeName" label="工作类型" min-width="150">
            <template #default="scope">
              <span v-if="workTypeLevel1(scope.row.workTypeName)" class="work-type-cell">
                <span class="wt-dot"
                  :style="{ background: workTypeDotColor({ level1: workTypeLevel1(scope.row.workTypeName) }) }" />
                <span>{{ workTypeLevel1(scope.row.workTypeName) }}</span>
              </span>
              <span v-else>-</span>
            </template>
          </el-table-column>
          <el-table-column v-if="col.key === 'workContent'" :fixed="col.fixed || undefined" prop="workTypeName" label="工作内容" min-width="120">
            <template #default="scope">
              <span>{{ (scope.row.workContent) }}</span>
            </template>
          </el-table-column>
          <el-table-column v-if="col.key === 'priority'" :fixed="col.fixed || undefined" prop="priorityName" label="优先级" width="88" align="center">
            <template #default="scope">
              <Level :level="scope.row.priorityName" />
            </template>
          </el-table-column>
          <el-table-column v-if="col.key === 'title'" :fixed="col.fixed || undefined" prop="title" label="任务主题" min-width="180">
            <template #default="scope">
              <template v-if="activeTab == 'supervisor'">
                <el-tag v-for="tag in supervisorTags(scope.row)" :key="tag" size="small" effect="plain"
                  class="sup-tag">{{ tag }}</el-tag>
              </template>
              <span class="clickable-topic" @click="handleTopicClick(scope.row)">{{ scope.row.title }}</span>
            </template>
          </el-table-column>
          <el-table-column v-if="col.key === 'description'" :fixed="col.fixed || undefined" prop="description" label="任务描述" min-width="200">
            <template #default="scope">
              <el-tooltip v-if="scope.row.description" :content="scope.row.description" placement="top">
                <span class="desc-clamp">{{ scope.row.description }}</span>
              </el-tooltip>
              <span v-else>-</span>
            </template>
          </el-table-column>
          <el-table-column v-if="col.key === 'creator'" :fixed="col.fixed || undefined" prop="creator" label="创建人" min-width="110">
            <template #default="scope">
              <span>{{ scope.row.creator?.userName || "-" }}</span>
            </template>
          </el-table-column>
          <el-table-column v-if="col.key === 'contacters'" :fixed="col.fixed || undefined" prop="contacters" label="对接人（原需求发起人）" min-width="180">
            <template #default="scope">
              <el-tooltip v-if="scope.row.contacters?.length" :content="getAllName(scope.row.contacters)" placement="top">
                <span class="cell-ellipsis">{{ getAllName(scope.row.contacters) }}</span>
              </el-tooltip>
              <span v-else>-</span>
            </template>
          </el-table-column>
          <el-table-column v-if="col.key === 'workers'" :fixed="col.fixed || undefined" prop="workers" label="承接人" min-width="160">
            <template #default="scope">
              <div v-if="scope.row.workers?.length" class="worker-cell">
                <span v-for="(w, i) in scope.row.workers" :key="w.userId || w.userName || i" class="worker-chip">
                  {{ w.userName || w.name }}
                </span>
              </div>
              <span v-else>-</span>
            </template>
          </el-table-column>
          <el-table-column v-if="col.key === 'predictDuration'" :fixed="col.fixed || undefined" prop="predictDuration" label="预计工时（小时）" width="170" align="center">
            <template #default="scope">
              <span class="duration-cell">{{ formatDuration(scope.row.predictDuration) }}</span>
            </template>
          </el-table-column>
          <el-table-column v-if="col.key === 'expectEndDate'" :fixed="col.fixed || undefined" prop="expectEndDate" label="期望完成时间" min-width="150"></el-table-column>
          <el-table-column v-if="col.key === 'endTime'" :fixed="col.fixed || undefined" prop="endTime" label="交付时间" min-width="120">
            <template #default="scope">
              <span>{{ scope.row.endTime ? scope.row.endTime : "-" }}</span>
            </template>
          </el-table-column>
          <el-table-column v-if="col.key === 'status'" :fixed="col.fixed || undefined" prop="statusName" label="任务状态" min-width="100">
            <template #default="scope">
              <span
                v-if="scope.row.statusName == '待沟通'"
                class="status-clickable"
                @click="doCommunicate(scope.row)"
              >
                <TaskStatus :statusName="scope.row.statusName" />
              </span>
              <TaskStatus v-else :statusName="scope.row.statusName" />
            </template>
          </el-table-column>
          <el-table-column v-if="col.key === 'closeReason'" :fixed="col.fixed || undefined" prop="closeDescriptionExt" label="关闭原因" min-width="140">
            <template #default="scope">
              <el-tooltip class="item cursor-pointer" effect="dark" v-if="scope.row.closeDescriptionExt"
                :content="scope.row.closeDescriptionExt" placement="top">
                <span>{{
                  scope.row.closeDescriptionExt?.length > 20
                    ? scope.row.closeDescriptionExt.slice(0, 20) + '...'
                    : scope.row.closeDescriptionExt
                }}</span>
              </el-tooltip>
              <span v-else>-</span>
            </template>
          </el-table-column>
          <el-table-column v-if="col.key === 'actions'" :fixed="col.fixed || undefined" label="快捷操作" :width="myActionsColWidth">
            <template #default="scope">
              <div class="flex op-btns">
              <!-- 我负责/主管：分配按钮，显示/权限逻辑与任务列表 /index 一致 -->
              <el-button size="small" type="primary"
                v-if="activeTab == 'supervisor' && !scope.row.workers?.length && scope.row.statusName != '已完成' && scope.row.statusName != '已关闭'"
                :disabled="!isSuperAdminUser && (!canExamineTask(scope.row) || scope.row.statusName == '已关闭')"
                @click="updateTaskFun(scope.row)">
                分配
              </el-button>
              <el-button size="small" @click="completeTask(scope.row)"
                v-if="scope.row.statusName != '已完成' && scope.row.statusName != '已关闭' && scope.row.workers?.length"
                :disabled="!isSuperAdminUser && (!canUpdateTaskStatus(scope.row) || scope.row.statusName == '待审核')">
                完成
              </el-button>
              <el-button size="small" @click="closeTask(scope.row)"
              v-if="scope.row.statusName != '已关闭'"
                :disabled="!isSuperAdminUser && ((scope.row.statusName != '待处理' && scope.row.statusName != '退回修改') || (scope.row.workers?.length && scope.row.predictDuration))">
                关闭
              </el-button>
              </div>
            </template>
          </el-table-column>
        </template>
      </el-table>
    </el-card>
    <el-pagination class="pagination" v-model:current-page="currentPageNum" @current-change="changeCurrentPage"
      v-model:page-size="pageSize" :page-sizes="pageSizeArr" @size-change="handleSizeChange"
      layout="total, sizes, prev, pager, next, jumper" :total="allLength" />
    <el-dialog v-model="updateDialogStatus" width="500px" title="更新任务状态">
      <el-form :rules="{
          expectEndDate: [
            { required: true, message: '选择时间范围', trigger: 'blur' }
          ]
        }" ref="formRef" :model="updateCommunicateData" label-width="auto" style="max-width: 600px">
        <el-form-item label="新的期望完成时间" prop="expectEndDate">
          <div class="block">
            <el-date-picker v-model="updateCommunicateData.expectEndDate" type="date" placeholder="选择期望结束日期" />
          </div>
        </el-form-item>
        <el-form-item label="修改备注" prop="workText">
          <el-input v-model="updateCommunicateData.updateRemark" />
        </el-form-item>
        <el-button type="primary" @click="updateCommunicate" style="margin-left: 230px">
          确定更新
        </el-button>
      </el-form>
    </el-dialog>
    <TaskDetailModal @closeModal="taskDetailModal.isVisible = false" v-if="taskDetailModal.isVisible"
      :taskDetail="taskDetailModal.taskDetail" :taskStatus="taskStatus">
    </TaskDetailModal>
    <el-dialog v-model="dialogFormVisible" title="修改任务"
      :width="dialogActionType === 'edit' ? '1000px' : '800px'" top="4vh" :close-on-click-modal="false">
      <!-- <myTask v-if="dialogFormVisible" @finish="getCurrentPage" @close="dialogFormVisible = false" actionType="edit"
        :taskData="taskData" /> -->
      <AddTask v-if="dialogFormVisible" @finish="getCurrentPage" @close="dialogFormVisible = false"
        :actionType="dialogActionType" :taskData="taskData" :examine="dialogExamine" :show-title="false" />
    </el-dialog>
    <CloseTask v-if="closeModalShow" v-model:closeModalShow="closeModalShow" :closeData="closeData"
      @refresh="getCurrentPage" />
    <PersonPicker v-model="requesterPickerVisible" title="选择对接人" :selected="requesterPickerSelected"
      @confirm="onRequesterConfirm" />
    <el-dialog v-model="myColumnDialogVisible" title="自定义列" width="600px" :close-on-click-modal="false">
      <div class="col-cfg-tip">拖动手柄排序，可设置显示与固定；保存后生效，配置按 tab 分别保存在本机。</div>
      <div class="col-cfg-list">
        <div v-for="(col, idx) in myDialogColumns" :key="col.key" class="col-cfg-row"
          :class="{ dragging: myDragIdx === idx }" draggable="true"
          @dragstart="myDragStart(idx)" @dragover.prevent="myDragOver(idx)" @dragend="myDragEnd" @drop.prevent>
          <span class="col-cfg-handle" title="拖动调整顺序">⋮⋮</span>
          <div class="col-cfg-name">{{ col.label }}</div>
          <el-switch v-model="col.show" />
          <el-select v-model="col.fixed" class="col-cfg-fixed">
            <el-option label="不固定" value="" />
            <el-option label="固定在左" value="left" />
            <el-option label="固定在右" value="right" />
          </el-select>
        </div>
      </div>
      <template #footer>
        <el-button @click="resetMyColumns">恢复默认</el-button>
        <el-button @click="cancelMyColumnConfig">取消</el-button>
        <el-button type="primary" @click="saveMyColumnConfig">保存</el-button>
      </template>
    </el-dialog>
    <WorkerDetailModal :workersData="form.assignee" @refresh="workerDetailModalRefresh" ref="workerDetailModalRef" />
  </div>
</template>

<style scoped>
.helpers {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  padding-left: 4px;
  margin-top: 4px;
}

.help-item {
  display: flex;
  align-items: center;
  padding: 0 4px;
  cursor: pointer;
  border: 1px solid #aaa;
  border-radius: 8px;
}

.container {
  position: relative;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  align-items: center;
  width: 100%;
  /* 覆盖 Tailwind .container 在宽屏下的 max-width，避免右侧留白 */
  max-width: none;

  /* padding-top: 54px; */
  padding: 0 30px;
  /* margin: 0 !important; */
}

.addCate {
  position: absolute;
  top: 4px;
  right: 64px;
}

.pagination {
  display: flex;
  justify-content: center;
  padding-top: 18px;
  margin-top: 8px;

  :deep(.btn-prev),
  :deep(.btn-next),
  :deep(.el-pager li) {
    min-width: 32px;
    height: 32px;
    margin: 0 4px;
    line-height: 32px;
    background: #f7f9fc;
    border-radius: 8px;
  }

  :deep(.el-pager li) {
    font-weight: 600;
    color: #4b5563;
    transition:
      color 0.2s ease,
      background-color 0.2s ease;

    &:hover {
      color: var(--el-color-primary);
      background: var(--el-color-primary-light-9);
    }

    &.is-active {
      color: #fff;
      background: var(--el-color-primary);
      box-shadow: 0 2px 8px rgb(72 112 253 / 22%);
    }
  }

  :deep(.btn-prev),
  :deep(.btn-next) {
    transition:
      color 0.2s ease,
      background-color 0.2s ease;

    &:hover {
      color: var(--el-color-primary);
      background: var(--el-color-primary-light-9);
    }
  }

  :deep(.el-pagination__total),
  :deep(.el-pagination__jump) {
    color: #6b7280;
  }
}

.box-card {
  margin-bottom: 20px;
}

.clickable-topic {
  color: var(--el-color-primary);
  text-decoration: none;
  cursor: pointer;

  &:hover {
    text-decoration: underline;
  }
}

/* 快捷操作：和任务列表一致，按钮右对齐 */
.op-btns {  display: flex;
  gap: 8px;
  align-items: center;
  justify-content: flex-end;
  width: 100%;
}

.op-btns .el-button + .el-button {
  margin-left: 0;
}

/* 我主管的任务：行内身份标记 */
.sup-tag {
  margin-right: 6px;
  transform: scale(0.9);
  transform-origin: left center;
}

/* 需求发起人 / 承接人筛选：标签 + 添加按钮 */
.filter-person {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  align-items: center;
}

/* 任务描述：最多展示 3 行，超出省略（hover tooltip 看全文） */
.desc-clamp {
  display: -webkit-box;
  -webkit-line-clamp: 3;
  line-clamp: 3;
  -webkit-box-orient: vertical;
  overflow: hidden;
  white-space: normal;
  word-break: break-word;
  line-height: 1.5;
}

/* 表格单元格：单行省略（需求发起人等长文本列） */
.cell-ellipsis {
  display: inline-block;
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  vertical-align: middle;
}

/* 工作类型筛选下拉：选项前圆点 */
.tt-option {
  display: flex;
  align-items: center;
  gap: 8px;

  .tt-dot {
    flex: 0 0 auto;
    width: 6px;
    height: 6px;
    background: var(--el-color-primary);
    border-radius: 50%;
  }
}

/* 工作类型列：圆点 + 名称 */
.work-type-cell {
  display: inline-flex;
  align-items: center;
  gap: 6px;

  .wt-dot {
    flex: 0 0 auto;
    width: 6px;
    height: 6px;
    background: var(--el-color-primary);
    border-radius: 50%;
  }
}

.box-card {
  border: none;
  border-radius: 12px;
  box-shadow: 0 2px 12px rgb(0 21 41 / 5%);

  :deep(.el-card__body) {
    padding: 18px 22px 22px;
  }
}

.filter-card {
  padding: 16px 18px 12px;
  margin-bottom: 18px;
  background: #f7f9fc;
  border: 1px solid var(--pure-border-color);
  border-radius: 10px;
}

/* 顶部切换：与任务列表胶囊 Tab 一致 */
/* 自定义列 */
.col-cfg-btn-icon {
  display: inline-flex;
  align-items: center;
  margin-right: 5px;

  svg {
    width: 15px;
    height: 15px;
  }
}

.col-cfg-tip {
  margin-bottom: 12px;
  padding: 8px 12px;
  font-size: 13px;
  line-height: 1.6;
  color: var(--el-color-primary);
  background: var(--el-color-primary-light-9);
  border: 1px solid var(--el-color-primary-light-7);
  border-radius: 8px;
}

.col-cfg-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.col-cfg-row {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 6px 10px;
  background: #f7f9fc;
  border-radius: 8px;
}

.col-cfg-handle {
  flex: 0 0 auto;
  padding: 0 2px;
  font-size: 14px;
  line-height: 1;
  color: #909399;
  letter-spacing: -2px;
  cursor: grab;
  user-select: none;
}

.col-cfg-row.dragging {
  opacity: 0.55;
  outline: 1px dashed var(--el-color-primary);
  background: var(--el-color-primary-light-9);
}

.col-cfg-name {
  flex: 1 1 auto;
  min-width: 90px;
  font-weight: 600;
  color: #1f2329;
}

.col-cfg-fixed {
  width: 110px;
}

/* 下属任务说明条 */
.tab-note {
  margin-bottom: 12px;
  padding: 8px 12px;
  font-size: 13px;
  line-height: 1.6;
  color: var(--el-color-primary);
  background: var(--el-color-primary-light-9);
  border: 1px solid var(--el-color-primary-light-7);
  border-radius: 8px;
}

.seg-tabs {
  display: flex;
  gap: 8px;
  margin-bottom: 18px;
}

.seg-tab {
  box-sizing: border-box;
  height: 34px;
  padding: 0 16px;
  font-family: inherit;
  font-size: 14px;
  font-weight: 600;
  color: #6b7280;
  cursor: pointer;
  background: #f7f9fc;
  border: 1px solid var(--pure-border-color);
  border-radius: 8px;
  transition:
    color 0.2s ease,
    background-color 0.2s ease,
    border-color 0.2s ease,
    box-shadow 0.2s ease;
}

.seg-tab:hover {
  color: var(--el-color-primary);
  background: var(--el-color-primary-light-9);
  border-color: var(--el-color-primary-light-5);
}

.seg-tab.active {
  color: #fff;
  background: var(--el-color-primary);
  border-color: var(--el-color-primary);
  box-shadow: 0 2px 8px rgb(72 112 253 / 25%);
}

.filter-form {
  :deep(.el-form-item) {
    margin-right: 0;
    margin-bottom: 14px;
  }

  :deep(.el-form-item__label) {
    font-weight: 600;
    color: #1f2329;
  }

  :deep(.el-select),
  :deep(.el-input) {
    width: 100%;
  }
}

.filter-actions {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding-top: 4px;
}

.filter-actions-right {
  display: flex;
  gap: 10px;
  margin-left: auto;
}

.duration-cell {
  white-space: nowrap;
}

.filter-actions-right .el-button + .el-button {
  margin-left: 0;
}

/* 承接人列：姓名标签，与任务列表一致 */
.worker-cell {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.worker-chip {
  display: inline-block;
  max-width: 160px;
  padding: 2px 10px;
  overflow: hidden;
  font-size: 12px;
  color: #1f2329;
  text-overflow: ellipsis;
  white-space: nowrap;
  background: var(--el-color-primary-light-9);
  border-radius: 999px;
}

.status-clickable {
  cursor: pointer;
}

:deep(.el-table) {
  --el-table-header-bg-color: #f7f9fc;
  --el-table-header-text-color: #1f2329;
  --el-table-row-hover-bg-color: var(--el-color-primary-light-9);

  font-size: 13px;
  border-radius: 10px;
}

:deep(.el-table th.el-table__cell) {
  height: 46px;
  font-weight: 600;
  background: #f7f9fc;
}

:deep(.el-table td.el-table__cell) {
  height: 50px;
}

:deep(.el-table__inner-wrapper::before) {
  display: none;
}
</style>
<style>
.el-table .warning-row {
  --el-table-tr-bg-color: var(--el-color-warning-light-9);
}
</style>
