<script setup lang="ts">
import { ref, watch, computed, nextTick } from "vue";
import * as dd from "dingtalk-jsapi";
import { initDingH5RemoteDebug } from "dingtalk-h5-remote-debug";
import cardDetail from "./cardDetail.vue";
import {
  omsGetShops,
  newTask,
  getEnum,
  getPriorty,
  updateTask,
  getTaskTypeApi
} from "../../api/pmApi";
import { getDeptInfo } from "../../api/upload";
import { removeDuplicates, extractEmplId, extractInfo , splitTaskType, sortTaskTypeOptions, sortWorkTypeOptions, isPrimaryTaskType, isPublicWorkType, isDesignWorkTypeItem, workTypeDotColor } from "./utils";
import { jsonp } from "vue-jsonp";
import {
  testAllIPs,
  default_upload_url,
  chaohuiDownload
} from "../../utils/chaohuiapi_pro";
import Axios from "axios";
import { message } from "@/utils/message";
import { ElLoading, ElMessageBox } from "element-plus";
import WorkerDetailModal from "./workerDetailModal.vue";
import PersonPicker from "./components/PersonPicker.vue";
import { getUserPage } from "@/api/ui";
import DefaultAvatar from "@/assets/user.jpg";
import { useUserNameMap, useUserAvatarMap, leaderNamesFromWorkers } from "@/utils/userNameMap";
import {
  CircleCheckFilled,
  Plus,
  Download,
  Link,
  InfoFilled
} from "@element-plus/icons-vue";
import UploadIcon from "@iconify-icons/ri/upload-2-line";

const isDesignWorkType = computed(() =>
  isDesignWorkTypeItem(
    workTypeMap.value.find(item => item.id === newTaskData.value.workTypeId)
  )
);
// 任务类型分组：常用 / 其他
const taskTypeGroups = computed(() => {
  const primary: any[] = [];
  const others: any[] = [];
  taskTypeMap.value.forEach(item => {
    (isPrimaryTaskType(item.value) ? primary : others).push(item);
  });
  return [
    { label: "常用任务类型", options: primary },
    { label: "其他任务类型", options: others }
  ].filter(g => g.options.length);
});
// 工作类型分组：公共类型 / 设计部 / 其他部门类型
const workTypeGroups = computed(() => {
  const pub: any[] = [];
  const design: any[] = [];
  const others: any[] = [];
  workTypeMap.value.forEach(item => {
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
const workContentMap = ref([])
const handleRemove = (uploadFile, uploadFiles) => {
  const name =
    uploadFile?.name || uploadFile?.realFileName || uploadFile?.row?.name || "";
  return ElMessageBox.confirm(
    name ? `确认删除文件「${name}」吗？` : "确认删除该文件吗？",
    "删除附件",
    {
      type: "warning",
      confirmButtonText: "删除",
      cancelButtonText: "取消"
    }
  ).then(
    () => true,
    () => false
  )
}
getTaskTypeApi({})
.then(res => {
  const { code, data } = res;
  if (code == 200) {
    data.map(item => {
      if (item.level == 1) {
        workTypeMap.value.push(JSON.parse(JSON.stringify(item)))
      }
      if (item.level == 2) {
        workContentMap.value.push(JSON.parse(JSON.stringify(item)))
      }
    })
    // 公共类型（蓝点）放最上面，其余保持后端原顺序
    workTypeMap.value = sortWorkTypeOptions(workTypeMap.value);
    console.log('workTypeMap.value', workTypeMap.value);
    console.log('workContentMap.value', workContentMap.value);
    if (isEdit || isMy) {
      newTaskData.value = {
        ...newTaskData.value,
        ...taskData
      };
      newTaskData.value.attachments = newTaskData.value.attachments
        ? newTaskData.value.attachments
        : [];
      let newArr:any = [];
      if (newTaskData.value.attachments) {
        newTaskData.value.attachments.map(item => {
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
          }else{
            newArr.push({
              ...item
            })
          }
        });
      }
      newTaskData.value.attachments = JSON.parse(JSON.stringify(newArr));
      console.log('newTaskData.value.attachments', newTaskData.value);
      
      newTaskData.value.contacters.map(item => {
        item.name = item.userName;
        item.emplId = item.userId;
      });
      newTaskData.value.workers.map(item => {
        item.name = item.userName;
        item.emplId = item.userId;
      });
      newTaskData.value.taskTheme = taskData.title;
      // 判断当前workTypeId level1 or level2
      const isLevel1 = workTypeMap.value.find(item => item.id == newTaskData.value.workTypeId)
      const isLevel2 = workContentMap.value.find(item => item.id == newTaskData.value.workTypeId)
      console.log('isLevel1', isLevel1, 'isLevel2', isLevel2);
      
      if (isLevel1) {
        newTaskData.value.workTypeId = Number(newTaskData.value.workTypeId)
        workTypeChange(true);
      }
      if (isLevel2) {
        newTaskData.value.workContentId = Number(newTaskData.value.workTypeId);
        newTaskData.value.workTypeId = workTypeMap.value.find(item => item.level1 == isLevel2.level1).id
        workTypeChange(true);
      }
      console.log('newTaskData.value', newTaskData.value);
      // 数据回填后清一次校验，避免打开修改任务就出现"任务等级"等必填警告
      nextTick(() => formRef.value?.clearValidate());
    }

    // 新增模式：尝试恢复无感暂存
    if (isNew && autoSaveKey) {
      try {
        const raw = localStorage.getItem(getDraftKey());
        if (raw) {
          const draft = JSON.parse(raw);
          newTaskData.value = {
            ...newTaskDataDefault,
            ...draft,
            contacters: draft.contacters?.length
              ? draft.contacters
              : newTaskData.value.contacters
          };
          const isLevel1 = workTypeMap.value.find(i => i.id == draft.workTypeId);
          const isLevel2 = workContentMap.value.find(i => i.id == draft.workTypeId);
          if (isLevel1) {
            newTaskData.value.workTypeId = Number(draft.workTypeId);
            workTypeChange(true);
          }
          if (isLevel2) {
            newTaskData.value.workContentId = Number(draft.workTypeId);
            newTaskData.value.workTypeId = workTypeMap.value.find(i => i.level1 == isLevel2.level1).id;
            workTypeChange(true);
          }
          // 恢复草稿后重新计算模板文件，避免刷新后模板消失
          if (newTaskData.value.workContentId) {
            workContentChange();
          }
          message("已恢复上次未提交的内容", { type: "success" });
        }
      } catch (e) {
        console.error("恢复草稿失败", e);
      }
    }
  }
})



const DINGTALK_CORP_ID = "dingfc722e531a4125b735c2f4657eb6378f";
defineOptions({
  name: "addTask"
});
const emit = defineEmits(["close", "finish"]);
const { actionType, taskData, examine, autoSaveKey, showTitle } = defineProps(["actionType", "taskData", "examine", "autoSaveKey", "showTitle"]);
// 草稿按用户隔离：换账号后不能复用上一个人的草稿（否则需求发起人/承接人对不上）
const getDraftKey = () => {
  if (!autoSaveKey) return autoSaveKey;
  try {
    const dd = JSON.parse(localStorage.getItem("ddUserInfo") || "{}");
    const uid = dd?.userid || "anonymous";
    return `${autoSaveKey}_${uid}`;
  } catch {
    return autoSaveKey;
  }
};
let ddUserInfo = localStorage.getItem("ddUserInfo");
if (ddUserInfo) {
  ddUserInfo = JSON.parse(ddUserInfo);
  const { dept_id_list } = ddUserInfo;
  if (dept_id_list[0]) {
    const loadingInstance1 = ElLoading.service({
      fullscreen: true,
      text: "获取业务单元中..."
    });
      getDeptInfo(dept_id_list[0])
        .then(res => {
          const { code, data } = res;
          if (code == 200) {
            const { name } = data;
            newTaskData.value.businessUnit = name;
          }
        })
        .finally(() => {
          loadingInstance1.close();
        });
  }else{
    message("获取部门信息失败，请在钉钉应用中打开", { type: "error" });
  }
}else{
  message("localStorage 获取信息失败", { type: "error" });
}
const isNew = actionType == "new";
const isEdit = actionType == "edit"
const isMy = actionType == 'my';
const userNameMap = useUserNameMap();
const avatarMap = useUserAvatarMap();
// 人员头像：优先自身 avatar，否则按 dingId 从员工映射取，再退默认头像
const personAvatar = (item: any) =>
  item?.avatar ||
  avatarMap.value.get(String(item?.emplId || item?.userId)) ||
  DefaultAvatar;

console.log("taskData", taskData);

const taskUnitMap: any = ref([]);

omsGetShops({}).then(res => {
  const { data } = res;
  if (data?.length) {
    data.map(item => {
      if (item.shopName) {
        taskUnitMap.value.push({
          id: item.id,
          value: item.shopName
        });
      }
    });
    taskUnitMap.value = removeDuplicates(taskUnitMap.value);
    console.log("taskUnitMap", taskUnitMap, JSON.stringify(taskUnitMap.value));
  }
});

const taskTypeMap = ref([]);

getEnum({
  type: "taskType"
}).then(res => {
  const { code, data } = res;
  if (code == 200) {
    taskTypeMap.value = data;
    taskTypeMap.value.map( item => {
      item.priorityLevel1Id = splitTaskType(item.value).priority;
      item.value = splitTaskType(item.value).value;
    })
    // 常用任务类型（部门内/跨部门协同/总经办任务/系统操作等/资源维护/日常）置顶
    taskTypeMap.value = sortTaskTypeOptions(taskTypeMap.value);
  }
});

const workTypeMap = ref([]);

// getEnum({
//   type: "workType"
// }).then(res => {
//   const { code, data } = res;
//   if (code == 200) {
//     workTypeMap.value = data;
//     workTypeMap.value.map(item => {
//       item.showValue = extractInfo(item.value).name || "";
//       item.workerMasterId = extractInfo(item.value).workerMasterId || "";
//     });
//   }
// });

const priMap = ref([]);

getEnum({
  type: "priority"
}).then(res => {
  const { code, data } = res;
  if (code == 200) {
    priMap.value = data;
    // getCanHigh();
  }
});

const choosePerson = type => {
  // 非钉钉环境无法呼起钉钉通讯录，改用「佩蒂智创组织树」选择器
  if (!isDingTalk) {
    openPersonPicker(type);
    return;
  }
  try {
    const data_this =
      type == "workers"
        ? newTaskData.value.workers
        : newTaskData.value.contacters;

    dd.biz.contact.choose({
      multiple: true, //是否多选：true多选 false单选； 默认true
      users: extractEmplId(data_this), //默认选中的用户列表，员工userid；成功回调中应包含该信息
      corpId: DINGTALK_CORP_ID, //企业id
      max: 10, //人数限制，当multiple为true才生效，可选范围1-1500
      onSuccess: function (data) {
        console.log("data", data);
        /* data结构
          [{
            "name": "张三", //姓名
            "avatar": "
    http://g.alicdn.com/avatar/zhangsan.png
    " //头像图片url，可能为空
            "emplId": '0573', //员工userid
           }
          ]
        */
        if (type == "workers") {
          newTaskData.value.workers = data;
          console.log("data", data);
        }
        if (type == "contacters") {
          newTaskData.value.contacters = data;
        }
        // alert("dd successs: " + JSON.stringify(data));
      },
      onFail: function (err) { }
    });
  } catch (error) {
    alert("dd error1: " + error);
  }
};
const newTaskDataDefault = {
  // 任务名称
  taskName: "",
  // 状态
  statusId: "",
  // 完成进度
  taskProgress: 0,
  // 类型
  taskTypeId: "",
  // 工作类型
  workTypeId: '',
  // 工作内容
  workContentId : '',
  // 紧急程度
  taskUrgency: "",
  // 优先级
  priorityId: 16,
  // 任务主题
  taskTheme: "",
  // 任务描述
  description: "",
  // 关联项目
  relationTask: "",
  // 负责人
  contacters: [],
  // 业务单元id
  businessUnit: "",
  // 协作人
  workers: [],
  // 预估工时
  predictDuration: 0,
  // 预计结束日期
  expectEndDate: "",
  // 交付时间
  endTime: "",
  // 附件上传
  attachments: [],
  links: [],
  // 个人事务负责人（personalMatterUserId 对应的用户，仅个人事务使用）
  personalMatterUser: null
};
const newTaskData = ref(JSON.parse(JSON.stringify(newTaskDataDefault)));

const resetData = () => {
  ElMessageBox.confirm("确认重置表单吗？已填写的内容将被清空且不可恢复。", "重置确认", {
    type: "warning",
    confirmButtonText: "重置",
    cancelButtonText: "取消"
  })
    .then(() => {
      newTaskData.value = JSON.parse(JSON.stringify(newTaskDataDefault));
      priorityTouched = false;
      downloadFileName.value = [];
    })
    .catch(() => {});
};
if (isNew) {
  newTaskData.value.contacters = [
    {
      name: ddUserInfo.name,
      emplId: ddUserInfo.userid
    }
  ];
  // 拉取当前用户头像，避免新建时需求发起人头像显示为灰色占位
  if (ddUserInfo?.userid) {
    getUserPage({
      pageNo: 1,
      pageSize: 1,
      searchStr: JSON.stringify([
        {
          searchName: "dingId",
          searchType: "equals",
          searchValue: ddUserInfo.userid
        }
      ])
    })
      .then((res: any) => {
        const avatarUrl = res?.data?.records?.[0]?.avatarUrl;
        if (avatarUrl) {
          newTaskData.value.contacters = newTaskData.value.contacters.map(
            (c: any) =>
              c.emplId === ddUserInfo.userid ? { ...c, avatar: avatarUrl } : c
          );
        }
      })
      .catch(() => {});
  }
}
const delteHelper = index => {
  if (isMy) {
    return
  }
  newTaskData.value.workers.splice(index, 1);
};

const deleteHoster = index => {
  if (isEdit) {
    return;
  }
  newTaskData.value.contacters.splice(index, 1);
};

const isInputUrl = ref("");
const addUploadUrls = () => {
  newTaskData.value.links.push(isInputUrl.value);
  isInputUrl.value = "";
};

const deleteUrl = index => {
  newTaskData.value.links.splice(index, 1);
};

const uploadUrl = ref("");
const taskRules = ref({
  taskTheme: [{ required: isMy || isNew, message: "输入任务主题", trigger: "blur" }],
  businessUnit: [
    { required: isMy || isNew, message: "输入业务单元", trigger: "blur" }
  ],
  taskTypeId: [{ required: isMy || isNew, message: "输入任务类型", trigger: "change" }],
  workTypeId: [{ required: isMy || isNew, message: "输入工作类型", trigger: "blur" }],
  priorityId: [{ required: isMy || isNew, message: "输入任务优先级", trigger: "blur" }],
  expectEndDate: [
    { required: isMy || isNew, message: isDesignWorkType.value ? "请与设计师沟通确保时间达成一致" : "选择期望完成时间", trigger: "blur" }
  ],
  predictDuration: [
    { required: isEdit, message: "输入预估工时", trigger: "blur" }
  ],
  difficulty: [{ required: isEdit, message: "选择任务等级", trigger: "change" }],
  endTime: [{ required: isEdit, message: "输入交付时间", trigger: "blur" }],
  contacters: [{ required: isMy || isNew, message: "选择需求发起人", trigger: "blur" }],
  workers: [{ required: isEdit, message: "选择承接人", trigger: "blur" }],
  description: [{ required: isMy || isNew, message: "输入任务描述", trigger: "change" }],
  attachments: [{ required: false, message: "附件上传", trigger: "change" }],
  links: [{ required: false, message: "链接上传", trigger: "change" }],
  workContentId: [
    { required: true, message: "请选择工作内容", trigger: "change" }
  ]
});
const formRef = ref(null);
const workTimeType = ref('1');
const changeWorkTimeType = (val) => {
  // 切换单位时按总工时换算，避免把已填好的工时直接清零
  const current = Number(newTaskData.value.predictDuration) || 0;
  if (!current) return;
  newTaskData.value.predictDuration =
    val == '2'
      ? Number((current / 8).toFixed(2))   // 小时 → 天
      : Number((current * 8).toFixed(2));  // 天 → 小时
}
const updateTaskFun = async () => {
  
  if (!formRef.value) {
    return;
  }
  // 如果预计工时是0，那么不允许提交（仅在校验该字段的模式下）
  if (isEdit && newTaskData.value.predictDuration == 0) {
    message("预计工时不能为0", { type: "error" });
    return;
  }
  if (hasUnavailableAttachment(newTaskData.value.attachments)) {
    message("附件还没上传完成或上传失败，请稍后再提交或先删除失败的附件", {
      type: "warning"
    });
    return;
  }
  await formRef.value.validate((valid, fields) => {
    console.log('newTaskData.value.attachments', newTaskData.value.attachments);
    if (valid) {
      const loadingInstance1 = ElLoading.service({
        fullscreen: true,
        text: "更新中..."
      });
      updateTask({
        id: Number(newTaskData.value.id),
        attachments: getFileName(newTaskData.value.attachments),
        businessUnit: newTaskData.value.businessUnit,
        contacters: newTaskData.value.contacters.map(item => {
          return {
            userName: item.name,
            userId: item.emplId
          };
        }),
        creator: newTaskData.value.creator,
        description: newTaskData.value.description,
        endTime: newTaskData.value.endTime,
        expectEndDate: newTaskData.value.expectEndDate,
        links: newTaskData.value.links,
        predictDuration: workTimeType.value == '2' ? (newTaskData.value.predictDuration * 8) : newTaskData.value.predictDuration,
        priorityId: newTaskData.value.priorityId,
        taskTypeId: newTaskData.value.taskTypeId,
        title: newTaskData.value.taskTheme,
        workTypeId: newTaskData.value.workContentId || newTaskData.value.workTypeId,
        // workerIds: newTaskData.value.workers.map(item => {
        //   return {
        //     userName: item.name,
        //     userId: item.emplId
        //   };
        // }),
        workerIds: newTaskData.value.workers,
        isExamine: examine,
        difficulty: newTaskData.value.difficulty
      }).then(res => {
        const { code, data } = res;
        if (code == 200) {
          message("修改任务成功", { type: "success" });
          emit("finish");
          emit("close");
        }
      }).finally(() => {
        loadingInstance1.close()
      })
    }
  });
};
let typePri = 0;
let contentPrii = 0;
// 用户是否手动选过优先级（个人事务可填）：手动选过就不再被任务类型/工作内容自动覆盖
let priorityTouched = false;
const changePri = () => {
  console.log('newTaskData.value.taskTypeId', taskTypeMap.value, newTaskData.value.taskTypeId);

  let item = taskTypeMap.value.find(item => item.id == newTaskData.value.taskTypeId)
  if (item.priorityLevel1Id && !priorityTouched) {
    typePri = Number(item.priorityLevel1Id);
    newTaskData.value.priorityId = Math.max(typePri, contentPrii);
  }
}
// 当前选择是否为「个人事务」（公共类型）
const isPersonalMatter = () => {
  const lv1 = workTypeMap.value.find(
    i => String(i.id) === String(newTaskData.value.workTypeId)
  );
  if (!lv1) return false;
  return lv1.level1 === "个人事务" || Number(lv1.deptId) <= 0;
};
// 新建「个人事务」时：优先级 / 等级 / 工时 / 交付时间 / 承接人由本人填写
const personalNew = computed(() => isNew && isPersonalMatter());
// 个人事务负责人：从组织树选择的用户；只传钉钉 userid，无 dingId 传 null
const getPersonalMatterUserId = () =>
  newTaskData.value.personalMatterUser?.dingId || null;

const addNewTask = async () => {
  if (!formRef.value) {
    return;
  }
  if (hasUnavailableAttachment(newTaskData.value.attachments)) {
    message("附件还没上传完成或上传失败，请稍后再提交或先删除失败的附件", {
      type: "warning"
    });
    return;
  }
  await formRef.value.validate((valid, fields) => {
    if (valid) {
      const loadingInstance1 = ElLoading.service({
        fullscreen: true,
        text: "添加中..."
      });
      newTask({
        attachments: (getFileName(newTaskData.value.attachments)),
        businessUnit: newTaskData.value.businessUnit,
        contacters: newTaskData.value.contacters.map(item => {
          return {
            userName: item.name,
            userId: item.emplId
          };
        }),
        creator: { userName: ddUserInfo.name, userId: ddUserInfo.userid },
        description: newTaskData.value.description,
        expectEndDate: newTaskData.value.expectEndDate,
        links: newTaskData.value.links,
        priorityId: newTaskData.value.priorityId,
        taskTypeId: newTaskData.value.taskTypeId,
        title: newTaskData.value.taskTheme,
        workTypeId: newTaskData.value.workContentId || newTaskData.value.workTypeId,
        // 个人事务归属人：只传钉钉 userid；外包/未绑钉钉传 null（按约定不用内部 id）
        ...(isPersonalMatter()
          ? { personalMatterUserId: getPersonalMatterUserId() }
          : {}),
        // 新建「个人事务」时，本人填写的优先级/等级/工时/交付时间/承接人一并提交
        ...(personalNew.value
          ? {
              difficulty: newTaskData.value.difficulty || undefined,
              predictDuration:
                newTaskData.value.predictDuration === "" ||
                newTaskData.value.predictDuration === null
                  ? undefined
                  : workTimeType.value == "2"
                    ? Number(newTaskData.value.predictDuration) * 8
                    : Number(newTaskData.value.predictDuration),
              endTime: newTaskData.value.endTime || undefined,
              workerIds: newTaskData.value.workers.length
                ? newTaskData.value.workers.map(item => ({
                    userName: item.userName || item.name,
                    userId: item.emplId || item.userId,
                    identify: item.identify || "worker"
                  }))
                : undefined
            }
          : {})
      }).then(res => {
        const { code, data } = res;
        if (code == 200) {
          message("新建任务成功", { type: "success" });
          // 必须深拷贝默认值：直接赋同一个对象会把用户后续输入写回默认值，下一次新建会带出上次内容
          newTaskData.value = JSON.parse(JSON.stringify(newTaskDataDefault));
          priorityTouched = false;
          // 成功后清掉表单校验状态，避免刚提交完就弹出“输入任务描述”等红字
          nextTick(() => formRef.value?.clearValidate());
          if (autoSaveKey) {
            localStorage.removeItem(getDraftKey());
          }
          emit("finish");
          emit("close");
        }
      }).finally(() => {
        loadingInstance1.close();
      })
    }
  });
};

const ips = ["192.168.1.252", "12.18.1.16", "192.168.110.252"];
const ipsName = [
  {
    url: "192.168.1.252",
    name: "A区"
  },
  {
    url: "12.18.1.16",
    name: "B区"
  },
  {
    url: "192.168.110.252",
    name: "CD区"
  }
];
const port = 5000;
const USERNAME = "夏琰";
const PASSWORD = "X81y0122";
const testResults: any = ref([]);

const ipThis = ref("");

const sid = ref("");
const postUrl = ref("");
// 获取优先级
const canSetHighPrior = ref(false);
const getCanHigh = () => {
  getPriorty({
    userId: ddUserInfo.userid
  }).then(res => {
    const { data } = res;
    canSetHighPrior.value = !data;
    console.log("priMap", priMap.value);
    if (!canSetHighPrior.value && isNew) {
      priMap.value.splice(
        priMap.value.findIndex(item => item.value == "高"),
        1
      );
    }
  });
};
const downloadFileName = ref([]);
const workContentList = ref([])
const workTypeChange = (val = false) => {
  // 当前的level1是
  if (!val) {
    newTaskData.value.workContentId = ''; 
    downloadFileName.value = [];
  }
  
  let level1Name = workTypeMap.value.find(item => item.id === newTaskData.value.workTypeId).level1;
  let newlevel2 = [];
  
  workContentMap.value.map(
    item => {
      if (item.level == 2 && item.level1 == level1Name) {
        newlevel2.push(JSON.parse(JSON.stringify(item)))
      }
    }
  );
  
  // console.log('newlevel2', newlevel2);
  
  // workContentList.value = newlevel2;

  // 自定义排序函数，支持数字前缀的字符串排序
  const sortByNumberPrefix = (a, b) => {
    // 提取数字前缀（如 "1.3" 或 "2.1"）
    const extractNumber = (str) => {
      const match = str.match(/^(\d+(?:\.\d+)?)/);
      return match ? parseFloat(match[1]) : 0;
    };

    const numA = extractNumber(a.level2);
    const numB = extractNumber(b.level2);

    // 如果数字相同，则按字符串自然排序
    if (numA === numB) {
      return a.level2.localeCompare(b.level2, 'zh-CN');
    }

    return numA - numB;
  };

  console.log('newlevel2', newlevel2.sort(sortByNumberPrefix));

  workContentList.value = newlevel2.sort(sortByNumberPrefix);

  // 更新 expectEndDate 的提示信息
  taskRules.value.expectEndDate[0].message = isDesignWorkType.value ? "请与设计师沟通确保时间达成一致" : "选择期望完成时间";

  // 个人事务：承接人默认自己（可再调整）；切回普通类型时还原成“负责人填写”的状态
  if (isNew && ddUserInfo?.userid) {
    if (isPersonalMatter()) {
      if (!newTaskData.value.workers.length) {
        newTaskData.value.workers = [
          {
            name: ddUserInfo.name,
            userName: ddUserInfo.name,
            emplId: ddUserInfo.userid,
            userId: ddUserInfo.userid,
            identify: "worker"
          }
        ];
      }
      // 个人事务负责人默认自己（仅当自己绑定了钉钉）；可再通过组织树调整
      if (!newTaskData.value.personalMatterUser) {
        let ownDingId = "";
        try {
          ownDingId =
            JSON.parse(localStorage.getItem("user-check-info") || "{}")
              ?.dingId || "";
        } catch {
          ownDingId = "";
        }
        if (ownDingId) {
          newTaskData.value.personalMatterUser = {
            name: ddUserInfo.name,
            emplId: ownDingId,
            dingId: ownDingId,
            hasDing: true
          };
        }
      }
    } else {
      // 切回普通类型：个人事务里手动填过的内容普通新建不会提交，清掉避免误导
      const hasPersonalInput =
        priorityTouched ||
        !!newTaskData.value.difficulty ||
        (newTaskData.value.predictDuration !== "" &&
          newTaskData.value.predictDuration !== null) ||
        !!newTaskData.value.endTime ||
        newTaskData.value.workers.length > 0;
      newTaskData.value.workers = [];
      newTaskData.value.difficulty = "";
      newTaskData.value.predictDuration = "";
      newTaskData.value.endTime = "";
      newTaskData.value.personalMatterUser = null;
      workTimeType.value = "1";
      // 优先级恢复为“由任务类型/工作内容带出”
      priorityTouched = false;
      newTaskData.value.priorityId = "";
      contentPrii = 0;
      if (newTaskData.value.taskTypeId) changePri();
      if (hasPersonalInput) {
        message("已切换为普通任务，公共类型填写的内容已还原", { type: "info" });
      }
    }
  }
};
const workContentChange = () => {
  let item = workContentList.value.find(item => item.id == newTaskData.value.workContentId)
  // 每次切换工作内容先清空下载按钮，避免选中“无附件”内容后仍残留上一项
  downloadFileName.value = [];
  if (!item) return;
  if (item.id && item.priority && !priorityTouched) {
    contentPrii = Number(item.priority);

    newTaskData.value.priorityId = Math.max(typePri, contentPrii);
  }
  if (item.id && item.mark) {
    downloadFileName.value = item.mark.split('&')
  }
}

testAllIPs().then(res => {
  if (res.sid) {
    sid.value = res.sid;
    postUrl.value = res.postUrl;
  }
});

function filterByRealFileNameTimestamp(arr) {
  const result = [];
  const nameMap = new Map();
  for (const item of arr) {
    const { name, realFileName } = item;
    const lastUnderscoreIndex = realFileName.lastIndexOf('_');
    const timestamp = Number(realFileName.slice(lastUnderscoreIndex + 1));
    if (nameMap.has(name)) {
      const existingItem = nameMap.get(name);
      const existingTimestamp = Number(existingItem.realFileName.slice(existingItem.realFileName.lastIndexOf('_') + 1));
      if (timestamp > existingTimestamp) {
        nameMap.set(name, item);
      }
    } else {
      nameMap.set(name, item);
    }
  }
  for (const item of nameMap.values()) {
    result.push(item);
  }
  return result;
}
const uploadSuccess = res => {
  loading.value = false;
  console.log("uploadSuccess", res, newTaskData.value.attachments);
  // console.log("getFileName", uniqueByName(newTaskData.value.attachments));
  newTaskData.value.attachments.map(item => {
    item.realFileName = item.raw.name;
  })
  // newTaskData.value.attachments = filterByRealFileNameTimestamp(newTaskData.value.attachments);
  
  // 如果有多个同名的item，那么取最新的
  const { success, error } = res;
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
// 附件是否还有“没传完 / 传失败”的（避免提交时卡死或静默丢文件）
const hasUnavailableAttachment = arr =>
  (arr || []).some(
    item => !(item?.response?.success || item?.response?.error?.code == 414)
  );

const loading = ref(false);
const beforeUpload = (file) => {
  console.log('123');

  // const { name } = file;
  // const dotIndex = name.lastIndexOf('.');
  // const fileNameWithoutExtension = name.slice(0, dotIndex);
  // const fileExtension = name.slice(dotIndex);
  // console.log('1234');

  // const newFileName = `${fileNameWithoutExtension}_${Date.now()}${fileExtension}`;
  // console.log('1111', newFileName, file.name);
  // uploadFile
  return true;
};
const uploadRef = ref(null)
const handleChange = (file) => {
  console.log('hhhhhh',JSON.stringify(file));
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

const disabledDate = (time) => {
    if (newTaskData.value.expectEndDate) {
      return time.getTime() > new Date(newTaskData.value.expectEndDate).getTime();
    }
    return false;
  }
const uploadFile = () => {

}
const handleError = () => {
  message("上传失败", { type: "error" });
}

// const workersData = ref([
//   {
//     userId: '1',
//     userName: 'n1',
//     identify: 'worker'
//   },
//   {
//     userId: '2',
//     userName: 'n2',
//     identify: 'worker'
//   },
//   {
//     userId: '4',
//     userName: 'w4',
//     identify: 'worker_ex'
//   },
//   {
//     userId: '1926449443739600967',
//     userName: '蒋子文',
//     identify: 'worker_ex'
//   }
// ]);
const workerDetailModalRef = ref(null);
const workerDetailModalRefresh = (data) => {
  console.log('workerDetailModalRefresh', data);
  newTaskData.value.workers = data;
}

// #region 非钉钉环境的人员选择（佩蒂智创组织树）
const isDingTalk = navigator.userAgent.includes("DingTalk");
const personPickerVisible = ref(false);
const personPickerType = ref<"contacters" | "workers" | "personalMatterUser">(
  "contacters"
);
const openPersonPicker = (
  type: "contacters" | "workers" | "personalMatterUser"
) => {
  personPickerType.value = type;
  personPickerVisible.value = true;
};
const personPickerSelected = computed(() => {
  if (personPickerType.value === "personalMatterUser") {
    const u = newTaskData.value.personalMatterUser;
    return u ? [{ name: u.name, emplId: u.emplId }] : [];
  }
  const list =
    personPickerType.value === "contacters"
      ? newTaskData.value.contacters
      : newTaskData.value.workers;
  return (list || []).map((it: any) => ({
    name: it.name || it.userName,
    emplId: it.emplId || it.userId
  }));
});
const onPersonPickerConfirm = (users: any[]) => {
  if (personPickerType.value === "personalMatterUser") {
    const u = users[0];
    if (!u) {
      newTaskData.value.personalMatterUser = null;
      return;
    }
    // 个人事务负责人只收钉钉 userid（dingId），未绑定钉钉的员工不可选
    if (!u.hasDing) {
      message("该员工未绑定钉钉，不能作为负责人", { type: "warning" });
      return;
    }
    newTaskData.value.personalMatterUser = {
      name: u.name,
      emplId: u.emplId,
      dingId: u.emplId,
      hasDing: true,
      avatar: u.avatar || ""
    };
    return;
  }
  const mapped = users.map(u => ({
    name: u.name,
    emplId: u.emplId,
    avatar: u.avatar || ""
  }));
  if (personPickerType.value === "contacters") {
    newTaskData.value.contacters = mapped;
  } else {
    newTaskData.value.workers = mapped;
  }
};
const openWorkers = () => {
  // 承接人统一走弹窗：内部用组织树(PersonPicker)，外部用下拉，钉钉/非钉钉都支持
  workerDetailModalRef.value?.handleShow();
};
// #endregion

// 暴露给父组件读写表单（用于草稿功能）
const getFormData = () => JSON.parse(JSON.stringify(newTaskData.value));

const setFormData = (data) => {
  newTaskData.value = JSON.parse(JSON.stringify(data));
  workContentList.value = [];
  downloadFileName.value = [];
};

defineExpose({ getFormData, setFormData });

// 无感自动暂存：仅在新增模式 + 传了 autoSaveKey 时启用
const lastSavedAt = ref(null);
const lastSavedAtText = computed(() => {
  if (!lastSavedAt.value) return "尚未保存";
  const d = new Date(lastSavedAt.value);
  const pad = (n) => String(n).padStart(2, "0");
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
});
let saveTimer: any = null;
watch(
  () => newTaskData.value,
  (val) => {
    if (!isNew || !autoSaveKey) return;
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      try {
        localStorage.setItem(getDraftKey(), JSON.stringify(val));
        lastSavedAt.value = Date.now();
      } catch (e) {
        console.error("自动暂存失败", e);
      }
    }, 500);
  },
  { deep: true }
);
</script>

<template>
  <div class="container1">
    <el-form label-position="top" label-width="auto" v-loading="loading" element-loading-text="上传中。。。" ref="formRef"
      :rules="taskRules" :model="newTaskData" :validate-on-rule-change="false">
      <div class="title-bar" v-if="showTitle !== false">
        <p class="title-text">
          {{ isNew ? "新建" : "修改" }}任务
        </p>
        <div v-if="autoSaveKey" class="auto-save-tip">
          <el-icon class="save-icon"><CircleCheckFilled /></el-icon>
          <span>已自动保存于 {{ lastSavedAtText }}</span>
        </div>
      </div>
      <div class="task-owner-bar" v-if="isEdit">
        <span class="task-owner-label">负责人</span>
        <span class="task-owner-value">{{ leaderNamesFromWorkers(taskData?.workerAds, userNameMap) || "-" }}</span>
      </div>
      <div class="section-title">基础信息</div>
      <el-row :gutter="20">
        <el-col :span="12">
          <el-form-item label="任务主题" prop="taskTheme">
            <el-input :disabled="isEdit" v-model="newTaskData.taskTheme" autocomplete="off" />
            <div v-if="isEdit" class="field-hint">
              <el-icon><InfoFilled /></el-icon>
              <span>编辑模式下不可修改</span>
            </div>
          </el-form-item>
        </el-col>
        <el-col :span="12">
          <el-form-item label="业务单元" prop="businessUnit">
            <el-input disabled v-model="newTaskData.businessUnit"></el-input>
            <div class="field-hint">
              <el-icon><InfoFilled /></el-icon>
              <span>根据当前登录人所在部门自动带出</span>
            </div>
          </el-form-item>
        </el-col>
      </el-row>
      <el-row :gutter="20">
        <el-col :span="8">
          <el-form-item label="任务类型" prop="taskTypeId">
            <el-select :validate-event="false" :disabled="isEdit" v-model="newTaskData.taskTypeId" @change="changePri" placeholder="选择任务类型">
              <el-option-group v-for="group in taskTypeGroups" :key="group.label" :label="group.label">
                <el-option v-for="item in group.options" :key="item.id" :label="item.value" :value="item.id">
                  <span class="tt-option">
                    <span class="tt-dot" style="background: var(--el-color-primary)" />
                    <span>{{ item.value }}</span>
                  </span>
                </el-option>
              </el-option-group>
            </el-select>
            <div v-if="isEdit" class="field-hint">
              <el-icon><InfoFilled /></el-icon>
              <span>编辑模式下不可修改</span>
            </div>
          </el-form-item>
        </el-col>
        <el-col :span="8">
          <el-form-item class="flex" label="工作类型" prop="workTypeId">
            <el-select :validate-event="false" :disabled="isEdit" class="flex-1" v-model="newTaskData.workTypeId"
              @change="workTypeChange(false)" placeholder="选择工作类型">
              <el-option-group v-for="group in workTypeGroups" :key="group.label" :label="group.label">
                <el-option v-for="item in group.options" :key="item.id" :label="item.level1" :value="item.id">
                  <span class="tt-option">
                    <span class="tt-dot" :style="{ background: workTypeDotColor(item) }" />
                    <span>{{ item.level1 }}</span>
                  </span>
                </el-option>
              </el-option-group>
            </el-select>
            <div v-if="isEdit" class="field-hint">
              <el-icon><InfoFilled /></el-icon>
              <span>编辑模式下不可修改</span>
            </div>
          </el-form-item>
        </el-col>
        <el-col :span="8">
          <el-form-item class="flex" label="工作内容" prop="workContentId">
            <el-select :validate-event="false" :disabled="!newTaskData.workTypeId" class="flex-1" v-model="newTaskData.workContentId"
              placeholder="选择工作内容" @change="workContentChange">
              <el-option v-for="item in workContentList" :label="item.level2" :value="item.id" />
            </el-select>
            <div v-if="!newTaskData.workTypeId" class="field-hint">
              <el-icon><InfoFilled /></el-icon>
              <span>请先选择「工作类型」</span>
            </div>
          </el-form-item>
        </el-col>
      </el-row>
      <div v-if="downloadFileName.length" class="template-files">
        <span class="template-files-label">模板文件</span>
        <el-link
          v-for="item in downloadFileName"
          :key="item"
          type="primary"
          :underline="false"
          :disabled="isEdit"
          @click="chaohuiDownload(item)"
        >
          <el-icon><Download /></el-icon>
          <span class="download-name">{{ item }}</span>
        </el-link>
      </div>
      <div class="section-title">优先级与时间</div>
      <el-row :gutter="20">
        <el-col :span="6">
          <el-form-item label="任务优先级" prop="priorityId">
            <el-select :validate-event="false" :disabled="!isEdit && !personalNew" v-model="newTaskData.priorityId" @change="priorityTouched = true" placeholder="选择任务优先级">
              <el-option v-for="item in priMap" :label="item.value" :value="item.id" />
            </el-select>
            <div v-if="!isEdit" class="field-hint">
              <el-icon><InfoFilled /></el-icon>
              <span v-if="personalNew">公共类型可自行选择优先级</span>
              <span v-else>新建时由任务类型自动带出；分配/编辑时由所属部门负责人调整</span>
            </div>
          </el-form-item>
        </el-col>
        <el-col :span="6">
          <el-form-item label="任务等级" prop="difficulty">
            <el-select :validate-event="false" :disabled="!isEdit && !personalNew" v-model="newTaskData.difficulty" placeholder="选择任务等级">
              <el-option v-for="item in [1,2,3,4,5]" :label="item" :value="item" />
            </el-select>
            <div v-if="!isEdit" class="field-hint">
              <el-icon><InfoFilled /></el-icon>
              <span v-if="personalNew">公共类型可自行选择任务等级</span>
              <span v-else>由所属部门负责人在分配/编辑时填写</span>
            </div>
          </el-form-item>
        </el-col>
        <el-col :span="12">
          <el-form-item label="期望结束日期" prop="expectEndDate">
            <el-date-picker :validate-event="false" class="!w-full" :disabled="isEdit" v-model="newTaskData.expectEndDate" format="YYYY/MM/DD"
              value-format="YYYY-MM-DD" type="date" :placeholder="isDesignWorkType ? '请与设计师沟通确保时间达成一致' : '选择期望结束日期'" />
          </el-form-item>
        </el-col>
      </el-row>
      <el-row :gutter="20">
        <el-col :span="12">
          <el-form-item label="预估工时" prop="predictDuration">
            <el-input :disabled="(isNew || isMy) && !personalNew" type="number" v-model="newTaskData.predictDuration" autocomplete="off">
              <template #append>
                <el-select :validate-event="false" :disabled="((isNew || isMy) && !personalNew)" class="notShowSufix" v-model="workTimeType"
                  @change="changeWorkTimeType" placeholder="工时单位" style="width: 115px">
                  <el-option label="小时" value="1" />
                  <el-option label="天" value="2" />
                </el-select>
              </template>
            </el-input>
            <div v-if="(isNew || isMy) && !personalNew" class="field-hint">
              <el-icon><InfoFilled /></el-icon>
              <span>由所属部门负责人在分配承接人时填写</span>
            </div>
            <div v-else-if="personalNew" class="field-hint">
              <el-icon><InfoFilled /></el-icon>
              <span>公共类型可自行填写预估工时</span>
            </div>
          </el-form-item>
        </el-col>
        <el-col :span="12">
          <el-form-item label="交付时间" prop="endTime">
            <el-date-picker :validate-event="false" class="!w-full" :disabled-date="disabledDate" :disabled="(isNew || isMy) && !personalNew" format="YYYY/MM/DD"
              value-format="YYYY-MM-DD" v-model="newTaskData.endTime" type="date" placeholder="选择交付时间" />
            <!-- <el-date-picker :validate-event="false" class="!w-full" :disabled-date="disabledDate" :disabled="isEdit"
              v-model="newTaskData.endTime" type="date" placeholder="选择交付时间" /> -->
            <div v-if="(isNew || isMy) && !personalNew" class="field-hint">
              <el-icon><InfoFilled /></el-icon>
              <span>由所属部门负责人在分配承接人时填写</span>
            </div>
            <div v-else-if="personalNew" class="field-hint">
              <el-icon><InfoFilled /></el-icon>
              <span>公共类型可自行填写交付时间</span>
            </div>
          </el-form-item>
        </el-col>
      </el-row>
      <div class="section-title">关联人员</div>
      <el-form-item label="需求发起人" prop="contacters">
        <div class="person-field" :class="{ 'is-empty': !newTaskData.contacters.length }">
          <span v-for="(item, index) in newTaskData.contacters" :key="item.emplId || item.name" class="person-chip">
            <el-avatar :size="22" :src="personAvatar(item)">{{ (item.name || '').slice(-2) }}</el-avatar>
            <span class="person-chip-name">{{ item.name }}</span>
            <el-icon v-if="!isEdit" class="person-chip-close" @click="deleteHoster(index)"><Close /></el-icon>
          </span>
          <span v-if="!newTaskData.contacters.length" class="person-placeholder">请选择需求发起人</span>
          <el-button class="person-add" :disabled="isEdit" text circle @click="choosePerson('contacters')">
            <el-icon><Plus /></el-icon>
          </el-button>
        </div>
        <div v-if="isEdit" class="field-hint">
          <el-icon><InfoFilled /></el-icon>
          <span>编辑模式下不可修改需求发起人</span>
        </div>
      </el-form-item>
      <el-form-item label="承接人" prop="workers">
        <div class="person-field" :class="{ 'is-empty': !newTaskData.workers.length, 'is-disabled': (isNew || isMy) && !personalNew }">
          <span v-for="(item, index) in newTaskData.workers" :key="item.emplId || item.name" class="person-chip">
            <el-avatar :size="22" :src="personAvatar(item)">{{ (item.name || '').slice(-2) }}</el-avatar>
            <span class="person-chip-name">{{ item.name }}</span>
            <el-icon v-if="(!isNew && !isMy) || personalNew" class="person-chip-close" @click="delteHelper(index)"><Close /></el-icon>
          </span>
          <span v-if="!newTaskData.workers.length" class="person-placeholder">
            {{ ((isNew || isMy) && !personalNew) ? '新建任务后由所属部门负责人分配承接人' : '请选择承接人' }}
          </span>
          <el-button class="person-add" :disabled="(isNew || isMy) && !personalNew" text circle @click="openWorkers">
            <el-icon><Plus /></el-icon>
          </el-button>
        </div>
        <div v-if="personalNew" class="field-hint">
          <el-icon><InfoFilled /></el-icon>
          <span>公共类型默认承接人为本人，可自行调整</span>
        </div>
      </el-form-item>
      <el-form-item v-if="personalNew" label="负责人">
        <div class="person-field" :class="{ 'is-empty': !newTaskData.personalMatterUser }">
          <span v-if="newTaskData.personalMatterUser" class="person-chip">
            <el-avatar :size="22" :src="personAvatar(newTaskData.personalMatterUser)">
              {{ (newTaskData.personalMatterUser.name || '').slice(-2) }}
            </el-avatar>
            <span class="person-chip-name">{{ newTaskData.personalMatterUser.name }}</span>
            <el-icon class="person-chip-close" @click="newTaskData.personalMatterUser = null">
              <Close />
            </el-icon>
          </span>
          <span v-else class="person-placeholder">请选择负责人</span>
          <el-button class="person-add" text circle @click="openPersonPicker('personalMatterUser')">
            <el-icon><Plus /></el-icon>
          </el-button>
        </div>
        <div class="field-hint">
          <el-icon><InfoFilled /></el-icon>
          <span>负责人默认为本人，可从佩蒂智创组织树选择；未绑定钉钉的员工不可选</span>
        </div>
      </el-form-item>
      <div class="section-title">描述与附件</div>
      <el-form-item label="任务描述" prop="description">
        <el-input :disabled="isEdit" type="textarea" :rows="3" resize="vertical" placeholder="补充任务背景、交付要求等"
          v-model="newTaskData.description" autocomplete="off" />
      </el-form-item>
      <el-form-item label="附件上传" prop="attachments">
        <el-upload ref="uploadRef" v-model:file-list="newTaskData.attachments" class="upload-demo w-full" :class="{
  'not-show-delete': newTaskData.statusName == '已完成'
        }" :disabled="newTaskData.statusName == '已完成'" :action="postUrl" :data="{
            path: default_upload_url,
            create_parents: false
          }" :before-remove="handleRemove" :with-credentials="false" :accept="'*'" :on-change="handleChange"
          :on-error="handleError" :before-upload="beforeUpload" :on-success="uploadSuccess" :auto-upload="false"
          :on-preview="val => {
  console.log('val', val);
            
  chaohuiDownload(val.realFileName || val?.row?.name || val.name);
            }
            " list-type="text">
          <el-button class="upload-btn" :disabled="newTaskData.statusName == '已完成'">
            <span class="upload-btn-icon"><IconifyIconOffline :icon="UploadIcon" /></span>
            <span>选择文件</span>
          </el-button>
          <template #tip>
            <div class="upload-tip">支持任意格式，提交时统一上传</div>
          </template>
        </el-upload>
      </el-form-item>
      <el-form-item label="链接上传" prop="links">
        <el-input style="margin-bottom: 10px" v-model="isInputUrl" placeholder="粘贴链接后点击添加" autocomplete="off">
          <template #prefix>
            <el-icon><Link /></el-icon>
          </template>
          <template #append>
            <el-button @click="addUploadUrls">添加</el-button>
          </template>
        </el-input>
        <div class="flex gap-2">
          <el-tag @close="deleteUrl(index)" v-for="(tag, index) in newTaskData.links" :key="tag" closable>
            {{ tag }}
          </el-tag>
        </div>
      </el-form-item>
    </el-form>
    <!-- <template #footer> -->
    <div class="dialog-footer">
      <el-button :disabled="isEdit || loading" @click="resetData">重置</el-button>
      <el-button type="primary" :disabled="loading" @click="isNew ? addNewTask() : updateTaskFun()">
        {{ isNew ? "立即提交" : "保存修改" }}
      </el-button>
    </div>
    <PersonPicker
      v-model="personPickerVisible"
      :title="
        personPickerType === 'contacters'
          ? '选择需求发起人'
          : personPickerType === 'personalMatterUser'
            ? '选择负责人'
            : '选择承接人'
      "
      :single="personPickerType === 'personalMatterUser'"
      :selected="personPickerSelected"
      @confirm="onPersonPickerConfirm"
    />
    <WorkerDetailModal :workersData="newTaskData.workers" @refresh="workerDetailModalRefresh" ref="workerDetailModalRef"/>
    <!-- </template> -->
  </div>
</template>

<style lang="scss" scoped>
/* 下拉选项前的圆点：所有选项都有颜色，不再出现空心点 */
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

.container1 {
  padding: 18px;
  background-color: #fff;
  border: 1px solid var(--pure-border-color);
  border-radius: 12px;
  box-shadow: 0 2px 12px rgb(0 21 41 / 4%);

  :deep(.el-form-item__label) {
    font-weight: 600;
    color: #1f2329;
  }

  :deep(.el-form-item) {
    margin-bottom: 12px;
  }

  :deep(.el-input__wrapper),
  :deep(.el-select__wrapper),
  :deep(.el-textarea__inner),
  :deep(.el-date-editor) {
    border-radius: 8px;
  }

  :deep(.el-form-item__error) {
    padding-top: 2px;
  }
}

.title-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding-bottom: 10px;
  margin-bottom: 10px;
  border-bottom: 1px solid var(--pure-border-color);

  .title-text {
    margin: 0;
    font-size: 18px;
    font-weight: 800;
    color: #1f2329;
  }
}

.auto-save-tip {
  display: inline-flex;
  gap: 6px;
  align-items: center;
  padding: 6px 12px;
  font-size: 13px;
  color: var(--el-color-primary);
  background: var(--el-color-primary-light-9);
  border: 1px solid var(--el-color-primary-light-7);
  border-radius: 999px;

  .save-icon {
    font-size: 14px;
  }
}

.helpers {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 8px;
}

.help-item {
  display: inline-flex;
  gap: 6px;
  align-items: center;
  padding: 2px 10px;
  margin: 0;
  font-size: 13px;
  color: #1f2329;
  cursor: default;
  background: var(--el-color-primary-light-9);
  border: 1px solid var(--el-color-primary-light-7);
  border-radius: 999px;

  .el-icon {
    color: #909399;
    cursor: pointer;

    &:hover {
      color: var(--el-color-danger);
    }
  }
}

.dialog-footer {
  display: flex;
  gap: 12px;
  justify-content: flex-end;
  padding-top: 12px;
  margin-top: 4px;
  border-top: 1px solid var(--pure-border-color);

  .el-button {
    min-width: 108px;
  }
}

.task-owner-bar {
  display: flex;
  gap: 8px;
  align-items: center;
  padding: 8px 12px;
  margin-bottom: 12px;
  font-size: 13px;
  background: #f7f9fc;
  border: 1px dashed var(--el-border-color);
  border-radius: 8px;

  .task-owner-label {
    color: #8a919f;
  }

  .task-owner-value {
    font-weight: 600;
    color: #1f2329;
  }
}

.section-title {
  display: flex;
  gap: 8px;
  align-items: center;
  margin: 4px 0 10px;
  font-size: 14px;
  font-weight: 700;
  color: #1f2329;

  &::before {
    width: 4px;
    height: 14px;
    content: "";
    background: var(--el-color-primary);
    border-radius: 2px;
  }
}

.person-field {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
  width: 100%;
  min-height: 40px;
  padding: 6px 10px;
  background: #fff;
  border: 1px solid var(--el-border-color);
  border-radius: 8px;
  transition: border-color 0.2s ease;

  &:hover {
    border-color: var(--el-color-primary-light-5);
  }

  &.is-disabled {
    background: var(--el-disabled-bg-color);
  }
}

.person-chip {
  display: inline-flex;
  gap: 6px;
  align-items: center;
  padding: 2px 8px 2px 2px;
  font-size: 13px;
  color: #1f2329;
  background: var(--el-color-primary-light-9);
  border: 1px solid var(--el-color-primary-light-7);
  border-radius: 999px;

  .person-chip-name {
    max-width: 140px;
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
}

.person-placeholder {
  font-size: 13px;
  color: var(--el-text-color-placeholder);
}

.person-add {
  margin-left: auto;
  color: var(--el-color-primary);
}

.field-hint {
  display: flex;
  gap: 4px;
  align-items: center;
  width: 100%;
  margin-top: 4px;
  font-size: 12px;
  line-height: 1.5;
  color: var(--el-text-color-secondary);

  .el-icon {
    flex: none;
    color: var(--el-color-primary);
  }
}

.download-links {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 16px;
  margin-top: 6px;
}

/* 模板文件：独立分块，避免挤占工作内容下拉 */
.template-files {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 16px;
  align-items: center;
  padding: 8px 12px;
  margin-bottom: 14px;
  background: #f7f9fc;
  border: 1px dashed var(--el-border-color);
  border-radius: 8px;
}

.template-files-label {
  font-size: 13px;
  font-weight: 600;
  color: #6b7280;
}

.download-name {
  max-width: 220px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.upload-tip {
  margin-top: 4px;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}

.upload-btn {
  color: var(--el-color-primary);
  border: 1px dashed var(--el-color-primary-light-5);
  border-radius: 8px;

  &:hover {
    color: var(--el-color-primary);
    background: var(--el-color-primary-light-9);
    border-color: var(--el-color-primary);
  }

  .upload-btn-icon {
    display: inline-flex;
    margin-right: 6px;

    svg {
      width: 16px;
      height: 16px;
    }
  }
}

:deep(.upload-demo) {
  width: 100%;

  .el-upload-list {
    width: 100%;
  }

  .el-upload-list__item {
    border-radius: 8px;
  }
}
</style>
<style>
.not-show-delete{
  .el-icon--close{
    display: none !important;
  }
  .el-icon--close-tip{
    display: none !important;
  }
}
.notShowSufix{
  .el-input__suffix{
    display: none;
  }
}
</style>