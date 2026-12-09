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
import { ref, watch, h } from "vue";
import * as dd from "dingtalk-jsapi";
import { initDingH5RemoteDebug } from "dingtalk-h5-remote-debug";
import AddTask from "./addTask.vue";
import TaskDetailModal from "./TaskDetailModal.vue";
import { message } from "@/utils/message";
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
  getTaskUnassigned
} from "../../api/pmApi";
import axios from "axios";
import { extractInfo, extractEmplId } from "./utils";
import { canExamineTask, canCloseTask, isSuperAdmin } from "../../utils/permission";
import Level from "../../components/Common/level.vue";
import TaskStatus from "../../components/Common/taskStatus.vue";
import { useRouter, useRoute } from "vue-router";
import CardDetail from "./cardDetail.vue";
import CloseTask from "./closeTask.vue";
import WorkerDetailModal from "./workerDetailModal.vue";
import ExportTaskDialog from "./ExportTaskDialog.vue";

const route = useRoute()
ddAuthFun();
// 判断carddetail是否展示
const isShowCardDetail = ref(false);
// 判断当前url上是否有detailId, 有的话就展示cardDetail,同时获取到detailId, 传递给cardDetail
const detailId = ref("");
if (route.query.detailId) {
  isShowCardDetail.value = true;
  detailId.value = route.query.detailId;
}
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
let params = {};
const isSuperAdminUser = ref(false);
 isSuperAdmin()
 .then(res => {
   if (res) {
     params = {}
   } else {
     params.searchStr = JSON.stringify([{
       searchName: "deptId",
       searchType: "equals",
       searchValue: ddUserInfo?.dept_id_list[0]
     }]);
   }
   isSuperAdminUser.value =res;
   getTaskTypeApi(params)
     .then(res => {
       const { code, data } = res;
       if (code == 200) {
         data.map(item => {
           // if (item.level == 1) {
           //   workTypeMap.value.push(JSON.parse(JSON.stringify(item)))
           // }
           if (item.level == 1) {
             workTypeEnum.value.push(JSON.parse(JSON.stringify(item)))
           }
         })
         workTypeEnum.value.map(item => {
           item.showValue = item.level1;
           item.workerAds = [item.userId];
         });
         console.log('workTypeEnum.value', workTypeEnum.value);

         activeTab.value = workTypeEnum.value[0]?.id
         getCurrentPage();
       }
     })
 })
 const taskUnassigned = ref([]);
const getTaskUnassignedFun = () => {
  getTaskUnassigned({
    workTypeId: activeTab.value
  }).then(res => {
    console.log("res", res);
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
  taskTypeEnum.value = res;
});

// const tableData = ref([]);

const currentPage = ref([]);
const pageSizeArr = ref([5, 10, 15, 20]);
const pageSize = ref(pageSizeArr.value[1]);

const handleSizeChange = (val: number) => {
  pageSize.value = val;
};
const currentPageNum = ref(1);

const getAllCateFun = () => {
  getAllCate({}).then(res => {
    console.log("res", res);
    if (res?.code) {
      tableData.value = res?.data || [];
    }
  });
};
let sortStr = [{"sortName":"expectEndDate","sortType":"desc"}];

const getCurrentPage = () => {
  console.log("form.value", form.value);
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
  }).then(res => {
    console.log("res", res);
    if (res?.code) {
      allLength.value = res?.data?.total;
      currentPage.value = res?.data?.records || [];
      console.log("currentPage1", currentPage.value);
    }
  });
};

// getAllCateFun();

// 清除新增任务信息
const clearNewCateData = () => {
  newCateData.value.name = "";
  newCateData.value.code = "";
};
const choosePerson = type => {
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
watch(activeTab, () => {
  getTaskUnassignedFun();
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

watch(
  [currentPageNum, pageSize, activeTab, form, sortStr],
  () => {
    console.log("currentPageNum", currentPageNum.value);
    getCurrentPage();
  },
  { deep: true }
);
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
    topic: ""
  };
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

const handleSortChange = ({ prop, order }) => {
  sortStr = [{
    sortName: prop,
    sortType: order === 'ascending' ? 'asc' : 'desc'
  }]
  getCurrentPage();
};

const allLength = ref(0);
const renderTabLabel = (item) => {
  
  return taskUnassigned.value.includes(item.showValue)
    ? h('span', { class: 'tab-label-inner' }, [
      item.showValue,
      h('el-badge', { value: '', class: 'mark-badge' })
    ])
    : item.showValue;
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
            <el-form-item label="任务状态">
              <el-select v-model="form.status" placeholder="任务状态">
                <el-option v-for="item in taskStatus" :label="item.value" :value="item.id"></el-option>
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
            <el-form-item label="任务类型">
              <el-select v-model="form.workType" placeholder="任务类型">
                <el-option v-for="item in taskTypeEnum" :label="item.value?.split('&')[0]" :value="item.id"></el-option>
              </el-select>
            </el-form-item>
          </el-col>
          <el-col :xs="12" :sm="8" :md="6">
            <el-form-item label="主题">
              <el-input v-model="form.topic" placeholder="主题"></el-input>
            </el-form-item>
          </el-col>
          <el-col :xs="24" :sm="12" :md="6">
            <el-form-item label="需求发起人">
              <div class="filter-person">
                <el-tag v-for="tag in form.requester" :key="tag" :disable-transitions="false">
                  {{ tag.name }}
                </el-tag>
                <el-button class="button-new-tag" size="small" @click="choosePerson('contacter')">
                  + 需求发起人
                </el-button>
              </div>
            </el-form-item>
          </el-col>
          <el-col :xs="24" :sm="12" :md="6">
            <el-form-item label="承接人">
              <div class="filter-person">
                <el-tag v-for="tag in form.assignee" :key="tag" :disable-transitions="false">
                  {{ tag.name }}
                </el-tag>
                <el-button class="button-new-tag" size="small" @click="workerDetailModalRef && workerDetailModalRef.handleShow()">
                  + 承接人
                </el-button>
              </div>
            </el-form-item>
          </el-col>
          <el-col :xs="24" :sm="24" :md="12">
            <el-form-item label="描述内容">
              <el-input v-model="form.description" placeholder="描述内容"></el-input>
            </el-form-item>
          </el-col>
        </el-row>
        <div class="filter-actions">
          <div class="filter-actions-left">
            <el-button type="primary" icon="search" @click="getCurrentPage">搜索</el-button>
            <el-button icon="refresh" @click="clear">清空</el-button>
          </div>
          <el-button type="primary" icon="download" @click="exportDialogShow = true">导出</el-button>
        </div>
      </el-form>
      </div>
      <el-table :data="currentPage" style="
          width: 100%;
          color: #000;
          border: 1px solid #eee;
          border-radius: 8px;
        " @sort-change="handleSortChange">
        <el-table-column prop="workContent" label="工作内容">
          <template #default="scope">
            <span>{{ (scope.row.workContent) }}</span>
          </template>
        </el-table-column>
        <el-table-column prop="priorityName" label="优先级">
          <template #default="scope">
            <Level :level="scope.row.priorityName" />
          </template>
        </el-table-column>
        <el-table-column prop="title" label="任务主题">
          <template #default="scope">
            <span class="clickable-topic" @click="handleTopicClick(scope.row)">{{ scope.row.title }}</span>
          </template>
        </el-table-column>
        <el-table-column prop="contacters" label="需求发起人">
          <template #default="scope">
            <span>{{
              scope.row.contacters?.length
              ? getAllName(scope.row.contacters)
              : "-"
              }}</span>
          </template>
        </el-table-column>
        <el-table-column prop="workers" label="承接人">
          <template #default="scope">
            <span>{{
              scope.row.workers?.length ? getAllName(scope.row.workers) : "-"
              }}</span>
          </template>
        </el-table-column>
        <el-table-column prop="predictDuration" label="预计工时" sortable="custom">
          <template #default="scope">
            <span>{{
              scope.row.predictDuration ? scope.row.predictDuration : "-"
              }}</span>
          </template>
        </el-table-column>
        <el-table-column prop="expectEndDate" label="期望完成时间" sortable="custom"></el-table-column>
        <el-table-column prop="statusName" label="任务状态">
          <template #default="scope">
            <TaskStatus :statusName="scope.row.statusName" />
          </template>
        </el-table-column>
        <el-table-column prop="closeDescriptionExt" label="关闭原因">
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
        <el-table-column fixed="right" prop="endDate" label="操作">
          <template #default="scope">
            <div class="flex op-btns">
              <el-button size="small"
                v-if="!scope.row.workers?.length && !scope.row.predictDuration && scope.row.statusName != '已关闭'"
                type="primary"
                :disabled="!isSuperAdminUser &&(!canExamineTask(scope.row) || scope.row.statusName == '已关闭')"
                @click="updateTaskFun(scope.row)">分配</el-button>
              <el-tag v-if="scope.row.workers?.length && scope.row.predictDuration" type="success" effect="light" round>
                已分配
              </el-tag>

              <el-button size="small" @click="closeTask(scope.row)" v-if="scope.row.statusName != '已关闭'"
                :disabled="!isSuperAdminUser && (scope.row.statusName != '待处理' || !(canCloseTask(scope.row)) || (scope.row.workers?.length && scope.row.predictDuration))">
                关闭
              </el-button>
            </div>
          </template>
        </el-table-column>
      </el-table>
    </el-card>
    <el-pagination class="pagination" v-model:current-page="currentPageNum" @current-change="changeCurrentPage"
      v-model:page-size="pageSize" :page-sizes="pageSizeArr" @size-change="handleSizeChange"
      layout="total, sizes, prev, pager, next, jumper" :total="allLength" />
    <el-dialog v-model="dialogFormVisible" :title="actionType == 'new' ? '添加新任务' : '修改任务'" width="800">
      <AddTask v-if="dialogFormVisible" @finish="getCurrentPage"
        @close="dialogFormVisible = false; getTaskUnassignedFun();" :actionType="actionType" :taskData="taskData"
        :examine="true" />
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
    <TaskDetailModal @refresh="getCurrentPage" @closeModal="taskDetailModal.isVisible = false;"
      v-if="taskDetailModal.isVisible" :taskDetail="taskDetailModal.taskDetail" :taskStatus="taskStatus">
    </TaskDetailModal>
    <CardDetail v-if="isShowCardDetail" @examine="updateTaskFun" @closeTask="closeTask"
      @close="isShowCardDetail = false;" :detailId="detailId" />
    <CloseTask v-if="closeModalShow" v-model:closeModalShow="closeModalShow" :closeData="closeData"
      @refresh="getCurrentPage" />
    <WorkerDetailModal :workersData="form.assignee" @refresh="workerDetailModalRefresh" ref="workerDetailModalRef" />
    <ExportTaskDialog v-if="exportDialogShow" @close="exportDialogClose" />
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
.el-tabs__item{
  position: relative;
}
.tab-label-inner{
  position: relative;
}
.mark-badge {
  background-color: red;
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
  margin-top: 20px;
  justify-content: center;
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

/* ===== 顶部 Tab 美化 ===== */
:deep(.el-tabs__header) {
  margin-bottom: 16px;
}

:deep(.el-tabs__nav-wrap::after) {
  height: 1px;
  background: var(--pure-border-color);
}

:deep(.el-tabs__item) {
  height: 42px;
  padding: 0 16px;
  font-size: 14px;
  font-weight: 600;
  color: #6b7280;

  &:hover,
  &.is-active {
    color: var(--el-color-primary);
  }
}

:deep(.el-tabs__active-bar) {
  height: 3px;
  border-radius: 2px;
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

.filter-actions-left {
  display: flex;
  gap: 10px;
}

.filter-actions-left .el-button + .el-button {
  margin-left: 0;
}

.op-btns {
  gap: 8px;
  align-items: center;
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
