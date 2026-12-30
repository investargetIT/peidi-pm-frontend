import type { AxiosProgressEvent } from "axios";
import { http } from "@/utils/http";

export type UserResult = {
  success: boolean;
  data: {
    /** 头像 */
    avatar: string;
    /** 用户名 */
    username: string;
    /** 昵称 */
    nickname: string;
    /** 当前登录用户的角色 */
    roles: Array<string>;
    /** 按钮级别权限 */
    permissions: Array<string>;
    /** `token` */
    accessToken: string;
    /** 用于调用刷新`accessToken`的接口时所需的`token` */
    refreshToken: string;
    /** `accessToken`的过期时间（格式'xxxx/xx/xx xx:xx:xx'） */
    expires: Date;
  };
};

export type RefreshTokenResult = {
  success: boolean;
  data: {
    /** `token` */
    accessToken: string;
    /** 用于调用刷新`accessToken`的接口时所需的`token` */
    refreshToken: string;
    /** `accessToken`的过期时间（格式'xxxx/xx/xx xx:xx:xx'） */
    expires: Date;
  };
};

const baseOmsUrlApi = (url: string) => {
  return `https://api.peidigroup.cn/oms${url}`;
};

const baseUrlApi = (url: string, hasPm = true) => {
  return `https://api.peidigroup.cn/${hasPm ? "pm" : ""}${url}`;
};

const commonUrlApi = (url: string) => `${"https://user.peidigroup.cn"}${url}`;

// 获取业务单元

export const omsGetShops = params => {
  return http.request("get", baseOmsUrlApi("/orders/shopTarget"), {
    params
  });
};

// 新建任务

export const newTask = data => {
  return http.request("post", baseUrlApi("/task-manage/new"), {
    data
  });
};

// 获取枚举
export const getEnum = params => {
  return http.request("get", baseUrlApi("/common/enum"), {
    params
  });
};

// 分页任务数据
export const getTaskPage = params => {
  return http.request("get", baseUrlApi("/task-manage/page"), {
    params
  });
};

// 获取进入是否已经有设置过优先级高的任务

export const getPriorty = params => {
  return http.request("get", baseUrlApi("/task-manage/priority"), {
    params
  });
};

// 获取任务状态枚举
export const getStatusEnum = () => {
  return new Promise((resolve, reject) => {
    http
      .request("get", baseUrlApi("/common/enum"), {
        params: {
          type: "status"
        }
      })
      .then(res => {
        const { data } = res;
        resolve(data);
      });
  });
};

// 获取任务优先级
export const getPriorityEnum = () => {
  return new Promise((resolve, reject) => {
    http
      .request("get", baseUrlApi("/common/enum"), {
        params: {
          type: "priority"
        }
      })
      .then(res => {
        const { data } = res;
        resolve(data);
      });
  });
};

// 获取工作类型
export const getWorkTypeEnum = () => {
  return new Promise((resolve, reject) => {
    http
      .request("get", baseUrlApi("/common/enum"), {
        params: {
          type: "workType"
        }
      })
      .then(res => {
        const { data } = res;
        resolve(data);
      });
  });
};

// 获取任务类型
export const getTaskTypeEnum = () => {
  return new Promise((resolve, reject) => {
    http
      .request("get", baseUrlApi("/common/enum"), {
        params: {
          type: "taskType"
        }
      })
      .then(res => {
        const { data } = res;
        resolve(data);
      });
  });
};

// 获取白名单枚举 adminUser
export const getAdminUserEnum = () => {
  return new Promise((resolve, reject) => {
    http
      .request("get", baseUrlApi("/common/enum"), {
        params: {
          type: "adminUser"
        }
      })
      .then(res => {
        const { data } = res;
        // resolve([{
        //   id : 78,
        //   type : 'adminUser',
        //   value : '474805081221550528'
        // }])
        resolve(data);
      })
      .catch(err => {
        // 请求失败时把 Promise 结束掉，避免 isSuperAdmin 永久 pending 卡在“员工”
        reject(err);
      });
  });
};

// 修改任务
// /pm/task-manage/update
export const updateTask = data => {
  let ddUserInfo: any = localStorage.getItem("ddUserInfo");
  if (ddUserInfo) {
    ddUserInfo = JSON.parse(ddUserInfo);
  }
  if (data) {
    data.updateUser = { userName: ddUserInfo.name, userId: ddUserInfo.userid };
  }
  return http.request("post", baseUrlApi("/task-manage/update"), {
    data
  });
};

export const getOneTask = params => {
  return http.request("get", baseUrlApi("/task-manage/model"), {
    params
  });
};

export const getTaskRecord = params => {
  return http.request("get", baseUrlApi("/task-record/list"), {
    params
  });
};

export const newTaskRecord = data => {
  return http.request("post", baseUrlApi("/task-record/new"), {
    data
  });
};

export const deleteTaskRecord = data => {
  return http.request("post", baseUrlApi("/task-record/delete"), {
    data
  });
};

export const updateTaskRecord = data => {
  return http.request("post", baseUrlApi("/task-record/update"), {
    data
  });
};

// 获取任务类型 API
export const getTaskTypeApi = params => {
  return http.request("get", baseUrlApi("/task-manage/enum"), {
    params
  });
};

// 获取是否有待分配的任务
export const getTaskUnassigned = params => {
  return http.request("get", baseUrlApi("/task-manage/hasExamine"), {
    params
  });
};

// 获取考核列表
export const getExaminationList = params => {
  return http.request("get", baseUrlApi("/kpi-examination/page"), {
    params
  });
};

// 更新考核
export const updateExamination = data => {
  return http.request("post", baseUrlApi("/kpi-examination/update"), {
    data
  });
};

//获取可修改用户
export const getModifyUser = params => {
  return http.request("get", baseUrlApi("/kpi-examination/manage"), {
    params
  });
};

// 获取考核记录结果
export const getExaminationRecordResult = params => {
  return http.request("get", baseUrlApi("/kpi-examination/result/list"), {
    params,
    timeout: 1000 * 60
  });
};

// 下载文件
export const downloadFile = (params: { objectName: string }) => {
  return http.request("get", baseUrlApi("/common/download"), {
    params,
    timeout: 1000 * 60,
    responseType: "blob"
  });
};

// 天猫分店铺spu毛利文件上传(财务上传)路径
export const getUploadExaminationPath = () => {
  return http.request("get", baseUrlApi("/kpi-examination/upload/examination"));
};

// 获取设计师考核记录结果
export const getDesignerExaminationRecordResult = (params: {
  end: string;
  start: string;
}) => {
  return http.request("get", baseUrlApi("/kpi-examination/design/list"), {
    params
  });
};

/**
 * PmDesignRequest
 */
export interface PmDesignRequest {
  /**
   * 实际工时
   */
  actualHours?: number;
  /**
   * 负责设计师userID
   */
  assignedTo?: string;
  /**
   * 负责设计师名称
   */
  assignedToName?: string;
  /**
   * 设计类别
   */
  category?: string;
  /**
   * 创建日期
   */
  createAt?: string;
  /**
   * 提交人userID
   */
  createUserId?: string;
  /**
   * 提交人名称
   */
  createUserName?: string;
  /**
   * 截止时间
   */
  deadline?: string;
  /**
   * 需求描述
   */
  description?: string;
  /**
   * 结束日期
   */
  endAt?: string;
  /**
   * 预估工时
   */
  estimatedHours?: number;
  /**
   * 主键
   */
  id?: number;
  /**
   * 影响范围 (I1-I4)
   */
  impactRange?: string;
  /**
   * 是否为支援任务
   */
  isSupport?: boolean;
  /**
   * 自动计算的优先级
   */
  priority?: number;
  /**
   * 备注
   */
  remark?: string;
  /**
   * 开始日期
   */
  startAt?: string;
  /**
   * 需求状态
   */
  status?: string;
  /**
   * 二级任务类型
   */
  taskType?: string;
  /**
   * 需求标题
   */
  title?: string;
  /**
   * 使用场景 (S1-S4)
   */
  usageScenario?: string;
  /**
   * Ai响应验证结果
   */
  verificationResult?: string;
  [property: string]: any;
}

/**
 * PmDesignByUserVo
 */
export interface PmDesignByUserVo {
  requests?: PmDesignRequest[];
  userId?: string;
  userName?: string;
  [property: string]: any;
}

export interface GetActiveDesignersParams {
  endDate?: string;
  startDate?: string;
  [property: string]: any;
}

// 获取活跃设计师及其设计需求列表
export const getActiveDesignersWithRequests = (
  params: GetActiveDesignersParams
) => {
  return http.request(
    "get",
    baseUrlApi("/design/designers/active-with-requests"),
    {
      params
    }
  );
};

export type MeetingRole = "ORGANIZER" | "ATTENDEE";

export interface MeetingRoomBookItem {
  id: number;
  bookId: string;
  title: string;
  startTime: string;
  endTime: string;
  roomId?: string;
  roomName?: string;
  bookStatus?: string;
  role?: MeetingRole | string;
  roleLabel?: string;
  isOrganizer?: boolean;
  participated?: boolean;
  responseStatus?: string;
  docId?: string;
  fileUrls?: string;
  editable?: boolean;
  editDeadline?: string;
}

export interface MeetingRoomBookPageParams {
  role?: MeetingRole | "ALL";
  pageNo: number;
  pageSize: number;
}

// 查询当前用户会议室权限（是否超级管理员）
export const getMeetingPermission = () => {
  return http.request("get", baseUrlApi("/meeting-room/permission"));
};

// 分页查询与当前用户相关的会议列表
export const getMeetingRoomPage = (params: MeetingRoomBookPageParams) => {
  return http.request("get", baseUrlApi("/meeting-room/page"), {
    params
  });
};

// 查询单条会议详情（用于深链直达且不在当前分页列表时兜底）
export const getMeetingDetail = (id: number) => {
  return http.request("get", baseUrlApi("/meeting-room/detail"), {
    params: { id }
  });
};

export interface MeetingRoomFileItem {
  uploadTime?: string;
  url?: string;
  shared?: boolean;
}

export interface MeetingRoomDoc {
  id?: string;
  meetingRoomBookId?: number;
  lastUpdatedBy?: string;
  lastUpdatedByName?: string;
  summary?: string;
  decisions?: string[];
  createdAt?: string;
  updatedAt?: string;
}

export interface MeetingRoomDocLog {
  id?: string;
  meetingRoomBookId?: number;
  docId?: string;
  action?: "CREATE" | "UPDATE" | string;
  operatorUserId?: string;
  operatorName?: string;
  summary?: string;
  decisions?: string[];
  operatedAt?: string;
}

export interface MeetingRoomDocSaveReq {
  meetingRoomBookId: number;
  summary: string;
  decisions: string[];
}

// 上传会议文件（multipart/form-data: meetingRoomBookId, file, shared）
export const uploadMeetingFile = (data: FormData) => {
  return http.request("post", baseUrlApi("/meeting-room/file/upload"), {
    data,
    headers: {
      "Content-Type": "multipart/form-data"
    }
  });
};

// 保存或更新会议共享纪要与决策内容（MongoDB）
export const saveMeetingDoc = (data: MeetingRoomDocSaveReq) => {
  return http.request("post", baseUrlApi("/meeting-room/doc/save"), {
    data
  });
};

// 查询会议共享纪要与决策内容（MongoDB）
export const getMeetingDoc = (meetingRoomBookId: number) => {
  return http.request("get", baseUrlApi("/meeting-room/doc"), {
    params: { meetingRoomBookId }
  });
};

// 查询会议共享纪要与决策的编辑操作记录（最近 50 条）
export const getMeetingDocLogs = (meetingRoomBookId: number) => {
  return http.request("get", baseUrlApi("/meeting-room/doc/logs"), {
    params: { meetingRoomBookId }
  });
};

// 根据会议纪要 AI 生成决策与共识内容
export const generateMeetingDecisions = (data: {
  meetingRoomBookId: number;
  summary: string;
}) => {
  return http.request(
    "post",
    baseUrlApi("/meeting-room/doc/generate-decisions"),
    {
      data
    }
  );
};

export interface SharedMeetingFileItem extends MeetingRoomFileItem {
  attendeeId?: number;
  userId?: string;
  displayName?: string;
  role?: MeetingRole | string;
  roleLabel?: string;
}

// 查询同会议其他用户共享的文件列表
export const getSharedMeetingFiles = (meetingRoomBookId: number) => {
  return http.request("get", baseUrlApi("/meeting-room/file/shared"), {
    params: { meetingRoomBookId }
  });
};

export interface MeetingAttendeeItem {
  id?: number;
  userId?: string;
  unionId?: string;
  displayName?: string;
  avatar?: string;
  avatarUrl?: string;
  role?: MeetingRole | string;
  roleLabel?: string;
  isOrganizer?: boolean;
  isOptional?: boolean;
  responseStatus?: string;
}

// 查询会议参会人员列表
export const getMeetingAttendees = (meetingRoomBookId: number) => {
  return http.request("get", baseUrlApi("/meeting-room/attendees"), {
    params: { meetingRoomBookId }
  });
};

export interface MeetingRoomFileReq {
  meetingRoomBookId: number;
  url: string;
  shared?: boolean;
}

// 切换已上传会议文件的共享状态
export const updateMeetingFileShared = (data: MeetingRoomFileReq) => {
  return http.request("post", baseUrlApi("/meeting-room/file/share"), {
    data
  });
};

// 删除已上传的会议文件
export const deleteMeetingFile = (data: {
  meetingRoomBookId: number;
  url: string;
}) => {
  return http.request("post", baseUrlApi("/meeting-room/file/delete"), {
    data
  });
};

/* ======================= 语音转文字（会议录音转写） ======================= */

export type AudioTaskStatus = "PENDING" | "RUNNING" | "DONE" | "FAILED";

export interface AudioTranscribeTaskRes {
  taskId: string;
  status: AudioTaskStatus;
  statusLabel: string;
  sourceType: "URL" | "OSS" | string;
  fileName: string;
  format: string;
  meetingRoomBookId?: number | null;
  audioSignedUrl?: string | null;
  withSummary: boolean;
  transcript?: string | null;
  decisions?: string[] | null;
  errorMessage?: string | null;
  createdAt: string;
  updatedAt: string;
  finishedAt?: string | null;
}

export interface AudioTranscribeUploadParams {
  file: File;
  meetingRoomBookId?: number;
  withSummary?: boolean;
  format?: string;
}

// 上传音频文件并提交转写（multipart/form-data，大文件不设 30s 超时，支持上传进度）
export const uploadAudioTranscribe = (
  params: AudioTranscribeUploadParams,
  onUploadProgress?: (percent: number) => void
) => {
  const formData = new FormData();
  formData.append("file", params.file);
  formData.append("withSummary", String(params.withSummary ?? true));
  if (params.meetingRoomBookId != null) {
    formData.append("meetingRoomBookId", String(params.meetingRoomBookId));
  }
  if (params.format) {
    formData.append("format", params.format);
  }
  return http.request("post", baseUrlApi("/audio/transcribe/upload"), {
    data: formData,
    headers: {
      "Content-Type": "multipart/form-data"
    },
    timeout: 0,
    onUploadProgress: (event: AxiosProgressEvent) => {
      if (!onUploadProgress || !event?.total) return;
      const percent = Math.min(
        100,
        Math.round((event.loaded * 100) / event.total)
      );
      onUploadProgress(percent);
    }
  });
};

export interface AudioTranscribeUrlParams {
  audioUrl: string;
  format?: string;
  prompt?: string;
  withSummary?: boolean;
  meetingRoomBookId?: number;
}

// 通过公网音频 URL 提交转写（后端会校验 SSRF，仅允许 http/https 公网地址）
export const submitAudioTranscribeUrl = (data: AudioTranscribeUrlParams) => {
  return http.request("post", baseUrlApi("/audio/transcribe"), {
    data
  });
};

// 查询单个转写任务状态与结果（会实时签发 audioSignedUrl）
export const getAudioTranscribeTask = (taskId: string) => {
  return http.request(
    "get",
    baseUrlApi(`/audio/task/${encodeURIComponent(taskId)}`)
  );
};

// 查询当前用户最近的转写任务列表（不签发 audioSignedUrl，回放需调详情接口）
export const getAudioTranscribeTasks = (limit = 20) => {
  return http.request("get", baseUrlApi("/audio/tasks"), {
    params: { limit }
  });
};
