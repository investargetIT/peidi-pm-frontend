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
import { ref, watch, h, computed } from "vue";
import * as dd from "dingtalk-jsapi";
import { initDingH5RemoteDebug } from "dingtalk-h5-remote-debug";
import AddTask from "./addTask.vue";
import TaskDetailModal from "./TaskDetailModal.vue";
import { message } from "@/utils/message";
import { ElMessageBox } from "element-plus";
import {
  getTaskPage,
  getPriorty,
  getStatusEnum,
  getPriorityEnum,
  getWorkTypeEnum,
  getTaskTypeEnum,
  getTaskTypeApi,
  updateTask,
  getAdminUserEnum,
  getTaskUnassigned,
  getOneTask
} from "../../api/pmApi";
import axios from "axios";
import { extractInfo, extractEmplId, isExternalTask, sortTaskTypeOptions, isPrimaryTaskType, workTypeDotColor } from "./utils";
import { canExamineTask, canCloseTask, canUpdateTaskStatus, isSuperAdmin } from "../../utils/permission";
import Level from "../../components/Common/level.vue";
import TaskStatus from "../../components/Common/taskStatus.vue";
import { useRouter, useRoute } from "vue-router";
import FileExcel from "@iconify-icons/ri/file-excel-2-line";
import SettingIcon from "@iconify-icons/ri/settings-3-line";
import CloseTask from "./closeTask.vue";
import WorkerDetailModal from "./workerDetailModal.vue";
import PersonPicker from "./components/PersonPicker.vue";
import ExportTaskDialog from "./ExportTaskDialog.vue";

const route = useRoute();
const router = useRouter();

/** 预计工时展示：后端统一存小时（1 天 = 8 小时），可整除 8 时同时换算显示天数 */
const formatDuration = v => {
  const n = Number(v);
  if (!n || n <= 0) return "-";
  return n % 8 === 0 ? `${n} 小时（${n / 8} 天）` : `${n} 小时`;
};
ddAuthFun();
const closeData = ref({});
const closeTask = (val) => {
  closeModalShow.value = true;
  closeData.value = JSON.parse(JSON.stringify(val));
  // updateTask({
  //   ...val,
  //   statusId : 70
  // })
  // .then(res => {
  //   const { code , data } = res;
  //   if (code == 200) {
  //     message("修改任务信息成功", { type: "success" });
  //     getCurrentPage();
  //   }
  // })
}
// 一键完成：把任务状态置为已完成（statusId=22），带二次确认
const completeTask = val => {
  ElMessageBox.confirm(
    `确定将任务「${val.title}」标记为已完成吗？`,
    "完成确认",
    { type: "warning", confirmButtonText: "标记完成", cancelButtonText: "取消" }
  )
    .then(() => {
      // 不能直接 {...val} 回传：接口按 workerIds 重建承接人，
      // 不传 workerIds 会把承接人清空，任务会从承接人「我的」列表里消失
      const payload: any = JSON.parse(JSON.stringify(val));
      // 过滤掉前端派生的伪 workerAds（真实负责人行必带 identify）
      payload.workerAds = (payload.workerAds || []).filter(w => w && w.userId && w.identify);
      if (!payload.workerAds.length) delete payload.workerAds;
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
          getTaskUnassignedFun();
        } else {
          message("操作失败" + (msg ? `：${msg}` : ""), { type: "error" });
        }
      });
    })
    .catch(() => {});
};
// 获取白名单用户
const adminUser = ref([]);
// 判断当前钉钉用户是否是管理员
const isAdmin = () => {
  getAdminUserEnum().then(res => {
    adminUser.value = res;
    let flag = false;
    adminUser.value.map(item => {
      if (item.value == ddUserInfo?.userid) {
        flag = true;
      }
    });
    return flag;
  });
};
let ddUserInfo = localStorage.getItem("ddUserInfo");
if (ddUserInfo) {
  ddUserInfo = JSON.parse(ddUserInfo);
}
const nonceStr = "pmUsed";
// 判断当前是否是管理员，加上是否是管理员的判断
const isSuperAdminUser = ref(false);

const buildTabParams = (deptId: any) => ({
  searchStr: JSON.stringify([
    { searchName: "deptId", searchType: "equals", searchValue: deptId }
  ])
});

// 公共类型（全员可见）的部门标识：历史上用过 0，现在后端是 -1；这里都当作"非正数=公共"
const PUBLIC_DEPT_IDS = [-1, 0];
const isPublicDept = (deptId: any) => {
  if (deptId === null || deptId === undefined || deptId === "") return false;
  const n = Number(deptId);
  return !Number.isNaN(n) && n <= 0;
};

// 非超管：本部门的工作类型 + 公共类型（deptId<=0，如「个人事务」）合并去重
const loadWorkTypeTabs = async () => {
  const isSuper = await isSuperAdmin();
  isSuperAdminUser.value = isSuper;

  let list: any[] = [];
  if (isSuper) {
    const res = await getTaskTypeApi({});
    list = res?.data || [];
  } else {
    const deptId = ddUserInfo?.dept_id_list?.[0];
    const reqs: Promise<any>[] = [];
    if (deptId != null) reqs.push(getTaskTypeApi(buildTabParams(deptId)));
    PUBLIC_DEPT_IDS.forEach(id => reqs.push(getTaskTypeApi(buildTabParams(id))));
    const results = await Promise.all(reqs);
    const map = new Map();
    results.forEach(r => {
      (r?.data || []).forEach(item => {
        if (item && !map.has(item.id)) map.set(item.id, item);
      });
    });
    list = Array.from(map.values());
  }

  workTypeEnum.value = [];
  list.forEach(item => {
    if (item.level == 1) {
      workTypeEnum.value.push(JSON.parse(JSON.stringify(item)));
    }
  });
  workTypeEnum.value.forEach(item => {
    item.showValue = item.level1;
    item.workerAds = [item.userId];
  });

  // 公共类型（deptId<=0，如「个人事务」）默认排第一个
  workTypeEnum.value.sort((a, b) => {
    const pa = isPublicDept(a.deptId) ? 0 : 1;
    const pb = isPublicDept(b.deptId) ? 0 : 1;
    return pa - pb;
  });

  // 优先恢复上次选中的 Tab（刷新后保持不变），否则默认第一个
  const savedActiveTab = localStorage.getItem("peidi-task-activeTab");
  const savedItem = workTypeEnum.value.find(
    item => String(item.id) === String(savedActiveTab)
  );
  activeTab.value = savedItem ? savedItem.id : workTypeEnum.value[0]?.id;
  getCurrentPage();
  // 红点：页面加载时请求一次（与当前 Tab 无关）
  getTaskUnassignedFun();
};

loadWorkTypeTabs();
 const taskUnassigned = ref([]);
const getTaskUnassignedFun = () => {
  // 后端已按登录态返回“与我相关 + 未分配 + 未完成/未关闭”的工作类型，不需要再传参数
  getTaskUnassigned().then(res => {
    if (res?.code == 200) {
      taskUnassigned.value = res?.data || [];
    }
  });
};

const DINGTALK_CORP_ID = "dingfc722e531a4125b735c2f4657eb6378f";
setTimeout(() => {
  initDingH5RemoteDebug();
}, 100);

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
const taskTypeEnum = ref([]);
getTaskTypeEnum().then(res => {
  taskTypeEnum.value = sortTaskTypeOptions(res);
});
// 任务类型分组：常用 / 其他（搜索栏下拉）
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

// const tableData = ref([]);

const currentPage = ref([]);
const PAGE_SIZE_KEY = "peidi-task-pageSize";
const pageSizeArr = ref([5, 10, 15, 20]);
const savedPageSize = Number(localStorage.getItem(PAGE_SIZE_KEY));
const pageSize = ref(
  pageSizeArr.value.includes(savedPageSize)
    ? savedPageSize
    : pageSizeArr.value[1]
);

const handleSizeChange = (val: number) => {
  pageSize.value = val;
  // 记住每页条数，刷新后保持
  localStorage.setItem(PAGE_SIZE_KEY, String(val));
};
const PAGE_NUM_KEY = "peidi-task-pageNum";
const savedPageNum = Number(localStorage.getItem(PAGE_NUM_KEY));
const currentPageNum = ref(savedPageNum >= 1 ? savedPageNum : 1);
// 记住当前页码，刷新后保持
watch(currentPageNum, val => {
  if (val >= 1) localStorage.setItem(PAGE_NUM_KEY, String(val));
});

const getAllCateFun = () => {
  getAllCate({}).then(res => {
    console.log("res", res);
    if (res?.code) {
      tableData.value = res?.data || [];
    }
  });
};
let sortStr = [{"sortName":"expectEndDate","sortType":"desc"}];

// 表格 loading：切 tab / 搜索 / 翻页时给出反馈
const tableLoading = ref(false);
let pageSeq = 0;

const getCurrentPage = () => {
  console.log("form.value", form.value);
  const seq = ++pageSeq;
  tableLoading.value = true;
  let searchArr: any = [];
  // 添加worktype的筛选
  if (activeTab.value) {
    searchArr.push({
      searchName: "workTypeName",
      searchType: "like",
      searchValue: workTypeEnum.value.find(item => item.id == activeTab.value).level1
    });
  }
  // 添加任务优先级筛选
  if (form.value.priority) {
    searchArr.push({
      searchName: "priorityId",
      searchType: "equals",
      searchValue: form.value.priority
    });
  }
  // 添加任务状态筛选
  if (form.value.status) {
    searchArr.push({
      searchName: "statusId",
      searchType: "equals",
      searchValue: form.value.status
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

  // 添加任务类型筛选
  if (form.value.workType) {
    searchArr.push({
      searchName: "taskTypeId",
      searchType: "equals",
      searchValue: form.value.workType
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
  // 添加需求发起人
  if (form.value.requester) {
    searchArr.push({
      searchName: "contacter",
      searchType: "like",
      searchValue: extractEmplId(form.value.requester).join("&#&")
    });
  }

  // 添加worker
  if (form.value.assignee && form.value.assignee.length > 0) {
    // console.log('form.value.assignee', form.value.assignee);
    searchArr.push({
      searchName: "worker",
      searchType: "like",
      searchValue: extractEmplId(form.value.assignee).join("&#&")
    });
  }

  // [{ "searchName": "worker", "searchType": "equal", "searchValue": "userid" }]
  getTaskPage({
    pageNo: Number(currentPageNum.value),
    pageSize: Number(pageSize.value),
    // userId: (ddUserInfo?.userid || "") === "01120001112921100107" ? "" : ddUserInfo?.userid, 
    userId: ddUserInfo?.userid || "",
    searchStr: JSON.stringify(searchArr),
    sortStr: JSON.stringify(sortStr)
  })
    .then(res => {
      if (seq !== pageSeq) return;
      if (res?.code) {
        const total = res?.data?.total || 0;
        const pages = Math.max(1, Math.ceil(total / Number(pageSize.value)));
        // 页码越界兜底：超出总页数回到最后一页；无数据回到第 1 页（会触发 watch 重新请求）
        if (total > 0 && currentPageNum.value > pages) {
          currentPageNum.value = pages;
          return;
        }
        if (total === 0 && currentPageNum.value !== 1) {
          currentPageNum.value = 1;
          return;
        }
        allLength.value = total;
        currentPage.value = res?.data?.records || [];
      }
    })
    .catch(() => {})
    .finally(() => {
      if (seq === pageSeq) tableLoading.value = false;
    });
};

// getAllCateFun();

// 清除新增任务信息
const clearNewCateData = () => {
  newCateData.value.name = "";
  newCateData.value.code = "";
};
const choosePerson = type => {
  // 非钉钉环境无法呼起钉钉通讯录，改为组织树选择器
  if (!isDingTalk) {
    if (type === "contacter") {
      openRequesterPicker();
    } else {
      workerDetailModalRef.value?.handleShow();
    }
    return;
  }
  let data_this =
    type == "contacter" ? form.value.requester : form.value.assignee;
  // let test = [{ "avatar": "", "name": "台江鹏", "emplId": "474805081221550528" }];
  // if (type == 'contacter') {
  //   form.value.requester = (test)
  // }
  // if (type == 'worker') {
  //   form.value.assignee = (test)
  // }
  // return
  dd.biz.contact.choose({
    multiple: true, //是否多选：true多选 false单选； 默认true
    users: extractEmplId(data_this), //默认选中的用户列表，员工userid；成功回调中应包含该信息
    corpId: DINGTALK_CORP_ID, //企业id
    max: 10, //人数限制，当multiple为true才生效，可选范围1-1500
    onSuccess: function (data) {
      console.log("data", data);
      if (type == "contacter") {
        form.value.requester = data;
      }
      if (type == "worker") {
        form.value.assignee = data;
      }
      // alert("dd successs: " + JSON.stringify(data));
    },
    onFail: function (err) {}
  });
};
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

// 更新任务接口
const updateCateData = val => {
  console.log("activeCateData", activeCateData.value);

  if (
    !activeCateData.value.categoryCode ||
    !activeCateData.value.categoryName ||
    !activeCateData.value.id
  ) {
    return;
  }
  updateCate({
    categoryCode: "" + activeCateData.value.categoryCode,
    categoryName: "" + activeCateData.value.categoryName,
    id: activeCateData.value.id
  })
    .then(res => {
      const { code, data, msg } = res;
      if (res.code == 200) {
        message("更新任务成功", { type: "success" });
        dialogUpdateVisible.value = false;
        getAllCateFun();
        getCurrentPage();
      } else {
        message("更新任务失败--" + msg, { type: "error" });
      }
    })
    .catch(err => {
      message("更新任务失败", { type: "error" });
    });
};

// 打开更新弹窗
const openUpdatePop = val => {
  activeCateData.value = JSON.parse(JSON.stringify(val.row));
  dialogUpdateVisible.value = true;
};

// 删除弹窗打开
const deletePop = val => {
  activeCateData.value = JSON.parse(JSON.stringify(val.row));
  dialogDeleteVisible.value = true;
};

const changeCurrentPage = val => {
  console.log("val", val);
};

const formRef = ref(null);
const rules = ref({
  name: [{ required: true, message: "Please input name", trigger: "blur" }],
  code: [{ required: true, message: "Please input code", trigger: "blur" }]
});

// 定义数据
const activeTab = ref('');

// 监听activeTab的变化，如果activeTab变化，就重新获取是否有待分配的任务
watch(activeTab, val => {
  // 记住当前 Tab，刷新后仍停留在该 Tab
  if (val !== undefined && val !== null && val !== "") {
    localStorage.setItem("peidi-task-activeTab", String(val));
  }
});
const form = ref({
  status: "",
  priority: "",
  workType: "",
  requester: [],
  assignee: "",
  range: "",
  topic: "",
  description: ""
});

// #region 非钉钉环境：需求发起人组织树选择
const isDingTalk = navigator.userAgent.includes("DingTalk");
const requesterPickerVisible = ref(false);
const requesterPickerSelected = computed(() =>
  (form.value.requester || []).map((it: any) => ({
    name: it.name || it.userName,
    emplId: it.emplId || it.userId
  }))
);
const openRequesterPicker = () => {
  requesterPickerVisible.value = true;
};
const onRequesterConfirm = (users: any[]) => {
  form.value.requester = users.map(u => ({
    name: u.name,
    emplId: u.emplId,
    avatar: u.avatar || ""
  }));
};
// #endregion

// 仅分页/每页条数/Tab 变化自动请求；搜索条件变化不再自动请求，需点击「搜索」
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
  console.log("row", row, row.workers?.length);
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
  form.value = {
    status: "",
    priority: "",
    workType: "",
    requester: [],
    assignee: "",
    range: "",
    topic: "",
    description: ""
  };
  // 清空是显式操作，整理条件后重新查询
  getCurrentPage();
};

let actionType = "new";
const newTask = () => {
  actionType = "new";
  dialogFormVisible.value = true;

  console.log("新建任务");
};

const taskData = ref(null);
const updateTaskFun = data => {
  actionType = "edit";
  let newArr: any = [];
  if (data.attachments) {
    data.attachments.map(item => {
      if (!item) return;
      if (!item.response) {
        newArr.push({
          raw: {
            name: item
          },
          response: {
            success: true
          },
          name: item,
          status: "success",
          uid: Date.now()
        });
      } else {
        newArr.push({
          ...item
        })
      }
    });
  }
  data.attachments = JSON.parse(JSON.stringify(newArr));
  taskData.value = data;
  dialogFormVisible.value = true;
};

const getAllName = list => {
  let name = "";
  list.map(item => {
    name += item.userName + ",";
  });
  name = name.slice(0, -1);
  return name;
};

// #region 自定义列（顺序 / 显示 / 固定），配置保存在 localStorage
const TASK_COLUMNS_KEY = "peidi-task-columns";
const DEFAULT_TASK_COLUMNS = [
  { key: "workContent", label: "工作内容", show: true, fixed: "" },
  { key: "priority", label: "优先级", show: true, fixed: "" },
  { key: "title", label: "任务主题", show: true, fixed: "" },
  { key: "creator", label: "创建人", show: true, fixed: "" },
  { key: "contacters", label: "对接人（原需求发起人）", show: true, fixed: "" },
  { key: "workers", label: "承接人", show: true, fixed: "" },
  { key: "predictDuration", label: "预计工时", show: true, fixed: "" },
  { key: "expectEndDate", label: "期望完成时间", show: true, fixed: "" },
  { key: "status", label: "任务状态", show: true, fixed: "" },
  { key: "closeReason", label: "关闭原因", show: true, fixed: "" },
  { key: "actions", label: "快捷操作", show: true, fixed: "right" }
];
const loadTaskColumns = () => {
  try {
    const raw = localStorage.getItem(TASK_COLUMNS_KEY);
    const saved = raw ? JSON.parse(raw) : null;
    const savedArr = Array.isArray(saved) ? saved : [];
    const defMap = new Map(DEFAULT_TASK_COLUMNS.map(c => [c.key, c]));
    const out = [];
    const used = new Set();
    savedArr.forEach(item => {
      const def = defMap.get(item && item.key);
      if (!def || used.has(item.key)) return;
      used.add(item.key);
      const fixed = item && ["left", "right"].includes(item.fixed) ? item.fixed : "";
      out.push({ key: def.key, label: def.label, show: item.show !== false, fixed });
    });
    DEFAULT_TASK_COLUMNS.forEach(def => {
      if (!used.has(def.key)) out.push({ ...def });
    });
    return out;
  } catch (e) {
    return DEFAULT_TASK_COLUMNS.map(c => ({ ...c }));
  }
};
const taskColumns = ref(loadTaskColumns());
const saveTaskColumns = () => {
  const data = taskColumns.value.map(c => ({
    key: c.key,
    show: c.show !== false,
    fixed: c.fixed || ""
  }));
  localStorage.setItem(TASK_COLUMNS_KEY, JSON.stringify(data));
};
const columnDialogVisible = ref(false);
// 弹窗草稿：只有点「保存」才应用到表格
const dialogColumns = ref<any[]>([]);
const openColumnDialog = () => {
  dialogColumns.value = taskColumns.value.map(c => ({ ...c }));
  columnDialogVisible.value = true;
};
const saveColumnConfig = () => {
  taskColumns.value = dialogColumns.value.map(c => ({ ...c }));
  saveTaskColumns();
  columnDialogVisible.value = false;
};
const cancelColumnConfig = () => {
  columnDialogVisible.value = false;
};
// 拖拽排序（原生 HTML5 drag & drop）
const dragIdx = ref(-1);
const dragStart = idx => {
  dragIdx.value = idx;
};
const dragOver = idx => {
  if (dragIdx.value === -1 || dragIdx.value === idx) return;
  const arr = [...dialogColumns.value];
  const item = arr.splice(dragIdx.value, 1)[0];
  arr.splice(idx, 0, item);
  dialogColumns.value = arr;
  dragIdx.value = idx;
};
const dragEnd = () => {
  dragIdx.value = -1;
};
const resetTaskColumns = () => {
  dialogColumns.value = DEFAULT_TASK_COLUMNS.map(c => ({ ...c }));
};
const visibleTaskColumns = computed(() => {
  const shown = taskColumns.value.filter(c => c.show !== false);
  const left = shown.filter(c => c.fixed === "left");
  const normal = shown.filter(c => !c.fixed);
  const right = shown.filter(c => c.fixed === "right");
  return [...left, ...normal, ...right];
});
// #endregion

// 快捷操作列宽：按当前页最多可见按钮数动态计算（避免空/少量按钮也占很宽）
const countRowActions = row => {
  let n = 0;
  if (!row.workers?.length && row.statusName != '已完成' && row.statusName != '已关闭') n++; // 分配
  if (row.workers?.length && row.predictDuration) n++; // 已分配
  if (row.statusName != '已完成' && row.statusName != '已关闭' && row.workers?.length) n++; // 完成
  if (row.statusName != '已关闭') n++; // 关闭
  return n;
};
const actionsColWidth = computed(() => {
  const maxN = currentPage.value.reduce((m, r) => Math.max(m, countRowActions(r)), 0);
  if (!maxN) return 80;
  return Math.min(210, 24 + maxN * 62 + (maxN - 1) * 8);
});

const handleSortChange = ({ prop, order }) => {
  sortStr = [{
    sortName: prop,
    sortType: order === 'ascending' ? 'asc' : 'desc'
  }]
  getCurrentPage();
};

const allLength = ref(0);
const renderTabLabel = (item) => {
  // 每个工作类型都有颜色圆点（公共类型主色 / 设计部橙色 / 其它部门稳定配色）
  return h('span', { class: 'tab-label-inner' }, [
    h('span', {
      class: 'tab-dot',
      style: { background: workTypeDotColor(item) }
    }),
    h('span', { class: 'tab-label-text' }, item.showValue),
    // hasExamine 已按当前登录人过滤（负责人/创建人/对接人），公共类型同样按“与我相关”显示
    taskUnassigned.value.includes(item.showValue)
      ? h('el-badge', { value: '', class: 'mark-badge' })
      : null
  ]);
};

const closeModalShow = ref(false);

const workerDetailModalRef = ref(null);
const workerDetailModalRefresh = (data) => {
  console.log('workerDetailModalRefresh', data);
  form.value.assignee = data;
}
const exportDialogShow = ref(false);
const exportDialogClose = () => {
  exportDialogShow.value = false;
};

// #region 消息链接直达：/#/index?taskId=xxx（兼容 detailId），按任务状态统一处理
let linkHandledId = "";
const clearLinkQuery = () => {
  const q: any = { ...route.query };
  if (!q.taskId && !q.detailId) return;
  delete q.taskId;
  delete q.detailId;
  linkHandledId = "";
  router.replace({ path: route.path, query: q });
};
const openTaskFromLink = async () => {
  const raw = route.query.taskId || route.query.detailId;
  if (!raw) return;
  const id = String(raw);
  if (id === linkHandledId) return;
  linkHandledId = id;
  try {
    const res: any = await getOneTask({ id });
    const data = res?.data;
    if (res?.code !== 200 || !data) {
      message("任务不存在或已被删除", { type: "warning" });
      clearLinkQuery();
      return;
    }
    if (data.statusName === "已关闭") {
      message("该任务已关闭", { type: "warning" });
      clearLinkQuery();
      return;
    }
    if (!data.workers?.length) {
      // 无承接人：有权限直接打开「分配/修改任务」，否则提示
      const superUser = isSuperAdminUser.value || (await isSuperAdmin());
      if (superUser || canExamineTask(data)) {
        clearLinkQuery();
        updateTaskFun(data);
      } else {
        message("该任务暂无承接人,无法查看详情", { type: "warning" });
        clearLinkQuery();
      }
      return;
    }
    // 已分配：直接打开任务详情（与点击任务主题一致）
    clearLinkQuery();
    taskDetailModal.value.taskDetail = data;
    taskDetailModal.value.isVisible = true;
  } catch {
    message("任务打开失败,请稍后重试", { type: "error" });
    clearLinkQuery();
  }
};
watch(
  () => `${route.query.taskId || ""}|${route.query.detailId || ""}`,
  () => openTaskFromLink()
);
openTaskFromLink();
// #endregion
</script>

<template>
  <div class="container">
    <el-card style="width: 100%" class="box-card">
      <el-tabs v-model="activeTab" @tab-click="handleTabClick">
        <el-tab-pane v-for="item in workTypeEnum" :label="renderTabLabel(item)" :name="item.id"></el-tab-pane>
      </el-tabs>
      <div class="filter-card">
      <el-form :model="form" label-position="top" class="filter-form">
        <el-row :gutter="16">
          <el-col :xs="12" :sm="8" :md="6">
            <el-form-item label="任务主题">
              <el-input v-model="form.topic" placeholder="任务主题"></el-input>
            </el-form-item>
          </el-col>
          <el-col :xs="12" :sm="8" :md="6">
            <el-form-item label="任务类型">
              <el-select v-model="form.workType" placeholder="任务类型">
                <el-option-group v-for="group in taskTypeGroups" :key="group.label" :label="group.label">
                  <el-option v-for="item in group.options" :key="item.id"
                    :label="item.value?.split('&')[0]" :value="item.id">
                    <span class="tt-option">
                      <span class="tt-dot" style="background: var(--el-color-primary)" />
                      <span>{{ item.value?.split('&')[0] }}</span>
                    </span>
                  </el-option>
                </el-option-group>
              </el-select>
            </el-form-item>
          </el-col>
          <el-col :xs="12" :sm="8" :md="6">
            <el-form-item label="优先级">
              <el-select v-model="form.priority" placeholder="优先级" clearable>
                <el-option v-for="item in priorityEnum" :label="item.value" :value="item.id"></el-option>
              </el-select>
            </el-form-item>
          </el-col>
          <el-col :xs="12" :sm="8" :md="6">
            <el-form-item label="任务状态">
              <el-select v-model="form.status" placeholder="任务状态">
                <el-option v-for="item in taskStatus" :label="item.value" :value="item.id"></el-option>
              </el-select>
            </el-form-item>
          </el-col>
          <el-col :xs="24" :sm="12" :md="6">
            <el-form-item label="对接人（原需求发起人）">
              <div class="filter-person">
                <el-tag v-for="tag in form.requester" :key="tag.emplId || tag.name || tag.userId" :disable-transitions="false">
                  {{ tag.name || tag.userName }}
                </el-tag>
                <el-button class="button-new-tag" size="small" @click="choosePerson('contacter')">
                  + 对接人
                </el-button>
              </div>
            </el-form-item>
          </el-col>
          <el-col :xs="24" :sm="12" :md="6">
            <el-form-item label="承接人">
              <div class="filter-person">
                <el-tag v-for="tag in form.assignee" :key="tag.emplId || tag.name || tag.userId" :disable-transitions="false">
                  {{ tag.name || tag.userName }}
                </el-tag>
                <el-button class="button-new-tag" size="small" @click="workerDetailModalRef && workerDetailModalRef.handleShow()">
                  + 承接人
                </el-button>
              </div>
            </el-form-item>
          </el-col>
          <el-col :xs="24" :sm="24" :md="12">
            <el-form-item label="任务描述">
              <el-input v-model="form.description" placeholder="任务描述"></el-input>
            </el-form-item>
          </el-col>
        </el-row>
        <div class="filter-actions">
          <el-tooltip
            content="按当前筛选条件导出任务明细（含工作记录、附件、链接等）为 Excel 文件"
            placement="top"
          >
            <el-button type="primary" @click="exportDialogShow = true">
              <span class="export-btn-icon"><IconifyIconOffline :icon="FileExcel" /></span>
              <span>导出 Excel</span>
            </el-button>
          </el-tooltip>
          <div class="filter-actions-right">
            <el-button type="primary" icon="search" @click="getCurrentPage">搜索</el-button>
            <el-button icon="refresh" @click="clear">清空</el-button>
            <el-button @click="openColumnDialog">
              <span class="col-cfg-btn-icon"><IconifyIconOffline :icon="SettingIcon" /></span>
              <span>自定义列</span>
            </el-button>
          </div>
        </div>
      </el-form>
      </div>
      <el-table v-loading="tableLoading" :data="currentPage" :fit="true" style="
          width: 100%;
          color: #000;
          border: 1px solid #eee;
          border-radius: 8px;
        " @sort-change="handleSortChange">
        <template v-for="col in visibleTaskColumns" :key="col.key">
          <el-table-column v-if="col.key === 'workContent'" :fixed="col.fixed || undefined" prop="workContent" label="工作内容" min-width="140">
            <template #header="{ column }">
              <el-tooltip :content="column.label" placement="top" :show-after="150">
                <span class="th-title">{{ column.label }}</span>
              </el-tooltip>
            </template>
            <template #default="scope">
              <span>{{ (scope.row.workContent) }}</span>
            </template>
          </el-table-column>
          <el-table-column v-if="col.key === 'priority'" :fixed="col.fixed || undefined" prop="priorityName" label="优先级" width="72" align="center">
            <template #header="{ column }">
              <el-tooltip :content="column.label" placement="top" :show-after="150">
                <span class="th-title">{{ column.label }}</span>
              </el-tooltip>
            </template>
            <template #default="scope">
              <Level :level="scope.row.priorityName" />
            </template>
          </el-table-column>
          <el-table-column v-if="col.key === 'title'" :fixed="col.fixed || undefined" prop="title" label="任务主题" min-width="240">
            <template #header="{ column }">
              <el-tooltip :content="column.label" placement="top" :show-after="150">
                <span class="th-title">{{ column.label }}</span>
              </el-tooltip>
            </template>
            <template #default="scope">
              <span class="clickable-topic" @click="handleTopicClick(scope.row)">{{ scope.row.title }}</span>
            </template>
          </el-table-column>
          <el-table-column v-if="col.key === 'creator'" :fixed="col.fixed || undefined" prop="creator" label="创建人" min-width="110">
            <template #header="{ column }">
              <el-tooltip :content="column.label" placement="top" :show-after="150">
                <span class="th-title">{{ column.label }}</span>
              </el-tooltip>
            </template>
            <template #default="scope">
              <span>{{ scope.row.creator?.userName || "-" }}</span>
            </template>
          </el-table-column>
          <el-table-column v-if="col.key === 'contacters'" :fixed="col.fixed || undefined" prop="contacters" label="对接人（原需求发起人）" min-width="180">
            <template #header="{ column }">
              <el-tooltip :content="column.label" placement="top" :show-after="150">
                <span class="th-title">{{ column.label }}</span>
              </el-tooltip>
            </template>
            <template #default="scope">
              <span>{{
                scope.row.contacters?.length
                ? getAllName(scope.row.contacters)
                : "-"
                }}</span>
            </template>
          </el-table-column>
          <el-table-column v-if="col.key === 'workers'" :fixed="col.fixed || undefined" prop="workers" label="承接人" min-width="160">
            <template #header="{ column }">
              <el-tooltip :content="column.label" placement="top" :show-after="150">
                <span class="th-title">{{ column.label }}</span>
              </el-tooltip>
            </template>
            <template #default="scope">
              <div v-if="scope.row.workers?.length" class="worker-cell">
                <span
                  v-for="(w, i) in scope.row.workers"
                  :key="w.userId || w.userName || i"
                  class="worker-chip"
                >
                  {{ w.userName || w.name }}
                </span>
              </div>
              <span v-else>-</span>
            </template>
          </el-table-column>
          <el-table-column v-if="col.key === 'predictDuration'" :fixed="col.fixed || undefined" prop="predictDuration" label="预计工时" width="170" align="center" sortable="custom">
            <template #header="{ column }">
              <el-tooltip :content="column.label" placement="top" :show-after="150">
                <span class="th-title">{{ column.label }}</span>
              </el-tooltip>
            </template>
            <template #default="scope">
              <span class="duration-cell">{{ formatDuration(scope.row.predictDuration) }}</span>
            </template>
          </el-table-column>
          <el-table-column v-if="col.key === 'expectEndDate'" :fixed="col.fixed || undefined" prop="expectEndDate" label="期望完成时间" min-width="150" sortable="custom">
            <template #header="{ column }">
              <el-tooltip :content="column.label" placement="top" :show-after="150">
                <span class="th-title">{{ column.label }}</span>
              </el-tooltip>
            </template>
          </el-table-column>
          <el-table-column v-if="col.key === 'status'" :fixed="col.fixed || undefined" prop="statusName" label="任务状态" min-width="100">
            <template #header="{ column }">
              <el-tooltip :content="column.label" placement="top" :show-after="150">
                <span class="th-title">{{ column.label }}</span>
              </el-tooltip>
            </template>
            <template #default="scope">
              <TaskStatus :statusName="scope.row.statusName" />
            </template>
          </el-table-column>
          <el-table-column v-if="col.key === 'closeReason'" :fixed="col.fixed || undefined" prop="closeDescriptionExt" label="关闭原因" min-width="140">
            <template #header="{ column }">
              <el-tooltip :content="column.label" placement="top" :show-after="150">
                <span class="th-title">{{ column.label }}</span>
              </el-tooltip>
            </template>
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
          <el-table-column v-if="col.key === 'actions'" :fixed="col.fixed || undefined" prop="endDate" label="快捷操作" :width="actionsColWidth">
            <template #header="{ column }">
              <el-tooltip :content="column.label" placement="top" :show-after="150">
                <span class="th-title">{{ column.label }}</span>
              </el-tooltip>
            </template>
            <template #default="scope">
              <div class="flex op-btns">
                <el-button size="small"
                  v-if="!scope.row.workers?.length && scope.row.statusName != '已完成' && scope.row.statusName != '已关闭'"
                  type="primary"
                  :disabled="!isSuperAdminUser &&(!canExamineTask(scope.row) || scope.row.statusName == '已关闭')"
                  @click="updateTaskFun(scope.row)">分配</el-button>
                <el-tag v-if="scope.row.workers?.length && scope.row.predictDuration" type="primary" effect="light" round>
                  已分配
                </el-tag>

                <el-button size="small" @click="completeTask(scope.row)"
                  v-if="scope.row.statusName != '已完成' && scope.row.statusName != '已关闭' && scope.row.workers?.length"
                  :disabled="!isSuperAdminUser && (!canUpdateTaskStatus(scope.row) || scope.row.statusName == '待审核')">
                  完成
                </el-button>
                <el-button size="small" @click="closeTask(scope.row)" v-if="scope.row.statusName != '已关闭'"
                  :disabled="!isSuperAdminUser && (scope.row.statusName != '待处理' || !(canCloseTask(scope.row)) || (scope.row.workers?.length && scope.row.predictDuration))">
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
    <el-dialog v-model="dialogFormVisible" :title="actionType == 'new' ? '添加新任务' : '修改任务'" width="1000px"
      top="4vh" :close-on-click-modal="false" class="add-task-edit-dialog">
      <AddTask v-if="dialogFormVisible" @finish="getCurrentPage(); getTaskUnassignedFun()"
        @close="dialogFormVisible = false; getTaskUnassignedFun();" :actionType="actionType" :taskData="taskData"
        :examine="true" :show-title="false" />
    </el-dialog>
    <el-dialog v-model="dialogDeleteVisible" title="" width="500">
      <span>确定删除该任务吗？</span>
      <template #footer>
        <div class="dialog-footer">
          <el-button @click="dialogDeleteVisible = false">取消</el-button>
          <el-button type="primary" @click="
              dialogDeleteVisible = false;
            ">
            确定
          </el-button>
        </div>
      </template>
    </el-dialog>
    <TaskDetailModal @refresh="getCurrentPage(); getTaskUnassignedFun()" @closeModal="taskDetailModal.isVisible = false;"
      v-if="taskDetailModal.isVisible" :taskDetail="taskDetailModal.taskDetail" :taskStatus="taskStatus">
    </TaskDetailModal>
    <CloseTask v-if="closeModalShow" v-model:closeModalShow="closeModalShow" :closeData="closeData"
      @refresh="getCurrentPage(); getTaskUnassignedFun()" />
    <WorkerDetailModal :workersData="form.assignee" @refresh="workerDetailModalRefresh" ref="workerDetailModalRef" />
    <PersonPicker
      v-model="requesterPickerVisible"
      title="选择对接人"
      :selected="requesterPickerSelected"
      @confirm="onRequesterConfirm"
    />
    <ExportTaskDialog v-if="exportDialogShow" @close="exportDialogClose" />
    <el-dialog v-model="columnDialogVisible" title="自定义列" width="600px" :close-on-click-modal="false">
      <div class="col-cfg-tip">拖动手柄排序，可设置显示与固定；保存后生效，配置保存在本机。</div>
      <div class="col-cfg-list">
        <div v-for="(col, idx) in dialogColumns" :key="col.key" class="col-cfg-row"
          :class="{ dragging: dragIdx === idx }" draggable="true"
          @dragstart="dragStart(idx)" @dragover.prevent="dragOver(idx)" @dragend="dragEnd" @drop.prevent>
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
        <el-button @click="resetTaskColumns">恢复默认</el-button>
        <el-button @click="cancelColumnConfig">取消</el-button>
        <el-button type="primary" @click="saveColumnConfig">保存</el-button>
      </template>
    </el-dialog>

  </div>
</template>

<style scoped>
/* 下拉选项前的圆点：所有选项都有颜色 */
.tt-option {
  display: flex;
  align-items: center;
  gap: 8px;

  .tt-dot {
    flex: 0 0 auto;
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: #c0c4cc;
  }
}

.helpers {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  padding-left: 4px;
  margin-top: 4px;
}
.el-tabs__item{
  position: relative;
}
.tab-label-inner {
  display: inline-flex;
  align-items: center;
  gap: 6px;

  .tab-dot {
    flex: 0 0 auto;
    width: 6px;
    height: 6px;
    background: #c0c4cc;
    border-radius: 50%;
  }
}

.mark-badge {
  background-color: var(--el-color-primary);
  width: 6px;
  height: 6px;
  border-radius: 50%;
  display: block;
  position: absolute;
  right: -4px;
  top: -2px;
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

/* ===== 卡片 ===== */
.box-card {
  border: none;
  border-radius: 12px;
  box-shadow: 0 2px 12px rgb(0 21 41 / 5%);

  :deep(.el-card__body) {
    padding: 18px 22px 22px;
  }
}

/* ===== 顶部 Tab 美化（胶囊式） ===== */
:deep(.el-tabs__header) {
  --el-tabs-header-height: 34px;
  margin-bottom: 18px;
}

:deep(.el-tabs__nav-wrap::after) {
  display: none;
}

:deep(.el-tabs__active-bar) {
  display: none;
}

:deep(.el-tabs__item) {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  height: 34px;
  margin-right: 8px;
  padding: 0 16px !important;
  font-size: 14px;
  font-weight: 600;
  color: #6b7280;
  text-align: center;
  background: #f7f9fc;
  border: 1px solid var(--pure-border-color);
  border-radius: 8px;
  transition:
    color 0.2s ease,
    background-color 0.2s ease,
    border-color 0.2s ease,
    box-shadow 0.2s ease;

  &:hover {
    color: var(--el-color-primary) !important;
    background: var(--el-color-primary-light-9);
    border-color: var(--el-color-primary-light-5);
  }

  &.is-active {
    color: #fff !important;
    background: var(--el-color-primary);
    border-color: var(--el-color-primary);
    box-shadow: 0 2px 8px rgb(72 112 253 / 25%);

    /* 选中态蓝底：圆点改白色，避免蓝点融进蓝底 */
    .tab-dot {
      background: #fff !important;
    }
  }
}

/* Tab 左右箭头：本页内覆盖全局的放大/偏移，保证与文字同一行 */
:deep(.el-tabs__nav-prev),
:deep(.el-tabs__nav-next) {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 32px !important;
  height: 34px;
  font-size: 20px;
  line-height: 34px;
  color: #909399;
  background: #fff;
  border-radius: 6px;
  transform: none !important;
  transition:
    color 0.2s ease,
    background-color 0.2s ease;
}

:deep(.el-tabs__nav-prev) svg,
:deep(.el-tabs__nav-next) svg {
  width: 20px;
  height: 20px;
}

/* 可滚动时给箭头让位，避免第一个/最后一个 Tab 被箭头压住 */
:deep(.el-tabs__nav-wrap.is-scrollable) {
  padding-right: 32px;
  padding-left: 32px;
}

:deep(.el-tabs__nav-prev:hover),
:deep(.el-tabs__nav-next:hover) {
  color: var(--el-color-primary);
  background: var(--el-color-primary-light-9);
}

/* ===== 中间搜索区：独立卡片分块 ===== */
.filter-card {
  padding: 16px 18px 12px;
  margin-bottom: 18px;
  background: #f7f9fc;
  border: 1px solid var(--pure-border-color);
  border-radius: 10px;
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

.filter-person {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  align-items: center;
  width: 100%;
  min-height: 32px;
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
}

.filter-actions-right .el-button + .el-button {
  margin-left: 0;
}

.col-cfg-btn-icon {
  display: inline-flex;
  align-items: center;
  margin-right: 5px;

  svg {
    width: 15px;
    height: 15px;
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

/* 修改/新增任务弹窗：压缩内边距，尽量一屏展示 */
.add-task-edit-dialog :deep(.el-dialog__body) {
  padding: 12px 16px;
}

/* 自定义列弹窗 */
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

.col-cfg-name {
  flex: 1 1 auto;
  min-width: 90px;
  font-weight: 600;
  color: #1f2329;
}

.col-cfg-fixed {
  width: 110px;
}

.op-btns {
  display: flex;
  gap: 8px;
  align-items: center;
  justify-content: flex-end;
  width: 100%;
}

.duration-cell {
  white-space: nowrap;
}

/* 承接人列：头像 chip */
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

/* ===== 表格统一美化 ===== */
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
  white-space: nowrap;
  background: #f7f9fc;
}

:deep(.el-table th.el-table__cell .cell) {
  white-space: nowrap;
}

/* 列名不换行、超长省略；inline-block 以免把排序箭头挤到下一行 */
.th-title {
  display: inline-block;
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  vertical-align: middle;
  white-space: nowrap;
}

/* 仅可排序列为排序箭头预留 18px，避免普通表头被白白扣宽 */
:deep(.el-table th.is-sortable .th-title) {
  max-width: calc(100% - 18px);
}

:deep(.el-table td.el-table__cell) {
  height: 50px;
}

/* 内容列正常换行显示，避免被省略/裁切 */
:deep(.el-table td.el-table__cell .cell) {
  white-space: normal;
  word-break: break-word;
}

:deep(.el-table__inner-wrapper::before) {
  display: none;
}
</style>
<style>
.el-tabs__nav-prev {
  width: 40px;
  transform: scale(2) translate(-7px, 2px);
}

.el-tabs__nav-next {
  width: 40px;
  transform: scale(2) translate(7px, 2px);
}
.el-tabs--bottom>.el-tabs__header .el-tabs__item:last-child,
.el-tabs--top>.el-tabs__header .el-tabs__item:last-child {
  padding-right: 20px;
}
</style>
