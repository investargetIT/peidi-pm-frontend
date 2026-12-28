<template>
  <el-dialog v-model="jjj" class="relative task-detail-dialog" :before-close="close" :close-on-click-modal="false" width="1000px">
    <template #header>
      <div class="detail-dialog-header">
        <span class="detail-dialog-title">任务详情</span>
        <el-select v-if="taskData.statusId" class="detail-status"
          v-model="taskData.statusId" :disabled="!isSuperAdminUser && !canUpdateTaskStatus(taskData)" placeholder="任务状态">
          <el-option v-for="item in taskStatus" :disabled="!isSuperAdminUser && canChangeStatus(item)" :label="item.value"
            :value="item.id"></el-option>
        </el-select>
      </div>
    </template>
    <div v-loading="loading" element-loading-text="上传中。。。">
      <div class="task-detail-header">
        <Level :level="taskData.priorityName" />
        <span class="task-title">{{ taskData.title }}</span>
      </div>
      <div class="task-meta" v-if="taskData.contacters">
        <span class="meta-owner">
          负责人：<b>{{ leaderNamesFromWorkers(taskData.workerAds, userNameMap) || "-" }}</b>
        </span>
        <span class="meta-dot">·</span>
        <span>创建于 {{ dayjs(taskData.createdAt).format("YYYY/MM/DD") }}</span>
        <span class="meta-dot">·</span>
        <span>最近更新于 {{ dayjs(taskData.updateAt).format("YYYY/MM/DD") }}</span>
      </div>
      <div v-if="taskData.contacters" class="detail-info">
      <el-form :model="taskForm">
        <el-row :gutter="20">
          <el-col :span="12">
            <el-form-item label="对接人（原需求发起人）">
              <span>{{taskData.contacters.map(item => item.userName).join('、')}}</span>
            </el-form-item></el-col>

          <el-col :span="12">
            <el-form-item label="创建人">
              <span>{{ taskData.creator?.userName || "-" }}</span>
            </el-form-item></el-col>
        </el-row>
        <el-row :gutter="20">
          <el-col :span="24">
            <el-form-item label="承接人">
              <div class="person-field" :class="{ 'is-empty': !(taskData.workers || []).length }">
                <span
                  v-for="(item, index) in (taskData.workers || [])"
                  :key="item.userId || item.userName || index"
                  class="person-chip"
                >
                  <span class="person-chip-name">{{ item.name || item.userName }}</span>
                  <el-icon
                    v-if="canExamineTask(taskData) || isSuperAdminUser"
                    class="person-chip-close"
                    @click="deleteHoster(index)"
                  >
                    <Close />
                  </el-icon>
                </span>
                <span v-if="!(taskData.workers || []).length" class="person-placeholder">暂无承接人</span>
                <el-button
                  v-if="canExamineTask(taskData) || isSuperAdminUser"
                  class="person-add"
                  text
                  circle
                  @click="workerDetailModalRef && workerDetailModalRef.handleShow()"
                >
                  <el-icon><Plus /></el-icon>
                </el-button>
              </div>
            </el-form-item></el-col>
        </el-row>
        <el-row :gutter="20">
          <el-col :span="12">
            <el-form-item label="任务类型">
              <span>{{ taskData.taskTypeName.split('&')[0] }}</span>
            </el-form-item></el-col>

          <el-col :span="12">
            <el-form-item label="工作类型">
              <span>{{ extractInfo(taskData.workTypeName).name }}</span>
            </el-form-item></el-col>
        </el-row>
        <el-row :gutter="20">
          <el-col :span="12">
            <el-form-item label="预估工时">
              <el-input class=" !w-12 !text-center" type="number" v-model="taskData.predictDuration"
                :disabled="!canExamineTask(taskData) && !isSuperAdminUser"></el-input>
              <span class="duration-unit">小时</span>
            </el-form-item>
          </el-col>

          <el-col :span="12">
            <el-form-item label="交付时间">
              <el-date-picker class="!w-[200px] !text-center"
                :disabled-date="disabledDate"
                :disabled="!canExamineTask(taskData) && !updateExpectData(taskData) && !isSuperAdminUser"
                format="YYYY/MM/DD" value-format="YYYY-MM-DD" v-model="taskData.endTime" type="date"
                placeholder="选择交付时间" />
            </el-form-item>
          </el-col>
        </el-row>
        <el-row v-if="taskData.difficulty">
          <el-col :span="12">
            <el-form-item label="任务等级">
              <span>{{ taskData.difficulty }}</span>
            </el-form-item>
          </el-col>
        </el-row>


        <el-row>
          <el-col :span="24">
            <el-form-item label="任务描述">
              <el-input type="textarea" v-model="taskData.description"
                :disabled="!canExamineTask(taskData) && !isSuperAdminUser" autosize />
            </el-form-item>
          </el-col>
        </el-row>
      </el-form>
      </div>
      <el-tabs v-if="taskData.contacters" v-model="activeTab">
        <el-tab-pane label="工作记录" name="workRecord">
          <div class="panel-header">
            <span class="panel-tip">工作记录为独立记录，增 / 改 / 删即时生效（不随「保存修改」）</span>
            <el-button @click="openNewRecord()
            " :disabled="!isSuperAdminUser && !canAddTaskRecord(taskData)" type="primary">新增工作记录</el-button>
          </div>
          <el-table height="250" :data="workRecords" style="width: 100%">
            <el-table-column prop="content" label="工作内容"></el-table-column>
            <el-table-column label="工作时间范围" min-width="230">
              <template #default="scope">
                <div v-if="scope.row.startTime && scope.row.endTime" class="work-time">
                  <div class="work-time-line">
                    <span class="wt-tag">起</span>
                    <span>{{ scope.row.startTime }}</span>
                  </div>
                  <div class="work-time-line">
                    <span class="wt-tag wt-end">止</span>
                    <span>{{ scope.row.endTime }}</span>
                  </div>
                </div>
                <span v-else>{{ scope.row.timeRange || "-" }}</span>
              </template>
            </el-table-column>
            <el-table-column prop="workerName" label="承接人"></el-table-column>
            <el-table-column prop="createdAt" label="记录时间"></el-table-column>
            <el-table-column width="180px" label="操作" class="flex">
              <template class="flex" #default="scope">
                <div class="flex op-btns">
                  <el-button link type="primary" @click="editRecordDetail(scope.row)"
                    :disabled="!isSuperAdminUser && !canUpdateTaskRecord(taskData)" size="small">编辑</el-button>
                  <el-button link type="primary" @click="openRecordDetail(scope.row)"
                    :disabled="!isSuperAdminUser && !canUpdateTaskRecord(taskData)" size="small">详情</el-button>
                  <el-button link type="danger" @click="deleteTaskFun(scope.row)"
                    :disabled="!isSuperAdminUser && !canUpdateTaskRecord(taskData)" size="small">删除</el-button>
                </div>
              </template>
            </el-table-column>
          </el-table>
        </el-tab-pane>
        <el-tab-pane label="文件附件" name="fileAttachment">
          <!-- <el-upload
          v-model:file-list="taskData.attachments"
          class="upload-demo123"
          :action="postUrl"
          :data="{
            path: default_upload_url,
            create_parents: false
          }"
          :accept="'*'"
          :before-upload="beforeUpload"
          :on-success="uploadSuccess"
          :on-preview="
            val => {
              chaohuiDownload(val?.row?.name || val.name);
            }
          "
          :auto-upload="true"
          list-type="text"
        >
          <el-button type="primary">选择文件</el-button>
        </el-upload> -->
          <el-upload :before-remove="handleRemove" ref="uploadRef"
            :disabled="!isSuperAdminUser && taskData.statusName == '已完成'" v-model:file-list="taskData.attachments"
            class="upload-demo123 upload-demo w-full" :class="{
              'not-show-delete': taskData.statusName == '已完成'
            }" :action="postUrl" :on-error="handleError" :data="{
              path: default_upload_url,
              create_parents: false
            }" :with-credentials="false" :accept="'*'" :on-change="handleChange" :on-remove="removeFule"
            :before-upload="beforeUpload" :on-success="uploadSuccess" :auto-upload="false" :on-preview="val => {
              chaohuiDownload(val.realFileName || val?.row?.name || val.name);
            }
              " list-type="text">
            <div class="upload-trigger">
              <el-button class="upload-btn" :disabled="!isSuperAdminUser && taskData.statusName == '已完成'">选择文件</el-button>
            </div>
          </el-upload>
          <div class="upload-tip">点击附件名可下载；新上传的附件需点右下角「保存修改」才会关联到任务</div>
        </el-tab-pane>
        <el-tab-pane label="关联链接" name="relatedLink">
          <div class="panel-header">
            <el-button @click="newLinkModal = true" type="primary">新增链接</el-button>
          </div>

          <el-tag class="mr-4" type="primary" @click="() => {
            console.log('dddddd');
          }
          " v-for="item in taskData.links">{{ item }}</el-tag>
          <p class="text-center m-8" v-if="!taskData.links.length">
            暂无关联链接
          </p>
        </el-tab-pane>
      </el-tabs>
    </div>
    <template #footer>
      <div class="detail-footer">
        <span v-if="canEdit" class="footer-hint">
          <template v-if="isFullEditor">工时 / 交付时间 / 描述 / 状态 / 承接人 / 附件 / 链接 修改后，请点「保存修改」生效</template>
          <template v-else>状态 / 附件 / 链接 修改后，请点「保存修改」生效；工作记录增删改即时生效</template>
        </span>
        <div class="footer-btns">
          <el-button @click="close">关闭</el-button>
          <el-button v-if="canEdit" type="primary" :loading="saving" @click="saveTask">保存修改</el-button>
        </div>
      </div>
    </template>
  </el-dialog>
  <el-dialog v-model="showWorkRecord" width="520px" :close-on-click-modal="false" align-center
    :title="openType == 'new' ? '新增工作记录' : '编辑工作记录'">
    <div class="record-hint">工作记录为独立记录，点「提交」后即时保存生效，不随任务的「保存修改」。</div>
    <el-form :rules="taskRules" ref="formRef" :model="workRecordData" label-position="top" class="record-form">
      <el-form-item label="时间范围" prop="timeRange">
        <el-date-picker v-model="workRecordData.timeRange" type="datetimerange" start-placeholder="开始时间"
          end-placeholder="结束时间" format="YYYY-MM-DD HH:mm:ss" value-format="YYYY-MM-DD HH:mm:ss"
          date-format="YYYY/MM/DD" :default-time="Date.now()"
          time-format="HH:mm:ss" style="width: 100%" />
      </el-form-item>
      <el-form-item label="工作内容" prop="workText">
        <el-input v-model="workRecordData.workText" placeholder="请输入工作内容" />
      </el-form-item>
      <el-form-item label="补充描述" prop="suppleDescription">
        <el-input type="textarea" :rows="3" resize="vertical" v-model="workRecordData.suppleDescription"
          placeholder="补充说明（选填）" />
      </el-form-item>
    </el-form>
    <template #footer>
      <div class="record-footer">
        <el-button @click="showWorkRecord = false">取消</el-button>
        <el-button type="primary" @click="addWorkRecord">确定提交</el-button>
      </div>
    </template>
  </el-dialog>
  <el-dialog class="!rounded-[8px]" v-model="showRecordDetail" width="560px" title="工作记录详情" align-center>
    <el-descriptions :column="1" border class="record-detail-desc">
      <el-descriptions-item label="执行员工">{{ lineRecord.workerName || "-" }}</el-descriptions-item>
      <el-descriptions-item label="工作类型">{{ extractInfo(taskData.workTypeName).name }}</el-descriptions-item>
      <el-descriptions-item label="时间范围">{{ lineRecord.timeRange || "-" }}</el-descriptions-item>
      <el-descriptions-item label="记录时间">{{ lineRecord.createdAt || "-" }}</el-descriptions-item>
      <el-descriptions-item label="工作内容">{{ lineRecord.content || "-" }}</el-descriptions-item>
      <el-descriptions-item label="补充描述">{{ lineRecord.descriptionExt || "-" }}</el-descriptions-item>
    </el-descriptions>
  </el-dialog>
  <el-dialog v-model="newLinkModal" width="480px" :close-on-click-modal="false" align-center title="新增链接">
    <el-form label-position="top" class="link-form">
      <el-form-item label="链接地址">
        <el-input v-model="newLink" placeholder="请输入链接地址，例如 https://..." clearable>
          <template #prefix><el-icon><Link /></el-icon></template>
        </el-input>
      </el-form-item>
    </el-form>
    <template #footer>
      <div class="link-footer">
        <el-button @click="newLinkModal = false">取消</el-button>
        <el-button type="primary" @click="addNewLink">新增</el-button>
      </div>
    </template>
  </el-dialog>
  <WorkerDetailModal :workersData="taskData.workers" @refresh="workerDetailModalRefresh" ref="workerDetailModalRef" />
</template>

<script setup>
import { defineProps, ref, watch, computed, nextTick } from "vue";
import {
  ElDialog,
  ElCard,
  ElRow,
  ElCol,
  ElFormItem,
  ElTable,
  ElTableColumn,
  ElButton,
  dayjs,
  ElMessageBox
} from "element-plus";
import Level from "../../components/Common/level.vue";
import { useUserNameMap, leaderNamesFromWorkers } from "@/utils/userNameMap";
import { privortyMap } from "../common/common";
import {
  getTaskRecord,
  newTaskRecord,
  deleteTaskRecord,
  updateTaskRecord,
  getOneTask,
  updateTask
} from "../../api/pmApi";
import { message } from "@/utils/message";
import { extractInfo, extractEmplId, isExternalTask } from "./utils";
import * as dd from "dingtalk-jsapi";

import {
  testAllIPs,
  default_upload_url,
  chaohuiDownload
} from "../../utils/chaohuiapi_pro";
import {
  canUpdateTaskStatus,
  canAddTaskRecord,
  canUpdateTaskRecord,
  isSuperAdmin,
  canExamineTask,
  updateExpectData
} from "../../utils/permission";
import WorkerDetailModal from "./workerDetailModal.vue";
const postUrl = ref("");
const uploadRef = ref(null)
const handleRemove = (uploadFile, uploadFiles) => {
  const name = uploadFile?.name || uploadFile?.realFileName || "";
  return ElMessageBox.confirm(
    name ? `确认删除文件「${name}」吗？` : "确认删除该文件吗？",
    "删除附件",
    { type: "warning", confirmButtonText: "删除", cancelButtonText: "取消" }
  ).then(
    () => true,
    () => false
  )
}
const disabledDate = (time) => {
  if (taskData.value.expectEndDate) {
    return time.getTime() > new Date(taskData.value.expectEndDate).getTime();
  }
  return false;
}
const deleteHoster = index => {
  // 如果有审核权限或者是超级管理员，那么可以删除
  if (!(canExamineTask(taskData.value) || isSuperAdminUser.value)) return;
  const item = taskData.value.workers[index];
  const name = item?.userName || item?.name || "";
  ElMessageBox.confirm(
    name ? `确定移除承接人「${name}」吗？` : "确定移除该承接人吗？",
    "移除确认",
    { type: "warning", confirmButtonText: "移除", cancelButtonText: "取消" }
  )
    .then(() => {
      taskData.value.workers.splice(index, 1);
    })
    .catch(() => {});
};
const DINGTALK_CORP_ID = "dingfc722e531a4125b735c2f4657eb6378f";
const updatePredictDuration = () => {
  if (!taskData.value.predictDuration || taskData.value.predictDuration <= 0) {
    message('预估工时不能为空或小于等于0', {
      type: 'warning',
    });
    return;
  }
  updateTaskInfo();
};
const updateEndTime = () => {
  updateTaskInfo();
};
const choosePerson = type => {
  let data_this =
    type == "contacter" ? taskData.value.creator
      : taskData.value.workers;
  // let test = [{ "avatar": "", "name": "台江鹏", "emplId": "474805081221550528" }];
  // if (type == 'contacter') {
  //   form.value.requester = (test)
  // }
  // if (type == 'worker') {
  //   form.value.assignee = (test)
  // }
  // return
  console.log("data_this", data_this);
  dd.biz.contact.choose({
    multiple: true, //是否多选：true多选 false单选； 默认true
    users: extractEmplId(data_this), //默认选中的用户列表，员工userid；成功回调中应包含该信息
    corpId: DINGTALK_CORP_ID, //企业id
    max: 10, //人数限制，当multiple为true才生效，可选范围1-1500
    onSuccess: function (data) {
      console.log("data", data, type);
      if (type == "contacter") {
        form.value.requester = data;
      }
      if (type == "workers") {
        console.log('hhhhhh');
        taskData.value.workers = JSON.parse(JSON.stringify(data));
      }
      // alert("dd successs: " + JSON.stringify(data));
    },
    onFail: function (err) { }
  });
};
const isSuperAdminUser = ref(false);
isSuperAdmin()
  .then(res => {
    isSuperAdminUser.value = res;
  })
const handleChange = (file) => {
  console.log('hhhhhh', JSON.stringify(file));
  if (file.response) {
    return
  }
  const { name, type, size, lastModified } = file;
  const dotIndex = file.name.lastIndexOf('.');
  const fileNameWithoutExtension = file.name.slice(0, dotIndex);
  const fileExtension = file.name.slice(dotIndex);
  let fileName = `${fileNameWithoutExtension}_${Date.now()}${fileExtension}` // 如果可以上传多个文件，这里需要用fileList.forEach()处理
  let f = new File([file.raw], fileName, {
    type: type,
    lastModified: lastModified
  });
  f.uid = file.uid; // new File 没有uid属性，会导致组件底层报错，这里手动加上
  file.raw = f;  // 用f替换file的数据
  uploadRef.value.submit();
  loading.value = true;
  console.log(file.raw)
}

const canChangeStatus = (item) => {
  // 以「已保存的状态」为基准判断可选范围：
  // 若直接用 taskData.statusId，用户把状态选成"已完成"后，选项会立刻互相锁死，
  // 未保存就再也改不回其他状态，只能关掉弹窗重来。
  const baseStatusId = taskDataBackup.value?.statusId ?? taskData.value.statusId;
  // 业务确认：负责人可把「待处理」直接改为「进行中」
  // （进行中 id=20 < 待处理 id=21，会被下面按 id 大小判“回退”的逻辑误拦，这里单独放行）
  if (
    baseStatusId === 21 &&
    item.value === '进行中' &&
    canExamineTask(taskData.value)
  ) {
    return false;
  }
  if (item.id < baseStatusId) {
    // 通常状态不能回退
    // 退回修改-> 已关闭
    const canReturnRevisionEdit = baseStatusId === 90 && item.value === '已关闭';
    // 待审核-> 已完成/已关闭
    const canPendingReviewEdit = baseStatusId === 91 && (['已完成', '已关闭'].includes(item.value));
    if (canReturnRevisionEdit || canPendingReviewEdit) return false;
    return true;
  }
  if (item.id > baseStatusId && [90, 22].includes(baseStatusId)) {
    // 退回修改时，不能选择待审核
    // 已完成时，均不能修改
    return true;
  }
  if (item.value == '已关闭') {
    return true;
  }
  // 如果是待处理，那么可以修改为任何状态
  if (item.value == '待处理') {
    return false;
  }
}
testAllIPs().then(res => {
  if (res.sid) {
    postUrl.value = res.postUrl;
  }
});

const handleError = () => {
  message("上传失败", { type: "error" });
  loading.value = false;
}
const jjj = ref(true);
const formRef = ref(null);
const showWorkRecord = ref(false);
const newLink = ref("");
const openType = ref("new");
let ddUserInfo = localStorage.getItem("ddUserInfo");
if (ddUserInfo) {
  ddUserInfo = JSON.parse(ddUserInfo);
}
const showRecordDetail = ref(false);
const lineRecord = ref({});
const newLinkModal = ref(false);
// 新增链接仅本地变更，点「保存修改」时统一提交
const addNewLink = () => {
  if (!newLink.value) return;
  taskData.value.links.push(newLink.value);
  newLink.value = "";
  newLinkModal.value = false;
};
let isUpdateingData = {};

const loading = ref(false);
const beforeUpload = () => {
  loading.value = true;
  return true;
};

const removeFule = () => {
  // 附件删除仅本地变更，点「保存修改」时统一提交
}

const uploadSuccess = res => {
  loading.value = false;
  taskData.value.attachments.map(item => {
    item.realFileName = item.raw.name;
  })
};

const getFileName = arr => {
  let names = [];
  (arr || []).map(item => {
    // 上传未完成/失败时 item.response 可能为空，不能直接取 .success
    const name = item?.raw?.name || item?.name;
    if (!name) return;
    if (item?.response?.success) {
      names.push(name);
    }
    if (!item?.response?.success && item?.response?.error?.code == 414) {
      names.push(name);
    }
  });
  return names;
};
// 附件是否还有“没传完 / 传失败”的
const hasUnavailableAttachment = arr =>
  (arr || []).some(
    item => !(item?.response?.success || item?.response?.error?.code == 414)
  );

const { taskDetail } = defineProps({
  isVisible: {
    type: Boolean,
    required: true
  },
  taskDetail: {
    type: Object,
    required: true
  },
  taskStatus: {
    type: String
  }
});

const taskData = ref({});
const userNameMap = useUserNameMap();
const taskDataBackup = ref({});

// 未保存变更跟踪：数据加载完成后，任何改动标记 dirty；保存成功后清除
const ready = ref(false);
const dirty = ref(false);
const canEdit = computed(() => {
  const d = taskData.value;
  if (!d?.contacters) return false;
  // 承接人（员工）可以改状态 / 附件 / 链接，同样需要「保存修改」按钮；
  // 否则员工改了状态却没有入口落库
  return !!(
    canExamineTask(d) ||
    isSuperAdminUser.value ||
    updateExpectData(d) ||
    canUpdateTaskStatus(d)
  );
});
// 是否可以编辑工时/交付时间/描述等"负责人级"字段（用于底部提示文案区分）
const isFullEditor = computed(() => {
  const d = taskData.value;
  if (!d?.contacters) return false;
  return !!(canExamineTask(d) || isSuperAdminUser.value || updateExpectData(d));
});
watch(
  taskData,
  () => {
    if (ready.value) dirty.value = true;
  },
  { deep: true }
);
const workRecords = ref([]);
const activeTab = ref("workRecord");
const emit = defineEmits(["closeModal", "refresh"]);

const getTaskRecordFun = () => {
  getTaskRecord({
    taskId: taskDetail.id
  }).then(res => {
    console.log("res", res);
    const { code, data } = res;
    if (code == 200) {
      workRecords.value = data;
      workRecords.value.map(item => {
        item.timeRange = item.startTime + "至" + item.endTime;
      });
    }
  });
};

const getOneTaskFun = () => {
  getOneTask({
    id: taskDetail.id
  }).then(res => {
    const { code, data } = res;
    if (code == 200) {
      let newArr = [];
      if (data.attachments) {
        data.attachments.map(item => {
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
      taskDataBackup.value = JSON.parse(JSON.stringify(data));
      nextTick(() => {
        ready.value = true;
        dirty.value = false;
      });
    }
  });
};

const handleModify = row => {
  console.log("修改工作记录：", row);
};
const handleDetail = row => {
  console.log("查看工作记录详细：", row);
};
const handleDelete = row => {
  console.log("删除工作记录：", row);
};
// 定义数据
const dialogVisible = ref(false);
const priority = ref("低");
const taskName = ref("某科技公司任务");
const taskId = ref("T1485");
const createdAt = ref("2024-12-11");
const updatedAt = ref("23小时前");
const taskForm = ref({
  requester: "冶东",
  assignee: "欧阳产品",
  taskType: "需求",
  estimatedHours: 10
});

const saving = ref(false);
const saveTask = () => {
  // 只有能编辑工时的角色（负责人/超管）才校验工时；
  // 普通员工工时输入框是禁用的，不能因为历史数据为空而卡住保存
  if (canExamineTask(taskData.value) || isSuperAdminUser.value) {
    if (
      taskData.value.predictDuration !== null &&
      (!taskData.value.predictDuration || taskData.value.predictDuration <= 0)
    ) {
      message("预估工时不能为空或小于等于0", { type: "warning" });
      return;
    }
  }
  if (hasUnavailableAttachment(taskData.value.attachments)) {
    message("附件还没上传完成或上传失败，请稍后再提交或先删除失败的附件", {
      type: "warning"
    });
    return;
  }
  saving.value = true;
  updateTaskInfo();
};

const updateTaskInfo = val => {
  if (val == "newlink") {
    taskData.value.links.push(newLink.value);
  }
  

  // 检查 workerIds 是否有变化
  const currentWorkerIds = taskData.value?.workers?.map(item => item?.emplId || item?.userId)?.sort()?.join(',');
  const backupWorkerIds = taskDataBackup.value?.workers?.map(item => item?.emplId || item?.userId)?.sort()?.join(',');
  const isWorkerIdsChanged = currentWorkerIds !== backupWorkerIds;
 

  const sendConfig = {
    ...taskData.value,
    attachments: getFileName(taskData.value.attachments),
    workerIds: taskData.value.workers.map(item => {
      return {
        ...item,
        userName: item.name || item.userName,
        userId: item.emplId || item.userId,
        identify: isExternalTask(item.userId) ? 'worker_ex' : 'worker'
      };
    }),
    updateUser: { userName: ddUserInfo.name, userId: ddUserInfo.userid },
  };
  // 当承接人发生变动时，传递isExamine=true
  if(isWorkerIdsChanged){
    sendConfig.isExamine = true;
  }


  updateTask(sendConfig).then(res => {
    const { code } = res;
    if (code == 200) {
      message("修改任务信息成功", { type: "success" });
      newLinkModal.value = false;
      newLink.value = "";
      // 更新成功后更新备份数据
      taskDataBackup.value = JSON.parse(JSON.stringify(taskData.value));
      dirty.value = false;
      emit("refresh");
    } else {
      if (val == "newlink") {
        taskData.value.links.pop();
      }
    }
  }).finally(() => {
    saving.value = false;
  });
};

const editRecordDetail = val => {
  openType.value = "edit";
  isUpdateingData = val;
  showWorkRecord.value = true;
  workRecordData.value.timeRange = [val.startTime, val.endTime];
  workRecordData.value.workText = val.content;
  workRecordData.value.suppleDescription = val.descriptionExt;
};
const openRecordDetail = val => {
  console.log("val", val);
  showRecordDetail.value = true;
  lineRecord.value = val;
};
const escapeHtml = s =>
  String(s ?? "").replace(
    /[&<>"']/g,
    c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]
  );

const deleteTaskFun = val => {
  const rawContent = val?.content || "";
  const content = rawContent.slice(0, 60) + (rawContent.length > 60 ? "…" : "");
  const range = val?.timeRange || "";
  ElMessageBox.confirm(
    `确定删除这条工作记录吗？<br/><br/>` +
      `<div>内容：${escapeHtml(content)}</div>` +
      `<div>时间：${escapeHtml(range)}</div><br/>` +
      `<div style="color:#f56c6c;font-weight:600;">⚠️ 删除即时生效，且不可恢复。</div>`,
    "删除确认",
    {
      type: "warning",
      confirmButtonText: "删除",
      cancelButtonText: "取消",
      dangerouslyUseHTMLString: true
    }
  )
    .then(() => {
      deleteTaskRecord({
        id: val.id
      }).then(res => {
        const { code } = res;
        if (code == 200) {
          message("删除工作记录成功", { type: "success" });
          getTaskRecordFun();
        }
      });
    })
    .catch(() => {});
};
const workRecordData = ref({
  timeRange: "",
  workText: "",
  suppleDescription: ""
});
// 新增工作记录：时间默认当天 09:00 - 18:00
const openNewRecord = () => {
  openType.value = "new";
  const today = dayjs();
  workRecordData.value.timeRange = [
    today.hour(9).minute(0).second(0).format("YYYY-MM-DD HH:mm:ss"),
    today.hour(18).minute(0).second(0).format("YYYY-MM-DD HH:mm:ss")
  ];
  workRecordData.value.workText = "";
  workRecordData.value.suppleDescription = "";
  showWorkRecord.value = true;
};

const taskRules = {
  timeRange: [{ required: true, message: "选择时间范围", trigger: "blur" }],
  workText: [{ required: true, message: "输入工作内容", trigger: "blur" }],
  suppleDescription: [
    { required: false, message: "输入任务类型", trigger: "blur" }
  ]
};
const close = () => {
  const done = () => emit("closeModal");
  if (!dirty.value) {
    done();
    return;
  }
  ElMessageBox.confirm(
    "有未保存的修改，确定关闭吗？未保存的修改将丢失。",
    "未保存提醒",
    {
      type: "warning",
      confirmButtonText: "放弃修改并关闭",
      cancelButtonText: "继续编辑"
    }
  )
    .then(() => {
      dirty.value = false;
      done();
    })
    .catch(() => {});
};
const updateWorkRecordFun = () => {
  updateTaskRecord({
    content: workRecordData.value.workText,
    descriptionExt: workRecordData.value.suppleDescription,
    endTime: workRecordData.value.timeRange[1],
    startTime: workRecordData.value.timeRange[0],
    taskId: isUpdateingData.taskId,
    id: isUpdateingData.id,
    worker: {
      userName: isUpdateingData.workerName,
      userId: isUpdateingData.workerId
    }
  }).then(res => {
    const { code, data } = res;
    if (code == 200) {
      message("修改任务记录成功", { type: "success" });
      showWorkRecord.value = false;
      workRecordData.value.suppleDescription = "";
      workRecordData.value.timeRange = "";
      workRecordData.value.workText = "";
      getTaskRecordFun();
      emit("refresh");
    }
  });
};
const addWorkRecord = async () => {
  if (!formRef.value) {
    return;
  }
  await formRef.value.validate((valid, fields) => {
    if (!valid) return;
    ElMessageBox.confirm("确定提交这条工作记录吗？", "提交确认", {
      type: "info",
      confirmButtonText: "提交",
      cancelButtonText: "取消"
    })
      .then(() => {
        if (openType.value == "edit") {
          updateWorkRecordFun();
          return;
        }
        newTaskRecord({
          content: workRecordData.value.workText,
          descriptionExt: workRecordData.value.suppleDescription,
          endTime: workRecordData.value.timeRange[1],
          startTime: workRecordData.value.timeRange[0],
          taskId: taskDetail.id,
          worker: { userName: ddUserInfo.name, userId: ddUserInfo.userid }
        }).then(res => {
          const { code, data } = res;
          if (code == 200) {
            message("添加任务记录成功", { type: "success" });
            showWorkRecord.value = false;
            workRecordData.value.suppleDescription = "";
            workRecordData.value.timeRange = "";
            workRecordData.value.workText = "";
            getTaskRecordFun();
          }
        });
      })
      .catch(() => {});
  });
};

getOneTaskFun();
getTaskRecordFun();

const workerDetailModalRef = ref(null);
const workerDetailModalRefresh = (data) => {
  console.log('workerDetailModalRefresh', data);
  taskData.value.workers = data;
}
</script>
<style scoped>
/* ===== 弹窗头部 ===== */
.detail-dialog-header {
  display: flex;
  align-items: center;
  justify-content: space-between;

  .detail-dialog-title {
    font-size: 16px;
    font-weight: 700;
    color: #1f2329;
  }

  .detail-status {
    width: 160px;
  }
}

/* ===== 标题与元信息 ===== */
.task-detail-header {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  align-items: center;
  margin-bottom: 6px;

  .task-title {
    font-size: 20px;
    font-weight: 700;
    color: #1f2329;
  }
}

.task-created-updated {
  font-size: 12px;
  color: #9aa0a6;
}

.task-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  align-items: center;
  margin-bottom: 14px;
  font-size: 12px;
  color: #9aa0a6;

  .meta-dot {
    color: #d0d3d9;
  }

  .meta-owner {
    color: #8a919f;

    b {
      font-weight: 600;
      color: #1f2329;
    }
  }
}

.duration-unit {
  margin-left: 6px;
  font-size: 12px;
  color: #9aa0a6;
}

/* 详情字段区：浅色分区，标签弱化、内容加重，增强辨识度 */
.detail-info {
  padding: 16px 16px 2px;
  margin-bottom: 18px;
  background: #f7f9fc;
  border: 1px solid var(--pure-border-color);
  border-radius: 10px;
}

:deep(.el-form-item) {
  margin-bottom: 14px;
}

:deep(.el-form-item__label) {
  font-weight: 500;
  color: #909399;
}

:deep(.el-form-item__content) {
  font-weight: 500;
  color: #1f2329;
}

/* 文件附件：选择文件触发区铺满，配合 .upload-trigger 让按钮靠右 */
:deep(.upload-demo .el-upload) {
  display: block;
  width: 100%;
}

.upload-tip {
  margin-top: 8px;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}

/* 承接人人员控件 */
.person-field {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
  width: 100%;
  min-height: 32px;
  padding: 4px 8px;
  background: #fff;
  border: 1px solid var(--el-border-color);
  border-radius: 8px;
}

.person-chip {
  display: inline-flex;
  gap: 4px;
  align-items: center;
  padding: 1px 8px;
  font-size: 13px;
  color: #1f2329;
  background: var(--el-color-primary-light-9);
  border: 1px solid var(--el-color-primary-light-7);
  border-radius: 999px;
}

.person-chip-name {
  max-width: 120px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.person-chip-close {
  color: #909399;
  cursor: pointer;

  &:hover {
    color: var(--el-color-danger);
  }
}

.person-placeholder {
  font-size: 13px;
  color: var(--el-text-color-placeholder);
}

.person-add {
  margin-left: auto;
  color: var(--el-color-primary);
}

/* 新增工作记录 / 新增链接 弹窗 */
.record-footer,
.link-footer {
  display: flex;
  gap: 12px;
  justify-content: flex-end;
}

.record-footer .el-button + .el-button,
.link-footer .el-button + .el-button {
  margin-left: 0;
}

.record-form :deep(.el-form-item),
.link-form :deep(.el-form-item) {
  margin-bottom: 16px;
}

.record-form :deep(.el-form-item__label),
.link-form :deep(.el-form-item__label) {
  font-weight: 600;
  color: #1f2329;
}

.record-detail-desc :deep(.el-descriptions__label) {
  width: 96px;
  font-size: 14px;
  font-weight: 600;
  color: #606266;
  background: #f7f9fc;
}

.record-detail-desc :deep(.el-descriptions__content) {
  font-size: 14px;
  color: #1f2329;
}

.record-detail-desc :deep(.el-descriptions__cell) {
  padding: 12px 14px;
}

/* 工作时间范围展示 */
.work-time {
  display: flex;
  flex-direction: column;
  gap: 2px;
  font-size: 12px;
}

.work-time-line {
  display: flex;
  gap: 6px;
  align-items: center;
  white-space: nowrap;
}

.wt-tag {
  flex: none;
  padding: 0 5px;
  font-size: 11px;
  line-height: 16px;
  color: var(--el-color-primary);
  background: var(--el-color-primary-light-9);
  border-radius: 4px;
}

.wt-end {
  color: #8a919f;
  background: #f2f3f5;
}

/* ===== 详情内 Tab 胶囊化 ===== */
:deep(.el-tabs__header) {
  margin-bottom: 16px;
}

:deep(.el-tabs__nav-wrap::after) {
  display: none;
}

:deep(.el-tabs__active-bar) {
  display: none;
}

:deep(.el-tabs__item) {
  height: 34px;
  margin-right: 8px;
  padding: 0 16px !important;
  font-size: 14px;
  font-weight: 600;
  line-height: 34px;
  color: #6b7280;
  border-radius: 8px;
  transition:
    color 0.2s ease,
    background-color 0.2s ease;

  &:hover {
    color: var(--el-color-primary);
    background: var(--el-color-primary-light-9);
  }

  &.is-active {
    color: #fff !important;
    background: var(--el-color-primary);
  }
}

/* ===== 工作记录表格 ===== */
:deep(.el-table) {
  --el-table-header-bg-color: #f7f9fc;
  --el-table-header-text-color: #1f2329;
  --el-table-row-hover-bg-color: var(--el-color-primary-light-9);

  border-radius: 10px;
}

:deep(.el-table th.el-table__cell) {
  font-weight: 600;
  background: #f7f9fc;
}

.op-btns {
  gap: 8px;
  align-items: center;
}

.op-btns .el-button + .el-button {
  margin-left: 0;
}

.task-record-button {
  margin-top: 12px;
  text-align: right;
}

/* ===== Tab 顶部操作区（三个 Tab 统一位置） ===== */
.panel-header {
  display: flex;
  justify-content: flex-end;
  margin-bottom: 10px;
}

.panel-tip {
  margin-right: auto;
  font-size: 12px;
  font-weight: 500;
  color: var(--el-color-primary);
}

.record-hint {
  padding: 8px 12px;
  margin-bottom: 12px;
  font-size: 12px;
  font-weight: 500;
  line-height: 1.5;
  color: var(--el-color-primary);
  background: var(--el-color-primary-light-9);
  border: 1px solid var(--el-color-primary-light-7);
  border-radius: 8px;
}

.upload-trigger {
  display: flex;
  justify-content: flex-end;
  width: 100%;
}

/* ===== 底部按钮 ===== */
.detail-footer {
  display: flex;
  gap: 12px;
  align-items: center;
  justify-content: space-between;
}

.footer-hint {
  font-size: 12px;
  line-height: 1.4;
  color: #9aa0a6;
}

.footer-btns {
  display: flex;
  flex: none;
  gap: 10px;
  margin-left: auto;
}

.footer-btns .el-button + .el-button {
  margin-left: 0;
}

/* ===== 附件上传按钮 ===== */
.upload-btn {
  color: var(--el-color-primary);
  border: 1px dashed var(--el-color-primary-light-5);
  border-radius: 8px;

  &:hover {
    color: var(--el-color-primary);
    background: var(--el-color-primary-light-9);
    border-color: var(--el-color-primary);
  }
}

.helpers {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  padding-left: 4px;
  transform: translateY(-2px);
}

.help-item {
  display: inline-flex;
  gap: 4px;
  align-items: center;
  padding: 1px 10px;
  margin: 0;
  font-size: 13px;
  color: #1f2329;
  cursor: default;
  background: var(--el-color-primary-light-9);
  border: 1px solid var(--el-color-primary-light-7);
  border-radius: 999px;
}

.help-item .el-icon {
  color: #909399;
  cursor: pointer;
}
</style>
<style>
.task-detail-header {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  align-items: center;
  margin-bottom: 8px;
}

.task-id {
  margin-left: 10px;
}

.task-created-updated {
  margin-left: 10px;
}

.task-record-section {
  margin-top: 10px;
}

.task-record-button {
  margin-top: 10px;
  text-align: right;
}

.dialog-footer {
  display: flex;
  justify-content: flex-end;
}

.title {
  font-size: 18px;
  font-weight: 600;
}

.upload-demo123 {
  width: 100%;
}
.helpers {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  padding-left: 4px;
  margin-top: 4px;
}

.help-item {
  display: inline-flex;
  gap: 4px;
  align-items: center;
  padding: 1px 10px;
  margin: 0;
  font-size: 13px;
  color: #1f2329;
  cursor: default;
  background: var(--el-color-primary-light-9);
  border: 1px solid var(--el-color-primary-light-7);
  border-radius: 999px;
}

.help-item .el-icon {
  color: #909399;
  cursor: pointer;
}
</style>
<style>
.not-show-delete {
  .el-icon--close {
    display: none !important;
  }

  .el-icon--close-tip {
    display: none !important;
  }
}
</style>
