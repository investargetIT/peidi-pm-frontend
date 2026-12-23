<script lang="ts" setup>
import dd from 'dingtalk-jsapi';
import { ref, computed, defineEmits } from 'vue';
import { extractEmplId } from './utils';
import { getEnum } from '../../api/pmApi';
import PersonPicker from './components/PersonPicker.vue';

interface Worker {
  userId: string,
  userName: string,
  identify: string,
  name?: string,
  emplId?: string
}
interface Props {
  workersData: Array<Worker>,
}
const props = defineProps<Props>()
// 父组件定义@refresh事件得到新的承接人数据
const emit = defineEmits(['refresh'])

const DINGTALK_CORP_ID = "dingfc722e531a4125b735c2f4657eb6378f";
// 非钉钉环境下无法调用钉钉通讯录选择器，仅保留外包承接人选择
const isDingTalk = navigator.userAgent.includes("DingTalk");
const dialogVisible = ref(false);

const workerExMap = ref([{
  id: '',
  name: ''
}]);

// #region 获取外部承接人列表
getEnum({
  type: "workerEx"
}).then((res: any) => {
  const { code, data } = res;
  if (code == 200) {
    workerExMap.value = data;
    workerExMap.value.map((item: any) => {
      item.id = item.value.split('&')[0];
      item.name = item.value.split('&')[1];
    });
    localStorage.setItem('workerExEnum', JSON.stringify(workerExMap.value));
  }
});
// #endregion

// 内部承接人列表
const workers = ref<Worker[]>([
  // {
  //   userId: '1',
  //   userName: 'n1',
  //   identify: 'worker'
  // }
]);
// 外部承接人列表
const workersEx = ref<Worker[]>([
  // {
  //   userId: '4',
  //   userName: 'w4',
  //   identify: 'worker_ex'
  // }
]);
// 外部承接人选中项
const workersExIds = ref<string[]>([]);

// #region 非钉钉环境：用佩蒂智创组织树选择内部承接人
const personPickerVisible = ref(false);
const pickerSelected = computed(() =>
  workers.value.map((w: any) => ({
    name: w.userName || w.name,
    emplId: w.emplId || w.userId
  }))
);
const openChoose = () => {
  if (isDingTalk) choosePerson();
  else personPickerVisible.value = true;
};
const onPickerConfirm = (users: any[]) => {
  workers.value = users.map(u => ({
    userId: u.emplId,
    userName: u.name,
    name: u.name,
    emplId: u.emplId,
    identify: "worker"
  }));
};
// #endregion

// #region 初始化源数据
const initWorkers = () => {
  if (!props.workersData) return;
  workers.value = props.workersData.filter(item => item.identify == 'worker');
  // 格式化内部承接人适配钉钉选择器
  workers.value.map((item: any) => {
    item.name = item.userName;
    item.emplId = item.userId;
  });
  workersEx.value = props.workersData.filter(item => item.identify == 'worker_ex');
  workersExIds.value = workersEx.value.map(item => item.userId);
}
// #endregion

// #region 选择内部承接人
const choosePerson = () => {
  try {
    const data_this = workers.value;

    dd.biz.contact.choose({
      multiple: true, //是否多选：true多选 false单选； 默认true
      users: extractEmplId(data_this), //默认选中的用户列表，员工userid；成功回调中应包含该信息
      corpId: DINGTALK_CORP_ID, //企业id
      max: 10, //人数限制，当multiple为true才生效，可选范围1-1500
      onSuccess: function (data: any) {
        console.log("data", data);
        /* data结构
         [{
           "name": "张三", //姓名
           "avatar": "http://g.alicdn.com/avatar/zhangsan.png" //头像图片url，可能为空
           "emplId": '0573', //员工userid
          }] */

        workers.value = data.map((item: any) => ({ ...item, userId: item.emplId, userName: item.name, identify: 'worker' }));
        console.log("data", data);

      },
      onFail: function (err: any) { }
    });
  } catch (error) {
    alert("dd error1: " + error);
  }
};
// #endregion

// #region 取消选择内部承接人
const deleteWorker = (index: number) => {
  workers.value.splice(index, 1);
};
// #endregion

// #region 确定后统一处理数据格式
const handleOk = () => {
  const result: Array<Worker> = [...workers.value];

  workersExIds.value.forEach((item: string) => {
    result.push({
      userId: item,
      userName: workerExMap.value.find((workerEx: any) => workerEx.id == item)?.name || '',
      identify: 'worker_ex',
      name: workerExMap.value.find((workerEx: any) => workerEx.id == item)?.name || '',
      emplId: item
    });
  })

  emit('refresh', result);
  dialogVisible.value = false;
}
// #endregion


const handleShow = () => {
  initWorkers();
  dialogVisible.value = true;
}
defineExpose({
  handleShow
});
</script>

<template>
  <el-dialog v-model="dialogVisible" title="承接人" width="500" :close-on-click-modal="false">
    <div class="worker-body">
      <el-divider content-position="left">内部承接人</el-divider>
      <div class="worker-tags">
        <el-tag v-for="(item, index) in workers" :key="item.userId" closable effect="light" @close="deleteWorker(index)">
          {{ item.userName }}
        </el-tag>
        <el-button class="worker-add" size="small" @click="openChoose()">+ 添加</el-button>
      </div>
      <el-divider content-position="left">外部承接人</el-divider>
      <el-select class="worker-ex-select" v-model="workersExIds" multiple placeholder="选择外部承接人">
        <el-option v-for="item in workerExMap" :key="item.id" :label="item.name" :value="item.id" />
      </el-select>
    </div>

    <template #footer>
      <div class="dialog-footer">
        <el-button @click="dialogVisible = false">取消</el-button>
        <el-button type="primary" @click="handleOk">
          确定
        </el-button>
      </div>
    </template>
  </el-dialog>
  <PersonPicker
    v-model="personPickerVisible"
    title="选择承接人"
    :selected="pickerSelected"
    @confirm="onPickerConfirm"
  />
</template>

<style scoped>
.worker-body {
  padding: 0 2px;
}

.worker-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
  margin-bottom: 8px;
}

.worker-tags .el-tag {
  color: #1f2329;
  background: var(--el-color-primary-light-9);
  border-color: var(--el-color-primary-light-7);
  border-radius: 999px;
}

.worker-add {
  color: var(--el-color-primary);
}

.worker-ex-select {
  width: 100%;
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
