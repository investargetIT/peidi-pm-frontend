<script setup lang="ts">
import {
  ref,
  shallowRef,
  computed,
  watch,
  nextTick,
  onMounted,
  onBeforeUnmount
} from "vue";
import { useRoute } from "vue-router";
import "@wangeditor/editor/dist/css/style.css";
import { Editor, Toolbar } from "@wangeditor/editor-for-vue";
import type {
  IDomEditor,
  IToolbarConfig,
  IEditorConfig
} from "@wangeditor/editor";
import {
  ElMessage,
  ElMessageBox,
  type UploadRequestOptions
} from "element-plus";
import TimeIcon from "@iconify-icons/ri/time-line";
import MapPinIcon from "@iconify-icons/ri/map-pin-line";
import FileTextIcon from "@iconify-icons/ri/file-text-line";
import UserIcon from "@iconify-icons/ri/user-line";
import axios from "axios";
import RefreshIcon from "@iconify-icons/ri/refresh-line";
import UploadIcon from "@iconify-icons/ri/upload-2-line";
import MicIcon from "@iconify-icons/ri/mic-line";
import AddIcon from "@iconify-icons/ri/add-line";
import DeleteIcon from "@iconify-icons/ri/delete-bin-line";
import FullscreenIcon from "@iconify-icons/ri/fullscreen-line";
import FullscreenExitIcon from "@iconify-icons/ri/fullscreen-exit-line";
import HistoryIcon from "@iconify-icons/ri/history-line";
import SaveIcon from "@iconify-icons/ri/save-3-line";
import MagicIcon from "@iconify-icons/ri/sparkling-line";
import MenuFoldIcon from "@iconify-icons/ri/menu-fold-line";
import MenuUnfoldIcon from "@iconify-icons/ri/menu-unfold-line";
import ArrowLeftDoubleIcon from "@iconify-icons/ri/arrow-left-double-line";
import ArrowRightDoubleIcon from "@iconify-icons/ri/arrow-right-double-line";
import InfoIcon from "@iconify-icons/ri/information-line";
import DownloadIcon from "@iconify-icons/ri/download-2-line";
import { useUserAvatarMap, useUserNameMap } from "@/utils/userNameMap";
import {
  getMeetingRoomPage,
  getMeetingDetail,
  getMeetingPermission,
  uploadMeetingFile,
  updateMeetingFileShared,
  deleteMeetingFile,
  getMeetingDoc,
  getMeetingDocLogs,
  saveMeetingDoc,
  generateMeetingDecisions,
  getSharedMeetingFiles,
  getMeetingAttendees,
  uploadAudioTranscribe,
  submitAudioTranscribeUrl,
  getAudioTranscribeTask,
  getAudioTranscribeTasks,
  type MeetingRole,
  type MeetingRoomBookItem,
  type MeetingRoomFileItem,
  type SharedMeetingFileItem,
  type MeetingAttendeeItem,
  type MeetingRoomDoc,
  type MeetingRoomDocLog,
  type AudioTaskStatus,
  type AudioTranscribeTaskRes
} from "@/api/pmApi";

defineOptions({
  name: "MeetingList"
});

const route = useRoute();
const roleFilter = ref<"" | MeetingRole>("");
const isSuperAdmin = ref(false);
const aiGenerating = ref(false);
const leftCollapsed = ref(false);
const rightCollapsed = ref(false);
const editorMaximized = ref(false);

const getRouteMeetingId = (): number | null => {
  const raw = route.query.id;
  const id = Number(Array.isArray(raw) ? raw[0] : raw);
  return Number.isFinite(id) && id > 0 ? id : null;
};

let pendingRouteMeetingId: number | null = getRouteMeetingId();
const loading = ref(false);
const tableData = ref<MeetingRoomBookItem[]>([]);
const extraSelectedMeeting = ref<MeetingRoomBookItem | null>(null);
const selectedId = ref<number | null>(null);
const pageNo = ref(1);
const pageSize = ref(20);
const total = ref(0);
let requestSeq = 0;

// 文件上传状态
const uploadShared = ref(false);
const uploading = ref(false);
const togglingFileUrl = ref<string | null>(null);
const deletingFileUrl = ref<string | null>(null);

// 会议纪要与决策状态（MongoDB）
const docLoading = ref(false);
const docSaving = ref(false);
const docSummary = ref("");
const docDecisions = ref<string[]>([]);
const docUpdatedAt = ref("");
const docLastUpdatedByName = ref("");
const docLogsVisible = ref(false);
const docLogsLoading = ref(false);
const docLogs = ref<MeetingRoomDocLog[]>([]);
const expandedLogId = ref<string | null>(null);
const aiDecisionDialogVisible = ref(false);
const aiDecisionCandidates = ref<string[]>([]);
const aiDecisionSelected = ref<number[]>([]);
const hoveredDecisionIndex = ref<number | null>(null);
const autoSaveStatus = ref<"" | "pending" | "saving" | "saved" | "error">("");
const autoSaveTimeText = ref("");
const editorRef = shallowRef<IDomEditor>();
const toolbarConfig: Partial<IToolbarConfig> = {
  excludeKeys: ["uploadImage", "uploadVideo", "insertVideo", "fullScreen"]
};
const editorConfig: Partial<IEditorConfig> = {
  placeholder: "请输入会议纪要内容..."
};

const handleEditorCreated = (editor: IDomEditor) => {
  editorRef.value = editor;
  if (!canEditMeeting.value) {
    editor.disable();
  }
};

const toggleEditorMaximize = () => {
  editorMaximized.value = !editorMaximized.value;
};

const escapeHtml = (text: string) => {
  const map: Record<string, string> = {
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  };
  return text.replace(/[&<>"']/g, char => map[char] ?? char);
};

const normalizeSummaryHtml = (html: string) => {
  const trimmed = (html || "").trim();
  if (!trimmed || trimmed === "<p><br></p>") return "";
  return trimmed;
};

let docSeq = 0;
let isHydratingDoc = false;
let lastSavedSnapshot = "";
let autoSaveTimer: ReturnType<typeof setTimeout> | null = null;
const AUTO_SAVE_DELAY_MS = 1500;

const buildDocSnapshot = () =>
  JSON.stringify({
    summary: normalizeSummaryHtml(docSummary.value),
    decisions: docDecisions.value.map(item => item.trim()).filter(Boolean)
  });

const clearAutoSaveTimer = () => {
  if (autoSaveTimer) {
    clearTimeout(autoSaveTimer);
    autoSaveTimer = null;
  }
};

const formatClockTime = () => {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;
};

// 其他用户共享文件列表状态
const sharedLoading = ref(false);
const sharedFiles = ref<SharedMeetingFileItem[]>([]);
const sharedUnavailable = ref(false);
let sharedSeq = 0;

// 参会人员列表状态
const attendeesLoading = ref(false);
const attendees = ref<MeetingAttendeeItem[]>([]);
const attendeesUnavailable = ref(false);
let attendeesSeq = 0;
const avatarMap = useUserAvatarMap();
const userNameMap = useUserNameMap();

// 任务系统单色系：只用主色蓝的深浅表达状态权重（solid > medium > light > muted）
type MeetingStatusTone = "solid" | "medium" | "light" | "muted";

const STATUS_MAP: Record<string, { label: string; tone: MeetingStatusTone }> = {
  SUCCESS: { label: "已预定", tone: "solid" },
  APPROVALING: { label: "审批中", tone: "medium" },
  CANCELLED: { label: "已取消", tone: "muted" },
  REFUSED: { label: "已拒绝", tone: "muted" },
  INIT: { label: "初始", tone: "light" }
};

const RESPONSE_STATUS_MAP: Record<string, string> = {
  accepted: "已接受",
  declined: "已拒绝",
  tentative: "待定",
  needsAction: "未回复"
};

const getStatusMeta = (
  status?: string
): { label: string; tone: MeetingStatusTone } => {
  if (!status) return { label: "-", tone: "muted" };
  return STATUS_MAP[status] || { label: status, tone: "muted" };
};

interface MeetingStatusMeta {
  key:
    | "ongoing"
    | "upcoming"
    | "ended"
    | "approvaling"
    | "cancelled"
    | "refused"
    | "init";
  label: string;
  tone: MeetingStatusTone;
  muted: boolean;
}

const getMeetingStatusMeta = (item: MeetingRoomBookItem): MeetingStatusMeta => {
  const bookStatus = item.bookStatus;
  if (bookStatus === "CANCELLED") {
    return { key: "cancelled", label: "已取消", tone: "muted", muted: true };
  }
  if (bookStatus === "REFUSED") {
    return { key: "refused", label: "已拒绝", tone: "muted", muted: true };
  }
  if (bookStatus === "APPROVALING") {
    return {
      key: "approvaling",
      label: "审批中",
      tone: "medium",
      muted: false
    };
  }
  if (bookStatus === "INIT") {
    return { key: "init", label: "待确认", tone: "light", muted: false };
  }
  // SUCCESS 或空状态：按时间计算实时会议状态
  const now = Date.now();
  const startMs = item.startTime
    ? new Date(item.startTime.replace(" ", "T")).getTime()
    : NaN;
  const endMs = item.endTime
    ? new Date(item.endTime.replace(" ", "T")).getTime()
    : NaN;

  if (!Number.isNaN(startMs) && !Number.isNaN(endMs)) {
    if (now < startMs) {
      return { key: "upcoming", label: "未开始", tone: "light", muted: false };
    }
    if (now >= startMs && now <= endMs) {
      return { key: "ongoing", label: "进行中", tone: "solid", muted: false };
    }
    return { key: "ended", label: "已结束", tone: "muted", muted: true };
  }
  if (!Number.isNaN(startMs)) {
    return now < startMs
      ? { key: "upcoming", label: "未开始", tone: "light", muted: false }
      : { key: "ended", label: "已结束", tone: "muted", muted: true };
  }
  const fallback = getStatusMeta(bookStatus);
  return {
    key: "upcoming",
    label: fallback.label,
    tone: fallback.tone,
    muted: false
  };
};

const getResponseLabel = (status?: string) => {
  if (!status) return "-";
  return RESPONSE_STATUS_MAP[status] || status;
};

const isHost = (row: MeetingRoomBookItem) =>
  Boolean(row.isOrganizer) || row.role === "ORGANIZER";

const formatMeetingTime = (start?: string, end?: string) => {
  if (!start && !end) return "-";
  if (!start) return end || "-";
  if (!end) return start;
  const startDate = start.slice(0, 10);
  const endDate = end.slice(0, 10);
  const startShort = start.slice(0, 16);
  if (startDate === endDate) {
    return `${startShort} ~ ${end.slice(11, 16)}`;
  }
  return `${startShort} ~ ${end.slice(0, 16)}`;
};

const formatDuration = (start?: string, end?: string) => {
  if (!start || !end) return "";
  const startMs = new Date(start.replace(" ", "T")).getTime();
  const endMs = new Date(end.replace(" ", "T")).getTime();
  if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs <= startMs) {
    return "";
  }
  const mins = Math.round((endMs - startMs) / 60000);
  if (mins < 60) return `${mins} 分钟`;
  const hours = Math.floor(mins / 60);
  const rem = mins % 60;
  return rem ? `${hours} 小时 ${rem} 分钟` : `${hours} 小时`;
};

const selectedMeeting = computed<MeetingRoomBookItem | null>(() => {
  if (selectedId.value === null) return null;
  const inList = tableData.value.find(item => item.id === selectedId.value);
  if (inList) return inList;
  if (extraSelectedMeeting.value?.id === selectedId.value) {
    return extraSelectedMeeting.value;
  }
  return null;
});

const EDIT_WINDOW_DAYS = 7;
const EDIT_WINDOW_MS = EDIT_WINDOW_DAYS * 24 * 60 * 60 * 1000;

const meetingEditState = computed(() => {
  const item = selectedMeeting.value;
  if (!item) {
    return { canEdit: false, reason: "", graceTip: "" };
  }
  if (item.participated === false) {
    return {
      canEdit: false,
      reason: "您未参与此会议，当前为只读旁观模式",
      graceTip: ""
    };
  }
  if (item.bookStatus === "CANCELLED") {
    return {
      canEdit: false,
      reason: "会议已取消，当前为只读状态",
      graceTip: ""
    };
  }
  if (item.bookStatus === "REFUSED") {
    return {
      canEdit: false,
      reason: "会议已拒绝，当前为只读状态",
      graceTip: ""
    };
  }
  if (item.editable === false) {
    return {
      canEdit: false,
      reason: `会议结束已超过 ${EDIT_WINDOW_DAYS} 天，内容已归档为只读状态`,
      graceTip: ""
    };
  }
  const endMs = item.endTime
    ? new Date(item.endTime.replace(" ", "T")).getTime()
    : NaN;
  if (Number.isNaN(endMs)) {
    return { canEdit: true, reason: "", graceTip: "" };
  }
  const now = Date.now();
  const deadline = endMs + EDIT_WINDOW_MS;
  if (now <= endMs) {
    return { canEdit: true, reason: "", graceTip: "" };
  }
  if (now <= deadline) {
    const remainMs = deadline - now;
    const days = Math.floor(remainMs / (24 * 60 * 60 * 1000));
    const hours = Math.floor(
      (remainMs % (24 * 60 * 60 * 1000)) / (60 * 60 * 1000)
    );
    const remainText =
      days > 0
        ? `${days} 天 ${hours} 小时`
        : hours > 0
          ? `${hours} 小时`
          : "不足 1 小时";
    return {
      canEdit: true,
      reason: "",
      graceTip: `会议已结束，可在 7 天内补充编辑（剩余 ${remainText}）`
    };
  }
  return {
    canEdit: false,
    reason: `会议结束已超过 ${EDIT_WINDOW_DAYS} 天，内容已归档为只读状态`,
    graceTip: ""
  };
});

const canEditMeeting = computed(() => meetingEditState.value.canEdit);

const parsedFiles = computed<MeetingRoomFileItem[]>(() => {
  const raw = selectedMeeting.value?.fileUrls;
  if (!raw) return [];
  if (Array.isArray(raw)) return raw as MeetingRoomFileItem[];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
});

const getFileName = (url?: string) => {
  if (!url) return "未命名文件";
  try {
    const pathname = new URL(url).pathname;
    const name = pathname.split("/").pop();
    return name ? decodeURIComponent(name) : url;
  } catch {
    return url.split("/").pop() || url;
  }
};

const triggerFileDownload = (url: string, name: string, newWindow = false) => {
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  if (newWindow) {
    link.target = "_blank";
    link.rel = "noopener noreferrer";
  }
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
};

// 对齐任务系统附件：点击文件直接下载（blob 下载 + 下载中/完成提示），不跳转当前页
const handleDownloadFile = async (url?: string) => {
  if (!url) return;
  const fileName = getFileName(url);
  const messageInfo = ElMessage({
    message: `正在下载 ${fileName}，请稍后...`,
    type: "info",
    duration: 0
  });
  try {
    const res = await axios.get(url, { responseType: "blob", timeout: 0 });
    const blob = res.data instanceof Blob ? res.data : new Blob([res.data]);
    const objectUrl = URL.createObjectURL(blob);
    triggerFileDownload(objectUrl, fileName);
    setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
    ElMessage.success(`文件 ${fileName} 下载完成`);
  } catch (err) {
    console.error("下载文件失败:", err);
    // 无法直接下载时改为新窗口打开，避免当前页被替换
    triggerFileDownload(url, fileName, true);
    ElMessage.warning("无法直接下载，已在新窗口打开文件");
  } finally {
    messageInfo.close();
  }
};

const loadMeetingDetailFallback = async (targetId: number) => {
  try {
    const res: any = await getMeetingDetail(targetId);
    if (res && res.success === false) {
      ElMessage.error(res.msg || "未找到该会议或无权限查看");
      return false;
    }
    const detail: MeetingRoomBookItem | null = res?.data || null;
    if (detail && detail.id) {
      extraSelectedMeeting.value = detail;
      selectedId.value = detail.id;
      return true;
    }
    return false;
  } catch (err: any) {
    console.error("获取单条会议详情失败:", err);
    ElMessage.error(err?.message || "获取会议详情失败");
    return false;
  }
};

const fetchMeetings = async () => {
  const seq = ++requestSeq;
  loading.value = true;
  try {
    const params: { role?: MeetingRole; pageNo: number; pageSize: number } = {
      pageNo: pageNo.value,
      pageSize: pageSize.value
    };
    if (roleFilter.value) {
      params.role = roleFilter.value;
    }
    const res: any = await getMeetingRoomPage(params);
    if (seq !== requestSeq) return;
    if (res && res.success === false) {
      ElMessage.error(res.msg || "获取会议列表失败");
      tableData.value = [];
      total.value = 0;
      selectedId.value = null;
      return;
    }
    const records: MeetingRoomBookItem[] = res?.data?.records || [];
    tableData.value = records;
    total.value = res?.data?.total || 0;

    if (pendingRouteMeetingId !== null) {
      const targetId = pendingRouteMeetingId;
      pendingRouteMeetingId = null;
      const target = records.find(item => item.id === targetId);
      if (target) {
        extraSelectedMeeting.value = null;
        selectedId.value = target.id;
      } else {
        const loaded = await loadMeetingDetailFallback(targetId);
        if (!loaded) {
          selectedId.value = records.length > 0 ? records[0].id : null;
        }
      }
    } else if (records.length === 0) {
      selectedId.value = null;
    } else if (
      !records.some(item => item.id === selectedId.value) &&
      extraSelectedMeeting.value?.id !== selectedId.value
    ) {
      selectedId.value = records[0].id;
    }
  } catch (err: any) {
    if (seq !== requestSeq) return;
    console.error("获取会议列表失败:", err);
    ElMessage.error(err?.message || "获取会议列表失败");
  } finally {
    if (seq === requestSeq) {
      loading.value = false;
    }
  }
};

const isAttendeeHost = (person: MeetingAttendeeItem) =>
  Boolean(person.isOrganizer) || person.role === "ORGANIZER";

const sortedAttendees = computed<MeetingAttendeeItem[]>(() => {
  return [...attendees.value].sort((a, b) => {
    const ah = isAttendeeHost(a) ? 0 : 1;
    const bh = isAttendeeHost(b) ? 0 : 1;
    return ah - bh;
  });
});

const getAttendeeName = (person: MeetingAttendeeItem) =>
  person.displayName ||
  userNameMap.value.get(String(person.userId || "")) ||
  person.userId ||
  "参会人";

const getAvatarChar = (person: MeetingAttendeeItem) => {
  const name = (
    person.displayName ||
    userNameMap.value.get(String(person.userId || "")) ||
    ""
  ).trim();
  return name ? name.slice(0, 1).toUpperCase() : "人";
};

const getAttendeeAvatar = (person: MeetingAttendeeItem) => {
  const direct = person.avatar || person.avatarUrl;
  if (direct) return direct;
  return (
    avatarMap.value.get(String(person.userId || "")) ||
    avatarMap.value.get(String(person.unionId || "")) ||
    ""
  );
};

const fetchAttendees = async (meetingRoomBookId: number) => {
  const seq = ++attendeesSeq;
  attendeesLoading.value = true;
  attendeesUnavailable.value = false;
  attendees.value = [];
  try {
    const res: any = await getMeetingAttendees(meetingRoomBookId);
    if (seq !== attendeesSeq) return;
    const list = res?.data;
    attendees.value = Array.isArray(list) ? list : [];
  } catch (err: any) {
    if (seq !== attendeesSeq) return;
    attendeesUnavailable.value = true;
    console.warn("获取参会人员失败（请确认后端接口已上线）:", err);
  } finally {
    if (seq === attendeesSeq) {
      attendeesLoading.value = false;
    }
  }
};

const fetchSharedFiles = async (meetingRoomBookId: number) => {
  const seq = ++sharedSeq;
  sharedLoading.value = true;
  sharedUnavailable.value = false;
  sharedFiles.value = [];
  try {
    const res: any = await getSharedMeetingFiles(meetingRoomBookId);
    if (seq !== sharedSeq) return;
    const list = res?.data;
    sharedFiles.value = Array.isArray(list) ? list : [];
  } catch (err: any) {
    if (seq !== sharedSeq) return;
    sharedUnavailable.value = true;
    console.warn("获取他人共享文件失败（请确认后端接口已上线）:", err);
  } finally {
    if (seq === sharedSeq) {
      sharedLoading.value = false;
    }
  }
};

const fetchDoc = async (meetingRoomBookId: number) => {
  clearAutoSaveTimer();
  const seq = ++docSeq;
  isHydratingDoc = true;
  docLoading.value = true;
  autoSaveStatus.value = "";
  autoSaveTimeText.value = "";
  docSummary.value = "";
  docDecisions.value = [];
  docUpdatedAt.value = "";
  docLastUpdatedByName.value = "";
  try {
    const res: any = await getMeetingDoc(meetingRoomBookId);
    if (seq !== docSeq) return;
    const doc: MeetingRoomDoc | null = res?.data || null;
    if (doc) {
      docSummary.value = doc.summary || "";
      docDecisions.value = Array.isArray(doc.decisions)
        ? [...doc.decisions]
        : [];
      docUpdatedAt.value = doc.updatedAt || doc.createdAt || "";
      docLastUpdatedByName.value =
        doc.lastUpdatedByName || doc.lastUpdatedBy || "";
    }
    lastSavedSnapshot = buildDocSnapshot();
  } catch (err: any) {
    if (seq !== docSeq) return;
    console.error("获取会议纪要失败:", err);
    ElMessage.error(err?.message || "获取会议纪要失败");
    lastSavedSnapshot = buildDocSnapshot();
  } finally {
    if (seq === docSeq) {
      docLoading.value = false;
      await nextTick();
      isHydratingDoc = false;
    }
  }
};

const handleToggleFileShared = async (
  file: MeetingRoomFileItem,
  nextShared: boolean
) => {
  const current = selectedMeeting.value;
  if (!current || !file.url || !canEditMeeting.value) return;
  togglingFileUrl.value = file.url;
  try {
    const res: any = await updateMeetingFileShared({
      meetingRoomBookId: current.id,
      url: file.url,
      shared: nextShared
    });
    const updated: MeetingRoomFileItem | undefined = res?.data;
    const nextFiles = parsedFiles.value.map(item =>
      item.url === file.url
        ? { ...item, shared: updated?.shared ?? nextShared }
        : item
    );
    current.fileUrls = JSON.stringify(nextFiles);
    ElMessage.success(nextShared ? "已设为全员共享" : "已设为仅自己可见");
  } catch (err: any) {
    console.error("切换文件共享状态失败:", err);
    ElMessage.error(err?.message || "切换共享状态失败");
  } finally {
    togglingFileUrl.value = null;
  }
};

const handleDeleteFile = async (file: MeetingRoomFileItem) => {
  const current = selectedMeeting.value;
  if (!current || !file.url || !canEditMeeting.value) return;
  deletingFileUrl.value = file.url;
  try {
    await deleteMeetingFile({
      meetingRoomBookId: current.id,
      url: file.url
    });
    const nextFiles = parsedFiles.value.filter(item => item.url !== file.url);
    current.fileUrls = JSON.stringify(nextFiles);
    ElMessage.success("文件已删除");
  } catch (err: any) {
    console.error("删除文件失败:", err);
    ElMessage.error(err?.message || "删除文件失败");
  } finally {
    deletingFileUrl.value = null;
  }
};

const confirmDeleteFile = (file: MeetingRoomFileItem) => {
  const current = selectedMeeting.value;
  if (!current || !file.url || !canEditMeeting.value) return;
  const fileName = getFileName(file.url);
  ElMessageBox.confirm(
    `确定删除文件「${escapeHtml(fileName)}」吗？<br/><br/>` +
      `<div style="color:#f56c6c;font-weight:600;">⚠️ 删除后不可恢复。</div>`,
    "删除确认",
    {
      type: "warning",
      confirmButtonText: "删除",
      cancelButtonText: "取消",
      dangerouslyUseHTMLString: true
    }
  )
    .then(() => handleDeleteFile(file))
    .catch(() => {});
};

const handleUploadFile = async (options: UploadRequestOptions) => {
  const current = selectedMeeting.value;
  if (!current || !canEditMeeting.value) return;
  uploading.value = true;
  try {
    const formData = new FormData();
    formData.append("meetingRoomBookId", String(current.id));
    formData.append("file", options.file);
    formData.append("shared", String(uploadShared.value));
    const res: any = await uploadMeetingFile(formData);
    const uploaded: MeetingRoomFileItem | undefined = res?.data;
    if (uploaded) {
      const nextFiles = [...parsedFiles.value, uploaded];
      current.fileUrls = JSON.stringify(nextFiles);
    }
    ElMessage.success("文件上传成功");
    options.onSuccess?.(res);
  } catch (err: any) {
    console.error("文件上传失败:", err);
    ElMessage.error(err?.message || "文件上传失败");
    options.onError?.(err);
  } finally {
    uploading.value = false;
  }
};

const fetchDocLogs = async () => {
  const current = selectedMeeting.value;
  if (!current) return;
  docLogsLoading.value = true;
  try {
    const res: any = await getMeetingDocLogs(current.id);
    docLogs.value = Array.isArray(res?.data) ? res.data : [];
  } catch (err: any) {
    console.error("获取纪要历史记录失败:", err);
    ElMessage.error(err?.message || "获取历史记录失败");
    docLogs.value = [];
  } finally {
    docLogsLoading.value = false;
  }
};

const openDocLogsDrawer = () => {
  expandedLogId.value = null;
  docLogsVisible.value = true;
  fetchDocLogs();
};

const toggleLogDetail = (id?: string) => {
  if (!id) return;
  expandedLogId.value = expandedLogId.value === id ? null : id;
};

const stripHtmlSummary = (html?: string) => {
  if (!html) return "（空）";
  const text = html
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return text || "（空）";
};

const handleGenerateDecisions = async () => {
  const current = selectedMeeting.value;
  if (!current || !canEditMeeting.value) return;
  const plainText = (
    editorRef.value?.getText?.() || docSummary.value.replace(/<[^>]+>/g, " ")
  ).trim();
  if (!plainText) {
    ElMessage.warning("请先填写会议纪要内容");
    return;
  }
  aiGenerating.value = true;
  try {
    const res: any = await generateMeetingDecisions({
      meetingRoomBookId: current.id,
      summary: plainText
    });
    if (res && res.success === false) {
      ElMessage.error(res.msg || "AI 生成决策失败");
      return;
    }
    const generated: string[] = Array.isArray(res?.data) ? res.data : [];
    const cleaned = Array.from(
      new Set(generated.map(item => String(item).trim()).filter(Boolean))
    );
    if (cleaned.length === 0) {
      ElMessage.info("未从会议纪要中提取到明确的决策与共识");
      return;
    }
    const existingSet = new Set(docDecisions.value.map(i => i.trim()));
    const candidates = cleaned.filter(item => !existingSet.has(item));
    if (candidates.length === 0) {
      ElMessage.info("生成的决策与共识已存在于列表中");
      return;
    }
    // 先生成候选列表，弹窗让用户自己勾选（默认全选）
    aiDecisionCandidates.value = candidates;
    aiDecisionSelected.value = candidates.map((_, index) => index);
    aiDecisionDialogVisible.value = true;
  } catch (err: any) {
    console.error("AI 生成决策失败:", err);
    ElMessage.error(err?.message || "AI 生成决策失败");
  } finally {
    aiGenerating.value = false;
  }
};

const confirmAiDecisions = () => {
  const selected = aiDecisionCandidates.value.filter((_, index) =>
    aiDecisionSelected.value.includes(index)
  );
  if (selected.length === 0) {
    ElMessage.warning("请至少勾选一条决策与共识");
    return;
  }
  docDecisions.value.push(...selected);
  aiDecisionDialogVisible.value = false;
  ElMessage.success(`已添加 ${selected.length} 条决策与共识`);
};

/* ======================= 语音转文字（会议录音转写） ======================= */

const ASR_ALLOWED_EXTS = ["mp3", "wav", "flac", "m4a", "ogg"];
const ASR_SUPPORTED_ACCEPT = ".mp3,.wav,.flac,.m4a,.ogg";
const ASR_MAX_SIZE_MB = 100;
const ASR_MAX_SIZE_BYTES = ASR_MAX_SIZE_MB * 1024 * 1024;
const ASR_POLL_INTERVAL_MS = 3000;
const ASR_POLL_MAX_INTERVAL_MS = 5000;
const ASR_POLL_MAX_FAILURES = 5;
const ASR_PAGE_SIZE = 20;

type AsrTagType = "primary" | "success" | "danger" | "info" | "warning";
type AsrApplyMode = "append" | "overwrite";
type AsrSubmitMode = "file" | "url";

const asrDialogVisible = ref(false);
const asrSubmitMode = ref<AsrSubmitMode>("file");
const asrUploading = ref(false);
const asrUploadPercent = ref(0);
const asrUrlSubmitting = ref(false);
const asrAudioUrl = ref("");
const asrTasksLoading = ref(false);
const asrDetailLoading = ref(false);
const asrPollError = ref("");
const asrTasks = ref<AudioTranscribeTaskRes[]>([]);
const asrSelectedTaskId = ref<string | null>(null);

const asrApplyDialogVisible = ref(false);
const asrApplyTask = ref<AudioTranscribeTaskRes | null>(null);
const asrApplyMode = ref<AsrApplyMode>("append");
const asrApplyDecisionCandidates = ref<string[]>([]);
const asrApplyDecisionSelected = ref<number[]>([]);

let asrPollTimer: ReturnType<typeof setTimeout> | null = null;
let asrPollTaskId: string | null = null;
let asrPollFailures = 0;
let asrPollInterval = ASR_POLL_INTERVAL_MS;
let asrListSeq = 0;
let asrUploadSeq = 0;
let asrAutoPreviewTaskId: string | null = null;

const asrTask = computed<AudioTranscribeTaskRes | null>(() => {
  if (!asrSelectedTaskId.value) return null;
  return (
    asrTasks.value.find(item => item.taskId === asrSelectedTaskId.value) || null
  );
});

const asrRunningTask = computed<AudioTranscribeTaskRes | null>(
  () =>
    asrTasks.value.find(
      item => item.status === "PENDING" || item.status === "RUNNING"
    ) || null
);

const asrIsActive = computed(() => Boolean(asrRunningTask.value));
const asrSubmitting = computed(
  () => asrUploading.value || asrUrlSubmitting.value
);
const hasExistingSummary = computed(() =>
  Boolean(normalizeSummaryHtml(docSummary.value))
);

const isAsrStatusActive = (status?: AudioTaskStatus | string) =>
  status === "PENDING" || status === "RUNNING";

const asrStatusTagType = (status?: AudioTaskStatus | string): AsrTagType => {
  if (status === "DONE") return "success";
  if (status === "FAILED") return "danger";
  if (status === "RUNNING") return "primary";
  return "info";
};

const formatAsrTime = (value?: string | null) => {
  if (!value) return "";
  return value.replace("T", " ").slice(0, 16);
};

const getAsrFileExt = (fileName: string) => {
  const index = fileName.lastIndexOf(".");
  return index >= 0 ? fileName.slice(index + 1).toLowerCase() : "";
};

const getApiErrorMessage = (err: any, fallback: string) => {
  const data = err?.response?.data;
  const message = data?.msg || data?.message || err?.msg;
  if (message) return String(message);
  const raw = err?.message ? String(err.message) : "";
  if (raw && !raw.startsWith("Request failed with status code")) return raw;
  return fallback;
};

const assertApiSuccess = (res: any, fallback: string) => {
  if (res && res.success === false) {
    throw new Error(res.msg || fallback);
  }
  return res;
};

// 把模型返回的纯文本纪要转成 wangEditor 可识别的 HTML（保留段落、小节标题与加粗）
const transcriptToHtml = (text: string) => {
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  const headingPattern = /^(?:[一二三四五六七八九十]+[、.．]|#{1,6}\s+)/;
  const parts: string[] = [];
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;
    const isHeading = headingPattern.test(line);
    const content = escapeHtml(line.replace(/^#{1,6}\s+/, "")).replace(
      /\*\*(.+?)\*\*/g,
      "<strong>$1</strong>"
    );
    parts.push(
      isHeading ? `<p><strong>${content}</strong></p>` : `<p>${content}</p>`
    );
  }
  return parts.join("");
};

const stopAsrPolling = () => {
  if (asrPollTimer) {
    clearTimeout(asrPollTimer);
    asrPollTimer = null;
  }
  asrPollTaskId = null;
};

const mergeAsrTask = (task: AudioTranscribeTaskRes) => {
  const index = asrTasks.value.findIndex(item => item.taskId === task.taskId);
  if (index >= 0) {
    const next = [...asrTasks.value];
    next[index] = { ...next[index], ...task };
    asrTasks.value = next;
  } else {
    asrTasks.value = [task, ...asrTasks.value];
  }
};

const scheduleAsrPoll = (taskId: string, delay: number) => {
  if (asrPollTimer) clearTimeout(asrPollTimer);
  asrPollTimer = setTimeout(() => {
    asrPollTimer = null;
    pollAsrTask(taskId);
  }, delay);
};

const handleAsrTaskUpdate = (task: AudioTranscribeTaskRes) => {
  mergeAsrTask(task);
  if (task.status === "DONE") {
    if (asrAutoPreviewTaskId === task.taskId) {
      asrAutoPreviewTaskId = null;
      if (asrDialogVisible.value) {
        openAsrApplyDialog(task);
      } else {
        ElMessage.success("录音转写已完成，可在「录音转文字」中查看并回填");
      }
    } else if (
      asrDialogVisible.value &&
      asrSelectedTaskId.value === task.taskId
    ) {
      ElMessage.success("录音转写已完成");
    }
  } else if (task.status === "FAILED") {
    if (asrAutoPreviewTaskId === task.taskId) {
      asrAutoPreviewTaskId = null;
    }
    const message = task.errorMessage || "录音转写失败";
    asrPollError.value = message;
    ElMessage.error(message);
  }
};

const pollAsrTask = async (taskId: string) => {
  if (asrPollTaskId !== taskId) return;
  try {
    const res: any = await getAudioTranscribeTask(taskId);
    if (asrPollTaskId !== taskId) return;
    assertApiSuccess(res, "查询转写进度失败");
    const task: AudioTranscribeTaskRes | undefined = res?.data;
    if (!task) {
      throw new Error("查询转写进度失败");
    }
    asrPollFailures = 0;
    asrPollInterval = ASR_POLL_INTERVAL_MS;
    asrPollError.value = "";
    handleAsrTaskUpdate(task);
    if (isAsrStatusActive(task.status)) {
      scheduleAsrPoll(taskId, asrPollInterval);
    } else {
      stopAsrPolling();
    }
  } catch (err: any) {
    if (asrPollTaskId !== taskId) return;
    asrPollFailures += 1;
    if (asrPollFailures >= ASR_POLL_MAX_FAILURES) {
      asrPollError.value = getApiErrorMessage(
        err,
        "查询转写进度失败，请稍后重试"
      );
      stopAsrPolling();
      return;
    }
    asrPollInterval = Math.min(
      asrPollInterval + 1000,
      ASR_POLL_MAX_INTERVAL_MS
    );
    scheduleAsrPoll(taskId, asrPollInterval);
  }
};

const startAsrPolling = (taskId: string) => {
  stopAsrPolling();
  asrPollTaskId = taskId;
  asrPollFailures = 0;
  asrPollInterval = ASR_POLL_INTERVAL_MS;
  asrPollError.value = "";
  scheduleAsrPoll(taskId, 0);
};

const retryAsrPoll = () => {
  if (!asrTask.value || !isAsrStatusActive(asrTask.value.status)) return;
  startAsrPolling(asrTask.value.taskId);
};

const fetchAsrTaskDetail = async (taskId: string, silent = false) => {
  try {
    const res: any = await getAudioTranscribeTask(taskId);
    assertApiSuccess(res, "获取转写结果失败");
    const task: AudioTranscribeTaskRes | undefined = res?.data;
    if (!task?.taskId) return null;
    const currentId = selectedMeeting.value?.id;
    if (
      currentId != null &&
      task.meetingRoomBookId != null &&
      task.meetingRoomBookId !== currentId
    ) {
      return null;
    }
    mergeAsrTask(task);
    return task;
  } catch (err: any) {
    if (!silent) {
      ElMessage.error(getApiErrorMessage(err, "获取转写结果失败"));
    }
    return null;
  }
};

const fetchAsrTasks = async (
  meetingId: number,
  options?: { silent?: boolean }
) => {
  const seq = ++asrListSeq;
  asrTasksLoading.value = true;
  try {
    const res: any = await getAudioTranscribeTasks(ASR_PAGE_SIZE);
    assertApiSuccess(res, "获取转写记录失败");
    if (seq !== asrListSeq || selectedMeeting.value?.id !== meetingId) return;
    const list: AudioTranscribeTaskRes[] = Array.isArray(res?.data)
      ? res.data
      : [];
    const mine = list.filter(task => task.meetingRoomBookId === meetingId);
    const prevMap = new Map(asrTasks.value.map(task => [task.taskId, task]));
    const merged = mine.map(task => {
      const prev = prevMap.get(task.taskId);
      if (!prev) return task;
      // 列表接口不签发 audioSignedUrl，合并时保留已拿到的签名地址与结果详情
      return {
        ...prev,
        ...task,
        audioSignedUrl: task.audioSignedUrl ?? prev.audioSignedUrl,
        transcript: task.transcript ?? prev.transcript,
        decisions: task.decisions ?? prev.decisions,
        errorMessage: task.errorMessage ?? prev.errorMessage
      };
    });
    asrTasks.value = merged;
    if (
      !asrSelectedTaskId.value ||
      !merged.some(item => item.taskId === asrSelectedTaskId.value)
    ) {
      const active = merged.find(item => isAsrStatusActive(item.status));
      const preferred = active || merged[0] || null;
      asrSelectedTaskId.value = preferred?.taskId ?? null;
    }
    const active = merged.find(item => isAsrStatusActive(item.status));
    if (active && asrPollTaskId !== active.taskId) {
      startAsrPolling(active.taskId);
    }
  } catch (err: any) {
    if (!options?.silent) {
      console.error("获取转写记录失败:", err);
      ElMessage.error(getApiErrorMessage(err, "获取转写记录失败"));
    }
  } finally {
    if (seq === asrListSeq) {
      asrTasksLoading.value = false;
    }
  }
};

const beforeAsrUpload = (rawFile: File) => {
  if (!selectedMeeting.value || !canEditMeeting.value) {
    ElMessage.warning("当前会议不可编辑，无法使用录音转文字");
    return false;
  }
  const ext = getAsrFileExt(rawFile.name || "");
  if (!ASR_ALLOWED_EXTS.includes(ext)) {
    ElMessage.warning(`仅支持 ${ASR_ALLOWED_EXTS.join(" / ")} 格式的音频文件`);
    return false;
  }
  if (rawFile.size <= 0) {
    ElMessage.warning("音频文件不能为空");
    return false;
  }
  if (rawFile.size > ASR_MAX_SIZE_BYTES) {
    ElMessage.warning(`音频文件大小不能超过 ${ASR_MAX_SIZE_MB}MB`);
    return false;
  }
  return true;
};

const handleAsrUpload = async (options: UploadRequestOptions) => {
  const current = selectedMeeting.value;
  if (!current || !canEditMeeting.value) return;
  if (asrUploading.value || asrUrlSubmitting.value) return;
  if (asrRunningTask.value) {
    ElMessage.warning("当前有转写任务正在进行，请等待完成后再上传");
    return;
  }
  const file = options.file;
  const ext = getAsrFileExt(file.name || "");
  const meetingId = current.id;
  const seq = ++asrUploadSeq;
  asrUploading.value = true;
  asrUploadPercent.value = 0;
  asrPollError.value = "";
  try {
    const res: any = await uploadAudioTranscribe(
      {
        file,
        meetingRoomBookId: meetingId,
        withSummary: true,
        format: ext || undefined
      },
      percent => {
        if (seq === asrUploadSeq) {
          asrUploadPercent.value = percent;
        }
      }
    );
    assertApiSuccess(res, "提交转写失败");
    if (seq !== asrUploadSeq || selectedMeeting.value?.id !== meetingId) {
      return;
    }
    const task: AudioTranscribeTaskRes | undefined = res?.data;
    if (!task?.taskId) {
      throw new Error("转写任务创建失败");
    }
    mergeAsrTask(task);
    asrSelectedTaskId.value = task.taskId;
    asrAutoPreviewTaskId = task.taskId;
    options.onSuccess?.(res);
    ElMessage.success("音频已上传，正在转写");
    if (isAsrStatusActive(task.status)) {
      startAsrPolling(task.taskId);
    } else {
      handleAsrTaskUpdate(task);
    }
  } catch (err: any) {
    if (seq !== asrUploadSeq) return;
    ElMessage.error(getApiErrorMessage(err, "上传音频失败"));
    options.onError?.(err);
  } finally {
    if (seq === asrUploadSeq) {
      asrUploading.value = false;
    }
  }
};

const handleAsrUrlSubmit = async () => {
  const current = selectedMeeting.value;
  if (!current || !canEditMeeting.value) return;
  if (asrUrlSubmitting.value || asrUploading.value) return;
  if (asrRunningTask.value) {
    ElMessage.warning("当前有转写任务正在进行，请等待完成后再提交");
    return;
  }
  const rawUrl = asrAudioUrl.value.trim();
  if (!rawUrl) {
    ElMessage.warning("请输入公网音频链接");
    return;
  }
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    ElMessage.warning("请输入正确的 http/https 音频地址");
    return;
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    ElMessage.warning("音频链接仅支持 http/https 公网地址");
    return;
  }
  const ext = getAsrFileExt((parsed.pathname || "").replace(/\/+$/, ""));
  if (!ASR_ALLOWED_EXTS.includes(ext)) {
    ElMessage.warning(
      `无法从链接识别音频格式，链接需以 ${ASR_ALLOWED_EXTS.join(" / ")} 结尾`
    );
    return;
  }
  const meetingId = current.id;
  const seq = ++asrUploadSeq;
  asrUrlSubmitting.value = true;
  asrPollError.value = "";
  try {
    const res: any = await submitAudioTranscribeUrl({
      audioUrl: rawUrl,
      format: ext,
      withSummary: true,
      meetingRoomBookId: meetingId
    });
    assertApiSuccess(res, "提交转写失败");
    if (seq !== asrUploadSeq || selectedMeeting.value?.id !== meetingId) {
      return;
    }
    const task: AudioTranscribeTaskRes | undefined = res?.data;
    if (!task?.taskId) {
      throw new Error("转写任务创建失败");
    }
    mergeAsrTask(task);
    asrSelectedTaskId.value = task.taskId;
    asrAutoPreviewTaskId = task.taskId;
    asrAudioUrl.value = "";
    ElMessage.success("音频链接已提交，正在转写");
    if (isAsrStatusActive(task.status)) {
      startAsrPolling(task.taskId);
    } else {
      handleAsrTaskUpdate(task);
    }
  } catch (err: any) {
    if (seq !== asrUploadSeq) return;
    ElMessage.error(getApiErrorMessage(err, "提交转写失败"));
  } finally {
    if (seq === asrUploadSeq) {
      asrUrlSubmitting.value = false;
    }
  }
};

const handleSelectAsrTask = async (task: AudioTranscribeTaskRes) => {
  if (!task?.taskId) return;
  asrSelectedTaskId.value = task.taskId;
  asrPollError.value = "";
  if (isAsrStatusActive(task.status)) {
    if (asrPollTaskId !== task.taskId) {
      startAsrPolling(task.taskId);
    }
    return;
  }
  if (!task.audioSignedUrl || !task.transcript) {
    asrDetailLoading.value = true;
    try {
      await fetchAsrTaskDetail(task.taskId);
    } finally {
      asrDetailLoading.value = false;
    }
  }
};

const openAsrDialog = async () => {
  const current = selectedMeeting.value;
  if (!current) return;
  asrDialogVisible.value = true;
  asrPollError.value = "";
  await fetchAsrTasks(current.id, { silent: true });
  const selected = asrTask.value;
  if (
    selected &&
    !isAsrStatusActive(selected.status) &&
    !selected.audioSignedUrl
  ) {
    fetchAsrTaskDetail(selected.taskId, true);
  }
};

const openAsrApplyDialog = async (target?: AudioTranscribeTaskRes | null) => {
  let task = target || asrTask.value;
  if (!task || task.status !== "DONE") return;
  if (!selectedMeeting.value || !canEditMeeting.value) {
    ElMessage.warning("当前会议不可编辑，无法回填会议纪要");
    return;
  }
  if (!task.transcript || !task.transcript.trim()) {
    const detail = await fetchAsrTaskDetail(task.taskId, true);
    const latest =
      detail ||
      asrTasks.value.find(item => item.taskId === task!.taskId) ||
      null;
    if (!latest?.transcript || !latest.transcript.trim()) {
      ElMessage.warning("本次转写结果为空，无法回填");
      return;
    }
    task = latest;
  }
  asrApplyTask.value = task;
  asrApplyMode.value = hasExistingSummary.value ? "append" : "overwrite";
  const candidates = Array.from(
    new Set(
      (task.decisions || [])
        .map(item => String(item || "").trim())
        .filter(Boolean)
    )
  );
  const existingDecisions = new Set(
    docDecisions.value.map(item => (item || "").trim()).filter(Boolean)
  );
  const filtered = candidates.filter(item => !existingDecisions.has(item));
  asrApplyDecisionCandidates.value = filtered;
  asrApplyDecisionSelected.value = filtered.map((_, index) => index);
  asrApplyDialogVisible.value = true;
  if (!task.audioSignedUrl) {
    // 详情接口会重新签发 2 小时有效的回放地址，拿到后刷新弹窗里的播放器
    fetchAsrTaskDetail(task.taskId, true).then(detail => {
      if (detail && asrApplyTask.value?.taskId === detail.taskId) {
        asrApplyTask.value = {
          ...asrApplyTask.value,
          ...detail
        };
      }
    });
  }
};

const confirmAsrApply = () => {
  const task = asrApplyTask.value;
  if (!task || !canEditMeeting.value) return;
  const transcript = (task.transcript || "").trim();
  if (!transcript) {
    ElMessage.warning("转写结果为空，无法回填");
    return;
  }
  const html = transcriptToHtml(transcript);
  const existingHtml = normalizeSummaryHtml(docSummary.value);
  if (existingHtml && asrApplyMode.value === "append") {
    docSummary.value = `${existingHtml}<p><br></p>${html}`;
  } else {
    docSummary.value = html;
  }
  const selectedDecisions = asrApplyDecisionCandidates.value.filter(
    (_, index) => asrApplyDecisionSelected.value.includes(index)
  );
  if (selectedDecisions.length > 0) {
    const existingDecisions = new Set(
      docDecisions.value.map(item => (item || "").trim()).filter(Boolean)
    );
    const toAdd = selectedDecisions.filter(
      item => !existingDecisions.has(item.trim())
    );
    if (toAdd.length > 0) {
      docDecisions.value.push(...toAdd);
    }
  }
  asrApplyDialogVisible.value = false;
  asrApplyTask.value = null;
  asrDialogVisible.value = false;
  ElMessage.success("转写结果已回填到会议纪要");
};

const resetAsrState = () => {
  stopAsrPolling();
  asrListSeq++;
  asrUploadSeq++;
  asrAutoPreviewTaskId = null;
  asrSubmitMode.value = "file";
  asrUploading.value = false;
  asrUploadPercent.value = 0;
  asrUrlSubmitting.value = false;
  asrAudioUrl.value = "";
  asrTasksLoading.value = false;
  asrDetailLoading.value = false;
  asrPollError.value = "";
  asrTasks.value = [];
  asrSelectedTaskId.value = null;
  asrDialogVisible.value = false;
  asrApplyDialogVisible.value = false;
  asrApplyTask.value = null;
  asrApplyDecisionCandidates.value = [];
  asrApplyDecisionSelected.value = [];
};

const fetchPermission = async () => {
  try {
    const res: any = await getMeetingPermission();
    isSuperAdmin.value = Boolean(res?.data?.isSuperAdmin);
  } catch {
    isSuperAdmin.value = false;
  }
};

const addDecision = () => {
  docDecisions.value.push("");
};

const removeDecision = (index: number) => {
  const content = (docDecisions.value[index] || "").trim();
  const brief = content
    ? `「${escapeHtml(
        content.length > 30 ? `${content.slice(0, 30)}…` : content
      )}」`
    : `第 ${index + 1} 条`;
  ElMessageBox.confirm(
    `确定删除决策与共识${brief}吗？<br/><br/>` +
      `<div style="color:#f56c6c;font-weight:600;">⚠️ 删除后不可恢复，并会自动保存。</div>`,
    "删除确认",
    {
      type: "warning",
      confirmButtonText: "删除",
      cancelButtonText: "取消",
      dangerouslyUseHTMLString: true
    }
  )
    .then(() => {
      docDecisions.value.splice(index, 1);
      hoveredDecisionIndex.value = null;
    })
    .catch(() => {});
};

const saveDocInternal = async (isAuto: boolean) => {
  const current = selectedMeeting.value;
  if (!current || !canEditMeeting.value || docLoading.value) return;
  clearAutoSaveTimer();
  const snapshot = buildDocSnapshot();
  if (isAuto && snapshot === lastSavedSnapshot) {
    autoSaveStatus.value = "saved";
    return;
  }
  const savingId = current.id;
  docSaving.value = true;
  if (isAuto) {
    autoSaveStatus.value = "saving";
  }
  try {
    const cleanedDecisions = docDecisions.value
      .map(item => item.trim())
      .filter(Boolean);
    const res: any = await saveMeetingDoc({
      meetingRoomBookId: savingId,
      summary: normalizeSummaryHtml(docSummary.value),
      decisions: cleanedDecisions
    });
    const saved: MeetingRoomDoc | null = res?.data || null;
    if (saved) {
      if (saved.id && selectedMeeting.value?.id === savingId) {
        current.docId = saved.id;
      }
      if (selectedMeeting.value?.id === savingId) {
        docUpdatedAt.value = saved.updatedAt || saved.createdAt || "";
        docLastUpdatedByName.value =
          saved.lastUpdatedByName || saved.lastUpdatedBy || "";
        if (!isAuto) {
          isHydratingDoc = true;
          docDecisions.value = Array.isArray(saved.decisions)
            ? [...saved.decisions]
            : cleanedDecisions;
          await nextTick();
          isHydratingDoc = false;
        }
        if (docLogsVisible.value) {
          fetchDocLogs();
        }
      }
    }
    if (selectedMeeting.value?.id === savingId) {
      lastSavedSnapshot = snapshot;
      autoSaveStatus.value = "saved";
      autoSaveTimeText.value = formatClockTime();
    }
    if (!isAuto) {
      ElMessage.success("会议纪要与决策已保存");
    }
  } catch (err: any) {
    console.error("保存会议纪要失败:", err);
    if (selectedMeeting.value?.id === savingId) {
      autoSaveStatus.value = "error";
    }
    if (!isAuto) {
      ElMessage.error(err?.message || "保存会议纪要失败");
    }
  } finally {
    docSaving.value = false;
  }
};

const handleSaveDoc = () => saveDocInternal(false);

const scheduleAutoSave = () => {
  if (
    isHydratingDoc ||
    docLoading.value ||
    !selectedMeeting.value ||
    !canEditMeeting.value
  ) {
    return;
  }
  if (buildDocSnapshot() === lastSavedSnapshot) {
    clearAutoSaveTimer();
    return;
  }
  clearAutoSaveTimer();
  autoSaveStatus.value = "pending";
  autoSaveTimer = setTimeout(() => {
    saveDocInternal(true);
  }, AUTO_SAVE_DELAY_MS);
};

watch([docSummary, docDecisions], scheduleAutoSave, { deep: true });

watch(canEditMeeting, editable => {
  const editor = editorRef.value;
  if (!editor) return;
  if (editable) {
    editor.enable();
  } else {
    editor.disable();
  }
});

const handleGlobalKeydown = (event: KeyboardEvent) => {
  if (event.key === "Escape" && editorMaximized.value) {
    editorMaximized.value = false;
  }
};

onBeforeUnmount(() => {
  clearAutoSaveTimer();
  stopAsrPolling();
  asrUploadSeq++;
  asrListSeq++;
  editorRef.value?.destroy();
  window.removeEventListener("keydown", handleGlobalKeydown);
});

const selectMeeting = (item: MeetingRoomBookItem) => {
  extraSelectedMeeting.value = null;
  selectedId.value = item.id;
};

const handleRoleChange = () => {
  pageNo.value = 1;
  fetchMeetings();
};

const handleRoleFilterChange = (value: "" | MeetingRole) => {
  if (roleFilter.value === value) return;
  roleFilter.value = value;
  handleRoleChange();
};

const handleCurrentChange = (page: number) => {
  pageNo.value = page;
  fetchMeetings();
};

watch(selectedId, newId => {
  clearAutoSaveTimer();
  editorMaximized.value = false;
  aiDecisionDialogVisible.value = false;
  aiDecisionCandidates.value = [];
  aiDecisionSelected.value = [];
  hoveredDecisionIndex.value = null;
  resetAsrState();
  if (newId !== null) {
    fetchDoc(newId);
    fetchSharedFiles(newId);
    fetchAttendees(newId);
    fetchAsrTasks(newId, { silent: true });
  } else {
    docSeq++;
    isHydratingDoc = false;
    lastSavedSnapshot = "";
    autoSaveStatus.value = "";
    autoSaveTimeText.value = "";
    docSummary.value = "";
    docDecisions.value = [];
    docUpdatedAt.value = "";
    docLastUpdatedByName.value = "";
    docLogs.value = [];
    docLogsVisible.value = false;
    sharedSeq++;
    sharedFiles.value = [];
    sharedUnavailable.value = false;
    attendeesSeq++;
    attendees.value = [];
    attendeesUnavailable.value = false;
  }
});

watch(
  () => route.query.id,
  async () => {
    const targetId = getRouteMeetingId();
    if (targetId === null) return;
    const target = tableData.value.find(item => item.id === targetId);
    if (target) {
      extraSelectedMeeting.value = null;
      selectedId.value = target.id;
      pendingRouteMeetingId = null;
    } else {
      await loadMeetingDetailFallback(targetId);
    }
  }
);

onMounted(() => {
  window.addEventListener("keydown", handleGlobalKeydown);
  fetchPermission();
  fetchMeetings();
});
</script>

<template>
  <div class="meeting-layout">
    <!-- 左侧：会议列表 -->
    <aside class="meeting-sidebar" :class="{ 'is-collapsed': leftCollapsed }">
      <div
        v-if="leftCollapsed"
        class="collapsed-rail"
        @click="leftCollapsed = false"
      >
        <el-tooltip content="展开会议列表" placement="right" :show-after="150">
          <el-button circle size="small" @click.stop="leftCollapsed = false">
            <span class="btn-ico">
              <IconifyIconOffline :icon="MenuUnfoldIcon" />
            </span>
          </el-button>
        </el-tooltip>
        <span class="rail-label">我的会议</span>
        <span class="sidebar-count">{{ total }}</span>
      </div>

      <template v-else>
        <div class="sidebar-header">
          <div class="sidebar-title-wrap">
            <h2 class="sidebar-title">我的会议</h2>
            <span class="sidebar-count">{{ total }}</span>
            <el-tag
              v-if="isSuperAdmin"
              type="primary"
              effect="light"
              size="small"
              round
            >
              超管
            </el-tag>
          </div>
          <div class="header-actions">
            <el-tooltip content="刷新列表" placement="top" :show-after="150">
              <el-button
                circle
                size="small"
                :loading="loading"
                @click="fetchMeetings"
              >
                <span class="btn-ico">
                  <IconifyIconOffline :icon="RefreshIcon" />
                </span>
              </el-button>
            </el-tooltip>
            <el-tooltip content="折叠列表" placement="top" :show-after="150">
              <el-button circle size="small" @click="leftCollapsed = true">
                <span class="btn-ico">
                  <IconifyIconOffline :icon="MenuFoldIcon" />
                </span>
              </el-button>
            </el-tooltip>
          </div>
        </div>

        <div class="sidebar-filter">
          <div class="seg-tabs" role="tablist" aria-label="会议角色筛选">
            <button
              type="button"
              role="tab"
              class="seg-tab"
              :class="{ active: roleFilter === '' }"
              :aria-selected="roleFilter === ''"
              @click="handleRoleFilterChange('')"
            >
              全部
            </button>
            <button
              type="button"
              role="tab"
              class="seg-tab"
              :class="{ active: roleFilter === 'ORGANIZER' }"
              :aria-selected="roleFilter === 'ORGANIZER'"
              @click="handleRoleFilterChange('ORGANIZER')"
            >
              我主持
            </button>
            <button
              type="button"
              role="tab"
              class="seg-tab"
              :class="{ active: roleFilter === 'ATTENDEE' }"
              :aria-selected="roleFilter === 'ATTENDEE'"
              @click="handleRoleFilterChange('ATTENDEE')"
            >
              我参与
            </button>
          </div>
        </div>

        <div v-loading="loading" class="sidebar-list">
          <el-empty
            v-if="!loading && tableData.length === 0"
            description="暂无相关会议"
            :image-size="72"
          />

          <div
            v-for="item in tableData"
            :key="item.id"
            class="meeting-item"
            :class="{
              'is-active': selectedId === item.id,
              'is-muted': getMeetingStatusMeta(item).muted,
              'is-ongoing': getMeetingStatusMeta(item).key === 'ongoing'
            }"
            @click="selectMeeting(item)"
          >
            <div class="meeting-item-top">
              <el-tooltip
                :content="item.title || '未命名会议'"
                placement="top"
                :show-after="300"
              >
                <span class="meeting-item-title">
                  {{ item.title || "未命名会议" }}
                </span>
              </el-tooltip>
              <el-tag
                :type="isHost(item) ? 'primary' : 'info'"
                effect="light"
                size="small"
                class="shrink-0"
              >
                {{ item.roleLabel || (isHost(item) ? "主持" : "参与") }}
              </el-tag>
            </div>

            <div class="meeting-item-meta">
              <IconifyIconOffline :icon="TimeIcon" />
              <span>{{ formatMeetingTime(item.startTime, item.endTime) }}</span>
            </div>

            <div class="meeting-item-bottom">
              <div class="meeting-item-location">
                <IconifyIconOffline :icon="MapPinIcon" />
                <el-tooltip
                  :content="item.roomName || '-'"
                  placement="top"
                  :show-after="300"
                >
                  <span>{{ item.roomName || "-" }}</span>
                </el-tooltip>
              </div>
              <el-tag
                type="primary"
                effect="light"
                size="small"
                class="shrink-0 status-badge status-tag"
                :class="`tone-${getMeetingStatusMeta(item).tone}`"
              >
                <span
                  class="status-dot"
                  :class="`dot-${getMeetingStatusMeta(item).key}`"
                />
                {{ getMeetingStatusMeta(item).label }}
              </el-tag>
            </div>
          </div>
        </div>

        <div v-if="total > pageSize" class="sidebar-pagination">
          <el-pagination
            v-model:current-page="pageNo"
            :page-size="pageSize"
            :total="total"
            size="small"
            layout="prev, pager, next"
            :pager-count="5"
            @current-change="handleCurrentChange"
          />
        </div>
      </template>
    </aside>

    <!-- 右侧：会议详情 -->
    <main class="meeting-detail">
      <template v-if="selectedMeeting">
        <div class="detail-scroll">
          <div class="detail-header">
            <div class="detail-header-main">
              <h1 class="detail-title">
                {{ selectedMeeting.title || "未命名会议" }}
              </h1>
              <div class="detail-badges">
                <el-tag
                  :type="isHost(selectedMeeting) ? 'primary' : 'info'"
                  effect="light"
                >
                  {{
                    selectedMeeting.roleLabel ||
                    (isHost(selectedMeeting) ? "主持" : "参与")
                  }}
                </el-tag>
                <el-tag
                  type="primary"
                  effect="light"
                  class="status-badge status-tag"
                  :class="`tone-${getMeetingStatusMeta(selectedMeeting).tone}`"
                >
                  <span
                    class="status-dot"
                    :class="`dot-${getMeetingStatusMeta(selectedMeeting).key}`"
                  />
                  {{ getMeetingStatusMeta(selectedMeeting).label }}
                </el-tag>
              </div>
            </div>
          </div>

          <div
            v-if="!canEditMeeting && meetingEditState.reason"
            class="edit-window-tip"
          >
            <IconifyIconOffline :icon="InfoIcon" />
            <span>{{ meetingEditState.reason }}</span>
          </div>
          <div v-else-if="meetingEditState.graceTip" class="edit-window-tip">
            <IconifyIconOffline :icon="InfoIcon" />
            <span>{{ meetingEditState.graceTip }}</span>
          </div>

          <!-- 基本信息 & 参会人员 左右分布 -->
          <div class="info-attendee-grid">
            <section class="detail-card info-card-section">
              <h3 class="section-title">基本信息</h3>
              <div class="info-rows">
                <div class="info-row">
                  <div class="info-row-label">
                    <span class="info-icon-pill">
                      <IconifyIconOffline :icon="TimeIcon" />
                    </span>
                    <span>会议时间</span>
                  </div>
                  <div class="info-row-value">
                    <span>
                      {{
                        formatMeetingTime(
                          selectedMeeting.startTime,
                          selectedMeeting.endTime
                        )
                      }}
                    </span>
                    <span
                      v-if="
                        formatDuration(
                          selectedMeeting.startTime,
                          selectedMeeting.endTime
                        )
                      "
                      class="duration-pill"
                    >
                      {{
                        formatDuration(
                          selectedMeeting.startTime,
                          selectedMeeting.endTime
                        )
                      }}
                    </span>
                  </div>
                </div>

                <div class="info-row">
                  <div class="info-row-label">
                    <span class="info-icon-pill">
                      <IconifyIconOffline :icon="MapPinIcon" />
                    </span>
                    <span>会议地点</span>
                  </div>
                  <div class="info-row-value">
                    {{ selectedMeeting.roomName || "-" }}
                  </div>
                </div>

                <div class="info-row">
                  <div class="info-row-label">
                    <span class="info-icon-pill">
                      <IconifyIconOffline :icon="FileTextIcon" />
                    </span>
                    <span>回复状态</span>
                  </div>
                  <div class="info-row-value">
                    {{ getResponseLabel(selectedMeeting.responseStatus) }}
                  </div>
                </div>
              </div>
            </section>

            <!-- 参会人员 -->
            <section
              v-loading="attendeesLoading"
              class="detail-card info-card-section"
            >
              <div class="section-header">
                <div class="section-title-group">
                  <h3 class="section-title">参会人员</h3>
                  <span class="section-count">{{ attendees.length }} 人</span>
                </div>
                <el-tooltip
                  content="刷新参会人员"
                  placement="top"
                  :show-after="150"
                >
                  <el-button
                    circle
                    size="small"
                    :loading="attendeesLoading"
                    @click="fetchAttendees(selectedMeeting.id)"
                  >
                    <span class="btn-ico">
                      <IconifyIconOffline :icon="RefreshIcon" />
                    </span>
                  </el-button>
                </el-tooltip>
              </div>

              <div v-if="attendeesUnavailable" class="section-empty shared-tip">
                获取参会人员失败，请点击右上角重试
              </div>

              <div v-else-if="sortedAttendees.length > 0" class="attendee-grid">
                <div
                  v-for="(person, idx) in sortedAttendees"
                  :key="person.id || person.unionId || person.userId || idx"
                  class="attendee-chip"
                  :class="{ 'is-host': isAttendeeHost(person) }"
                >
                  <el-avatar
                    :size="30"
                    :src="getAttendeeAvatar(person)"
                    class="attendee-avatar"
                    :class="{ 'is-host': isAttendeeHost(person) }"
                  >
                    {{ getAvatarChar(person) }}
                  </el-avatar>
                  <div class="attendee-meta">
                    <div class="attendee-name-row">
                      <span class="attendee-name">
                        {{ getAttendeeName(person) }}
                      </span>
                      <el-tag
                        v-if="isAttendeeHost(person)"
                        type="primary"
                        size="small"
                        effect="light"
                      >
                        主持
                      </el-tag>
                    </div>
                    <span class="attendee-status">
                      {{ getResponseLabel(person.responseStatus) }}
                      <template v-if="person.isOptional"> · 可选</template>
                    </span>
                  </div>
                </div>
              </div>

              <div v-else class="section-empty">暂无参会人员记录</div>
            </section>
          </div>

          <!-- 会议纪要与决策（MongoDB） -->
          <section v-loading="docLoading" class="detail-card">
            <div class="section-header">
              <div class="section-title-group">
                <h3 class="section-title">会议纪要与决策</h3>
                <el-tag type="primary" effect="light" size="small">
                  参会人员共享
                </el-tag>
                <span
                  v-if="autoSaveStatus === 'saving'"
                  class="autosave-status is-saving"
                >
                  自动保存中...
                </span>
                <span
                  v-else-if="autoSaveStatus === 'pending'"
                  class="autosave-status is-pending"
                >
                  待自动保存...
                </span>
                <span
                  v-else-if="autoSaveStatus === 'saved'"
                  class="autosave-status is-saved"
                >
                  已自动保存 {{ autoSaveTimeText }}
                </span>
                <span
                  v-else-if="autoSaveStatus === 'error'"
                  class="autosave-status is-error"
                >
                  自动保存失败，请点击保存
                </span>
                <span v-else-if="docUpdatedAt" class="section-count">
                  最近保存：{{ docUpdatedAt.replace("T", " ").slice(0, 19) }}
                  <template v-if="docLastUpdatedByName">
                    · {{ docLastUpdatedByName }}
                  </template>
                </span>
                <span v-if="asrIsActive" class="autosave-status is-saving">
                  录音转写中…
                </span>
              </div>
              <div class="header-actions">
                <el-button
                  size="small"
                  type="primary"
                  plain
                  :disabled="!canEditMeeting"
                  @click="openAsrDialog"
                >
                  <span class="btn-ico">
                    <IconifyIconOffline :icon="MicIcon" />
                  </span>
                  <span>录音转文字</span>
                </el-button>
                <el-button size="small" @click="openDocLogsDrawer">
                  <span class="btn-ico">
                    <IconifyIconOffline :icon="HistoryIcon" />
                  </span>
                  <span>历史记录</span>
                </el-button>
              </div>
            </div>

            <div class="doc-editor">
              <div
                class="editor-block"
                :class="{ 'is-maximized': editorMaximized }"
              >
                <div class="editor-label-row">
                  <label class="editor-label">会议纪要</label>
                  <el-tooltip
                    :content="editorMaximized ? '还原编辑器' : '最大化编辑器'"
                    placement="top"
                    :show-after="150"
                  >
                    <el-button
                      circle
                      size="small"
                      @click="toggleEditorMaximize"
                    >
                      <span class="btn-ico">
                        <IconifyIconOffline
                          :icon="
                            editorMaximized
                              ? FullscreenExitIcon
                              : FullscreenIcon
                          "
                        />
                      </span>
                    </el-button>
                  </el-tooltip>
                </div>
                <div
                  class="rich-editor-wrap"
                  :class="{ 'is-disabled': !canEditMeeting }"
                >
                  <Toolbar
                    :editor="editorRef"
                    :defaultConfig="toolbarConfig"
                    mode="default"
                    class="rich-editor-toolbar"
                  />
                  <Editor
                    v-model="docSummary"
                    :defaultConfig="editorConfig"
                    mode="default"
                    class="rich-editor-body"
                    @onCreated="handleEditorCreated"
                  />
                </div>
              </div>

              <div class="editor-block">
                <div class="editor-label-row">
                  <label class="editor-label">
                    决策与共识（{{ docDecisions.length }}）
                  </label>
                  <div v-if="canEditMeeting" class="decision-actions">
                    <el-button
                      size="small"
                      type="primary"
                      plain
                      :loading="aiGenerating"
                      @click="handleGenerateDecisions"
                    >
                      <span class="btn-ico">
                        <IconifyIconOffline :icon="MagicIcon" />
                      </span>
                      <span>AI 生成决策</span>
                    </el-button>
                    <el-button
                      size="small"
                      type="primary"
                      plain
                      @click="addDecision"
                    >
                      <span class="btn-ico">
                        <IconifyIconOffline :icon="AddIcon" />
                      </span>
                      <span>新增决策</span>
                    </el-button>
                  </div>
                </div>

                <div v-if="docDecisions.length > 0" class="decision-list">
                  <div
                    v-for="(_, index) in docDecisions"
                    :key="index"
                    class="decision-row"
                    :class="{
                      'is-delete-hover': hoveredDecisionIndex === index
                    }"
                  >
                    <span class="decision-index">{{ index + 1 }}</span>
                    <el-input
                      v-model="docDecisions[index]"
                      type="textarea"
                      :autosize="{ minRows: 1, maxRows: 4 }"
                      :disabled="!canEditMeeting"
                      placeholder="请输入决策与共识..."
                      class="decision-input"
                    />
                    <span
                      v-if="canEditMeeting"
                      class="icon-btn-wrap"
                      @mouseenter="hoveredDecisionIndex = index"
                      @mouseleave="hoveredDecisionIndex = null"
                    >
                      <el-tooltip
                        content="删除此条决策"
                        placement="top"
                        :show-after="150"
                      >
                        <el-button
                          link
                          type="danger"
                          size="small"
                          @click="removeDecision(index)"
                        >
                          <span class="btn-ico">
                            <IconifyIconOffline :icon="DeleteIcon" />
                          </span>
                        </el-button>
                      </el-tooltip>
                    </span>
                  </div>
                </div>
                <div v-else class="section-empty decision-empty">
                  暂无决策与共识，点击「新增决策」添加
                </div>
              </div>

              <div class="doc-card">
                <span class="doc-icon">
                  <IconifyIconOffline :icon="FileTextIcon" />
                </span>
                <span class="doc-label">关联文档 ID：</span>
                <span class="mono-text">{{
                  selectedMeeting.docId || "保存后自动生成"
                }}</span>
              </div>
            </div>
          </section>
        </div>

        <div class="detail-save-bar">
          <el-button
            type="primary"
            :loading="docSaving"
            :disabled="!canEditMeeting"
            @click="handleSaveDoc"
          >
            <span class="btn-ico">
              <IconifyIconOffline :icon="SaveIcon" />
            </span>
            <span>保存纪要</span>
          </el-button>
        </div>
      </template>

      <div v-else class="detail-empty">
        <el-empty description="请从左侧选择一个会议查看详情" />
      </div>
    </main>

    <!-- 最右侧：其他用户共享的文件列表 -->
    <aside
      class="meeting-shared-panel"
      :class="{ 'is-collapsed': rightCollapsed }"
    >
      <div
        v-if="rightCollapsed"
        class="collapsed-rail"
        @click="rightCollapsed = false"
      >
        <el-tooltip content="展开会议文件" placement="left" :show-after="150">
          <el-button circle size="small" @click.stop="rightCollapsed = false">
            <span class="btn-ico">
              <IconifyIconOffline :icon="ArrowLeftDoubleIcon" />
            </span>
          </el-button>
        </el-tooltip>
        <span class="rail-label">会议文件</span>
        <span class="sidebar-count">
          {{ parsedFiles.length + sharedFiles.length }}
        </span>
      </div>

      <template v-else>
        <div class="shared-header">
          <div class="shared-title-wrap">
            <h3 class="shared-title">会议文件</h3>
            <span class="sidebar-count">
              {{ parsedFiles.length + sharedFiles.length }}
            </span>
          </div>
          <div class="header-actions">
            <el-tooltip
              v-if="selectedMeeting"
              content="刷新共享文件"
              placement="top"
              :show-after="150"
            >
              <el-button
                circle
                size="small"
                :loading="sharedLoading"
                @click="fetchSharedFiles(selectedMeeting.id)"
              >
                <span class="btn-ico">
                  <IconifyIconOffline :icon="RefreshIcon" />
                </span>
              </el-button>
            </el-tooltip>
            <el-tooltip
              content="折叠会议文件"
              placement="top"
              :show-after="150"
            >
              <el-button circle size="small" @click="rightCollapsed = true">
                <span class="btn-ico">
                  <IconifyIconOffline :icon="ArrowRightDoubleIcon" />
                </span>
              </el-button>
            </el-tooltip>
          </div>
        </div>

        <div class="right-files-scroll">
          <el-empty
            v-if="!selectedMeeting"
            description="选择会议后查看"
            :image-size="60"
          />

          <template v-else>
            <!-- 我的会议资料 -->
            <div class="right-section">
              <div class="right-section-header">
                <div class="shared-title-wrap">
                  <span class="right-section-title">会议资料</span>
                  <span class="section-count">{{ parsedFiles.length }}</span>
                </div>
                <el-upload
                  :show-file-list="false"
                  :http-request="handleUploadFile"
                  :disabled="uploading || !canEditMeeting"
                >
                  <el-button
                    type="primary"
                    size="small"
                    :loading="uploading"
                    :disabled="!canEditMeeting"
                  >
                    <span class="btn-ico">
                      <IconifyIconOffline :icon="UploadIcon" />
                    </span>
                    <span>上传</span>
                  </el-button>
                </el-upload>
              </div>

              <div class="right-upload-option">
                <el-checkbox
                  v-model="uploadShared"
                  size="small"
                  :disabled="!canEditMeeting"
                >
                  上传后全员共享
                </el-checkbox>
              </div>

              <div v-if="parsedFiles.length > 0" class="file-list">
                <div
                  v-for="(file, idx) in parsedFiles"
                  :key="file.url || idx"
                  class="shared-file-card"
                >
                  <el-tooltip
                    v-if="file.url"
                    :content="`点击下载：${getFileName(file.url)}`"
                    placement="top"
                    :show-after="300"
                  >
                    <a
                      :href="file.url"
                      target="_blank"
                      rel="noopener noreferrer"
                      class="shared-file-link"
                      @click.prevent="handleDownloadFile(file.url)"
                    >
                      <span class="shared-link-icon">
                        <IconifyIconOffline :icon="DownloadIcon" />
                      </span>
                      <span>{{ getFileName(file.url) }}</span>
                    </a>
                  </el-tooltip>
                  <span v-else class="shared-file-link is-disabled">
                    未命名文件
                  </span>

                  <div class="right-file-meta">
                    <span v-if="file.uploadTime" class="shared-file-time">
                      {{ file.uploadTime }}
                    </span>
                    <div class="file-item-actions">
                      <el-switch
                        :model-value="Boolean(file.shared)"
                        size="small"
                        inline-prompt
                        active-text="共享"
                        inactive-text="私密"
                        :loading="togglingFileUrl === file.url"
                        :disabled="!file.url || !canEditMeeting"
                        @change="
                          val => handleToggleFileShared(file, Boolean(val))
                        "
                      />
                      <el-tooltip
                        content="删除文件"
                        placement="top"
                        :show-after="150"
                      >
                        <span class="icon-btn-wrap">
                          <el-button
                            link
                            type="danger"
                            size="small"
                            :loading="deletingFileUrl === file.url"
                            :disabled="!file.url || !canEditMeeting"
                            @click="confirmDeleteFile(file)"
                          >
                            <span class="btn-ico">
                              <IconifyIconOffline :icon="DeleteIcon" />
                            </span>
                          </el-button>
                        </span>
                      </el-tooltip>
                    </div>
                  </div>
                </div>
              </div>

              <div v-else class="section-empty right-empty">暂无上传文件</div>
            </div>

            <!-- 他人共享文件 -->
            <div v-loading="sharedLoading" class="right-section">
              <div class="right-section-header">
                <div class="shared-title-wrap">
                  <span class="right-section-title">他人共享文件</span>
                  <span class="section-count">{{ sharedFiles.length }}</span>
                </div>
              </div>

              <div v-if="sharedUnavailable" class="section-empty shared-tip">
                获取共享文件失败，请点击右上角重试
              </div>

              <div
                v-else-if="!sharedLoading && sharedFiles.length === 0"
                class="section-empty right-empty"
              >
                暂无他人共享文件
              </div>

              <div v-else class="shared-cards-wrap">
                <div
                  v-for="(file, idx) in sharedFiles"
                  :key="file.url || idx"
                  class="shared-file-card"
                >
                  <div class="shared-file-head">
                    <div class="shared-uploader">
                      <IconifyIconOffline :icon="UserIcon" />
                      <span>{{
                        file.displayName || file.userId || "参会人"
                      }}</span>
                    </div>
                    <el-tag
                      v-if="file.roleLabel || file.role"
                      :type="file.role === 'ORGANIZER' ? 'primary' : 'info'"
                      size="small"
                      effect="light"
                    >
                      {{
                        file.roleLabel ||
                        (file.role === "ORGANIZER" ? "主持" : "参与")
                      }}
                    </el-tag>
                  </div>

                  <el-tooltip
                    v-if="file.url"
                    :content="`点击下载：${getFileName(file.url)}`"
                    placement="top"
                    :show-after="300"
                  >
                    <a
                      :href="file.url"
                      target="_blank"
                      rel="noopener noreferrer"
                      class="shared-file-link"
                      @click.prevent="handleDownloadFile(file.url)"
                    >
                      <span class="shared-link-icon">
                        <IconifyIconOffline :icon="DownloadIcon" />
                      </span>
                      <span>{{ getFileName(file.url) }}</span>
                    </a>
                  </el-tooltip>
                  <span v-else class="shared-file-link is-disabled">
                    未命名文件
                  </span>

                  <div v-if="file.uploadTime" class="shared-file-time">
                    {{ file.uploadTime }}
                  </div>
                </div>
              </div>
            </div>
          </template>
        </div>
      </template>
    </aside>

    <!-- 共享纪要历史记录抽屉 -->
    <el-drawer
      v-model="docLogsVisible"
      title="纪要历史记录"
      size="420px"
      append-to-body
    >
      <div v-loading="docLogsLoading" class="doc-logs-body">
        <el-empty
          v-if="!docLogsLoading && docLogs.length === 0"
          description="暂无历史记录"
          :image-size="68"
        />

        <el-timeline v-else>
          <el-timeline-item
            v-for="log in docLogs"
            :key="log.id"
            :timestamp="(log.operatedAt || '').replace('T', ' ').slice(0, 19)"
            placement="top"
            type="primary"
          >
            <div class="doc-log-card">
              <div class="doc-log-head">
                <div class="doc-log-operator">
                  <span class="doc-log-name">
                    {{ log.operatorName || log.operatorUserId || "参会人" }}
                  </span>
                  <el-tag
                    type="primary"
                    size="small"
                    effect="light"
                    class="status-tag"
                    :class="
                      log.action === 'CREATE' ? 'tone-medium' : 'tone-light'
                    "
                  >
                    {{ log.action === "CREATE" ? "创建" : "更新" }}
                  </el-tag>
                </div>
                <el-button
                  link
                  type="primary"
                  size="small"
                  @click="toggleLogDetail(log.id)"
                >
                  {{ expandedLogId === log.id ? "收起" : "查看快照" }}
                </el-button>
              </div>

              <div class="doc-log-brief">
                决策与共识 {{ log.decisions?.length || 0 }} 条
              </div>

              <div v-if="expandedLogId === log.id" class="doc-log-snapshot">
                <div class="snapshot-label">会议纪要：</div>
                <div class="snapshot-text">
                  {{ stripHtmlSummary(log.summary) }}
                </div>
                <template v-if="log.decisions && log.decisions.length > 0">
                  <div class="snapshot-label">决策与共识：</div>
                  <ol class="snapshot-list">
                    <li v-for="(d, idx) in log.decisions" :key="idx">
                      {{ d }}
                    </li>
                  </ol>
                </template>
              </div>
            </div>
          </el-timeline-item>
        </el-timeline>
      </div>
    </el-drawer>

    <!-- AI 生成决策：弹窗让用户勾选要添加的内容，默认全选 -->
    <el-dialog
      v-model="aiDecisionDialogVisible"
      title="AI 生成决策与共识"
      width="640px"
      :close-on-click-modal="false"
      append-to-body
    >
      <div class="ai-decisions-tip">
        AI 已从会议纪要中提取以下决策与共识，请勾选需要添加的内容（默认全选）。
      </div>
      <div class="ai-decision-list">
        <el-checkbox-group
          v-model="aiDecisionSelected"
          class="ai-decision-checks"
        >
          <el-checkbox
            v-for="(item, index) in aiDecisionCandidates"
            :key="index"
            :value="index"
            class="ai-decision-item"
          >
            <span class="ai-decision-index">{{ index + 1 }}</span>
            <span class="ai-decision-text">{{ item }}</span>
          </el-checkbox>
        </el-checkbox-group>
      </div>
      <template #footer>
        <div class="dialog-footer">
          <el-button @click="aiDecisionDialogVisible = false">取消</el-button>
          <el-button type="primary" @click="confirmAiDecisions">
            添加所选（{{ aiDecisionSelected.length }}）
          </el-button>
        </div>
      </template>
    </el-dialog>

    <!-- 录音转文字：上传音频并异步轮询转写结果 -->
    <el-dialog
      v-model="asrDialogVisible"
      title="录音转文字"
      width="640px"
      :close-on-click-modal="false"
      append-to-body
    >
      <div class="asr-tip">
        支持 mp3 / wav / flac / m4a / ogg 音频（单个文件不超过
        100MB），可上传本地文件或粘贴公网音频链接。转写完成后会先展示预览，确认后才会回填到会议纪要。
      </div>

      <div class="asr-submit-mode">
        <el-radio-group
          v-model="asrSubmitMode"
          size="small"
          :disabled="asrSubmitting || asrIsActive || !canEditMeeting"
        >
          <el-radio-button value="file">上传音频文件</el-radio-button>
          <el-radio-button value="url">音频链接</el-radio-button>
        </el-radio-group>
      </div>

      <el-upload
        v-if="asrSubmitMode === 'file'"
        drag
        class="asr-uploader"
        :show-file-list="false"
        :http-request="handleAsrUpload"
        :before-upload="beforeAsrUpload"
        :accept="ASR_SUPPORTED_ACCEPT"
        :disabled="
          asrUploading || asrUrlSubmitting || asrIsActive || !canEditMeeting
        "
      >
        <template v-if="asrUploading">
          <div class="asr-upload-text">
            正在上传音频… {{ asrUploadPercent }}%
          </div>
          <el-progress
            class="asr-upload-progress"
            :percentage="asrUploadPercent"
            :stroke-width="6"
            :show-text="false"
          />
        </template>
        <template v-else>
          <div class="asr-upload-icon">
            <IconifyIconOffline :icon="MicIcon" />
          </div>
          <div class="asr-upload-text">
            {{
              asrIsActive
                ? "当前有转写任务正在进行，完成后再上传新音频"
                : "点击或拖拽音频文件到此处上传转写"
            }}
          </div>
        </template>
      </el-upload>

      <div v-else class="asr-url-panel">
        <div class="asr-url-row">
          <el-input
            v-model="asrAudioUrl"
            placeholder="https://example.com/meeting.mp3"
            clearable
            :disabled="asrSubmitting || asrIsActive || !canEditMeeting"
            @keyup.enter="handleAsrUrlSubmit"
          />
          <el-button
            type="primary"
            :loading="asrUrlSubmitting"
            :disabled="
              asrUploading ||
              asrIsActive ||
              !canEditMeeting ||
              !asrAudioUrl.trim()
            "
            @click="handleAsrUrlSubmit"
          >
            提交转写
          </el-button>
        </div>
        <div class="asr-url-hint">
          仅支持 http / https 公网可访问的音频地址，链接需以 mp3 / wav / flac /
          m4a / ogg 结尾；内网或本机地址会被后端拦截。
        </div>
      </div>

      <div v-if="asrTask" class="asr-task-card">
        <div class="asr-task-head">
          <div class="asr-task-name" :title="asrTask.fileName">
            <IconifyIconOffline :icon="FileTextIcon" />
            <span>{{ asrTask.fileName || "未命名音频" }}</span>
          </div>
          <el-tag
            size="small"
            :type="asrStatusTagType(asrTask.status)"
            effect="light"
          >
            {{ asrTask.statusLabel || asrTask.status }}
          </el-tag>
        </div>
        <div class="asr-task-meta">
          提交时间：{{ formatAsrTime(asrTask.createdAt) }}
          <template v-if="asrTask.finishedAt">
            · 完成时间：{{ formatAsrTime(asrTask.finishedAt) }}
          </template>
        </div>

        <div
          v-if="asrTask.status === 'PENDING' || asrTask.status === 'RUNNING'"
          class="asr-task-running"
        >
          <span class="asr-pulse" />
          <span>
            {{
              asrTask.status === "PENDING"
                ? "任务排队中，请稍候…"
                : "正在转写，请稍候…"
            }}
          </span>
        </div>

        <div v-if="asrPollError" class="asr-task-error">
          {{ asrPollError }}
          <el-button
            v-if="asrTask.status === 'PENDING' || asrTask.status === 'RUNNING'"
            link
            type="primary"
            size="small"
            @click="retryAsrPoll"
          >
            重试查询
          </el-button>
        </div>
        <div v-else-if="asrTask.status === 'FAILED'" class="asr-task-error">
          {{ asrTask.errorMessage || "转写失败，请重新上传音频" }}
        </div>

        <audio
          v-if="asrTask.audioSignedUrl"
          class="asr-audio"
          :src="asrTask.audioSignedUrl"
          controls
          preload="none"
        />

        <div
          v-if="asrTask.status === 'DONE' && asrTask.transcript"
          class="asr-transcript-preview"
        >
          {{ asrTask.transcript }}
        </div>

        <div v-if="asrTask.status === 'DONE'" class="asr-task-actions">
          <el-button
            type="primary"
            size="small"
            :disabled="!canEditMeeting || asrDetailLoading"
            @click="openAsrApplyDialog(asrTask)"
          >
            <span class="btn-ico">
              <IconifyIconOffline :icon="MagicIcon" />
            </span>
            <span>查看并回填到纪要</span>
          </el-button>
        </div>
      </div>
      <div v-else-if="asrTasksLoading" class="asr-empty">正在加载转写记录…</div>
      <div v-else class="asr-empty">暂无转写任务，上传一段录音开始转写</div>

      <div v-if="asrTasks.length > 0" class="asr-history">
        <div class="asr-history-title">
          本次会议转写记录（{{ asrTasks.length }}）
        </div>
        <div class="asr-history-list">
          <div
            v-for="task in asrTasks"
            :key="task.taskId"
            class="asr-history-item"
            :class="{ 'is-active': asrTask?.taskId === task.taskId }"
            @click="handleSelectAsrTask(task)"
          >
            <span class="asr-history-name" :title="task.fileName">
              {{ task.fileName || "未命名音频" }}
            </span>
            <el-tag
              size="small"
              :type="asrStatusTagType(task.status)"
              effect="light"
            >
              {{ task.statusLabel || task.status }}
            </el-tag>
            <span class="asr-history-time">
              {{ formatAsrTime(task.createdAt) }}
            </span>
          </div>
        </div>
      </div>

      <template #footer>
        <div class="dialog-footer">
          <el-button @click="asrDialogVisible = false">关闭</el-button>
        </div>
      </template>
    </el-dialog>

    <!-- 转写结果回填确认：用户确认后才写入纪要 -->
    <el-dialog
      v-model="asrApplyDialogVisible"
      title="转写结果回填确认"
      width="720px"
      :close-on-click-modal="false"
      append-to-body
    >
      <template v-if="asrApplyTask">
        <div class="asr-tip">
          请确认以下转写内容，点击「确认回填」后才会写入会议纪要；回填后仍可继续编辑。
        </div>

        <div class="asr-apply-section">
          <div class="asr-apply-label">音频文件</div>
          <div class="asr-apply-file">
            <span class="asr-apply-file-name">
              {{ asrApplyTask.fileName || "未命名音频" }}
            </span>
            <audio
              v-if="asrApplyTask.audioSignedUrl"
              class="asr-audio"
              :src="asrApplyTask.audioSignedUrl"
              controls
              preload="none"
            />
          </div>
        </div>

        <div class="asr-apply-section">
          <div class="asr-apply-label">会议纪要正文预览</div>
          <div class="asr-apply-transcript">
            {{ asrApplyTask.transcript }}
          </div>
        </div>

        <div v-if="hasExistingSummary" class="asr-apply-section">
          <div class="asr-apply-label">当前纪要已有内容，请选择回填方式</div>
          <el-radio-group v-model="asrApplyMode">
            <el-radio value="append">追加到现有纪要末尾</el-radio>
            <el-radio value="overwrite">覆盖现有纪要</el-radio>
          </el-radio-group>
        </div>

        <div
          v-if="asrApplyDecisionCandidates.length > 0"
          class="asr-apply-section"
        >
          <div class="asr-apply-label">
            决策与共识（勾选需要加入决策列表的内容，已自动过滤重复项）
          </div>
          <div class="asr-apply-decisions">
            <el-checkbox-group
              v-model="asrApplyDecisionSelected"
              class="ai-decision-checks"
            >
              <el-checkbox
                v-for="(item, index) in asrApplyDecisionCandidates"
                :key="index"
                :value="index"
                class="ai-decision-item"
              >
                <span class="ai-decision-index">{{ index + 1 }}</span>
                <span class="ai-decision-text">{{ item }}</span>
              </el-checkbox>
            </el-checkbox-group>
          </div>
        </div>
        <div v-else class="asr-apply-hint">
          本次未返回新的决策与共识（或已全部存在于当前决策列表）。
        </div>
      </template>

      <template #footer>
        <div class="dialog-footer">
          <el-button @click="asrApplyDialogVisible = false">取消</el-button>
          <el-button type="primary" @click="confirmAsrApply">
            确认回填到纪要
          </el-button>
        </div>
      </template>
    </el-dialog>
  </div>
</template>

<style scoped lang="scss">
/* 视觉规范对齐任务系统三个模块（任务列表 / 我的 / 添加任务）：
   主色 #4870fd、标题 #1f2329、次要 #6b7280、弱化 #8a919f、
   浅底 #f7f9fc、边框 var(--pure-border-color)、卡片 12px 圆角 + 轻投影 */

.meeting-layout {
  --meeting-text: #1f2329;
  --meeting-text-secondary: #6b7280;
  --meeting-text-muted: #8a919f;
  --meeting-surface: #f7f9fc;
  --meeting-border: var(--pure-border-color);
  --meeting-card-shadow: 0 2px 12px rgb(0 21 41 / 5%);
  --meeting-primary-shadow: 0 2px 8px rgb(72 112 253 / 25%);

  box-sizing: border-box;
  display: flex;
  gap: 16px;
  width: 100%;
  min-width: 0;
  height: calc(100vh - 132px);
  min-height: 560px;
  padding: 0 30px;
  background: transparent;

  .el-tag {
    font-weight: 600;
    border-radius: 6px;
  }

  .el-tag.is-round {
    border-radius: 999px;
  }

  :deep(.el-input__wrapper),
  :deep(.el-textarea__inner),
  :deep(.el-select__wrapper) {
    border-radius: 8px;
  }
}

.meeting-sidebar,
.meeting-detail,
.meeting-shared-panel {
  background: #fff;
  border: none;
  border-radius: 12px;
  box-shadow: var(--meeting-card-shadow);
}

.meeting-sidebar {
  display: flex;
  flex-direction: column;
  flex-shrink: 0;
  width: 316px;
  overflow: hidden;
  transition: width 0.22s ease;

  &.is-collapsed {
    width: 48px;
  }
}

.header-actions {
  display: flex;
  gap: 6px;
  align-items: center;
}

.collapsed-rail {
  display: flex;
  flex-direction: column;
  gap: 12px;
  align-items: center;
  height: 100%;
  padding: 14px 4px;
  cursor: pointer;
  user-select: none;
  transition: background-color 0.15s ease;

  &:hover {
    background: var(--meeting-surface);
  }
}

.rail-label {
  font-size: 13px;
  font-weight: 600;
  color: var(--meeting-text-secondary);
  letter-spacing: 2px;
  writing-mode: vertical-rl;
}

.sidebar-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 16px 18px 12px;
}

.sidebar-title-wrap {
  display: flex;
  gap: 8px;
  align-items: center;
}

.sidebar-title {
  margin: 0;
  font-size: 16px;
  font-weight: 700;
  color: var(--meeting-text);
}

.sidebar-count {
  padding: 1px 8px;
  font-size: 12px;
  font-weight: 600;
  color: var(--el-color-primary);
  background: var(--el-color-primary-light-9);
  border-radius: 999px;
}

.sidebar-filter {
  padding: 0 18px 12px;
  border-bottom: 1px solid var(--meeting-border);
}

/* 分段切换：与「我的」页 seg-tabs 保持一致 */
.seg-tabs {
  display: flex;
  gap: 6px;
}

.seg-tab {
  box-sizing: border-box;
  flex: 1;
  height: 34px;
  padding: 0 8px;
  font-family: inherit;
  font-size: 14px;
  font-weight: 600;
  color: var(--meeting-text-secondary);
  cursor: pointer;
  background: var(--meeting-surface);
  border: 1px solid var(--meeting-border);
  border-radius: 8px;
  transition:
    color 0.2s ease,
    background-color 0.2s ease,
    border-color 0.2s ease,
    box-shadow 0.2s ease;

  &:hover {
    color: var(--el-color-primary);
    background: var(--el-color-primary-light-9);
    border-color: var(--el-color-primary-light-5);
  }

  &.active {
    color: #fff;
    background: var(--el-color-primary);
    border-color: var(--el-color-primary);
    box-shadow: var(--meeting-primary-shadow);
  }
}

.sidebar-list {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 8px;
  padding: 12px;
  overflow-y: auto;
}

.meeting-item {
  padding: 12px 14px;
  cursor: pointer;
  background: #fff;
  border: 1px solid var(--meeting-border);
  border-left: 3px solid transparent;
  border-radius: 8px;
  transition:
    border-color 0.18s ease,
    background-color 0.18s ease;

  &:hover {
    background: var(--meeting-surface);
    border-color: var(--el-color-primary-light-5);
  }

  &.is-active {
    background: var(--el-color-primary-light-9);
    border-color: var(--el-color-primary-light-5);
    border-left-color: var(--el-color-primary);

    .meeting-item-title {
      color: var(--el-color-primary);
    }
  }
}

.meeting-item-top {
  display: flex;
  gap: 8px;
  align-items: flex-start;
  justify-content: space-between;
  margin-bottom: 8px;
}

.meeting-item-title {
  overflow: hidden;
  font-size: 14px;
  font-weight: 600;
  line-height: 1.4;
  color: var(--meeting-text);
  text-overflow: ellipsis;
  white-space: nowrap;
  transition: color 0.18s ease;
}

.meeting-item-meta {
  display: flex;
  gap: 6px;
  align-items: center;
  margin-bottom: 6px;
  font-size: 12px;
  color: var(--meeting-text-secondary);

  svg {
    flex-shrink: 0;
    width: 13px;
    height: 13px;
    color: var(--meeting-text-muted);
  }
}

.meeting-item-bottom {
  display: flex;
  gap: 8px;
  align-items: center;
  justify-content: space-between;
}

.meeting-item-location {
  display: flex;
  gap: 6px;
  align-items: center;
  min-width: 0;
  font-size: 12px;
  color: var(--meeting-text-secondary);

  svg {
    flex-shrink: 0;
    width: 13px;
    height: 13px;
    color: var(--meeting-text-muted);
  }

  span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
}

.sidebar-pagination {
  display: flex;
  justify-content: flex-end;
  padding: 10px 12px;
  border-top: 1px solid var(--meeting-border);

  :deep(.btn-prev),
  :deep(.btn-next),
  :deep(.el-pager li) {
    min-width: 28px;
    height: 28px;
    margin: 0 3px;
    line-height: 28px;
    background: var(--meeting-surface);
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
}

.meeting-detail {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-width: 0;
  overflow: hidden;
}

.detail-scroll {
  flex: 1;
  min-height: 0;
  padding: 18px 22px 22px;
  overflow-y: auto;
}

.detail-save-bar {
  display: flex;
  flex-shrink: 0;
  justify-content: flex-end;
  padding: 12px 22px;
  background: #fff;
  border-top: 1px solid var(--meeting-border);
  border-radius: 0 0 12px 12px;

  .el-button {
    min-width: 136px;
  }
}

.detail-header {
  padding-bottom: 16px;
  margin-bottom: 16px;
  border-bottom: 1px solid var(--meeting-border);
}

.detail-header-main {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  align-items: center;
  justify-content: space-between;
}

.detail-title {
  margin: 0;
  font-size: 18px;
  font-weight: 800;
  line-height: 1.4;
  color: var(--meeting-text);
}

.detail-badges {
  display: flex;
  gap: 8px;
  align-items: center;
}

.section-header {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 12px;
}

.section-title-group {
  display: flex;
  gap: 10px;
  align-items: center;
}

.section-title {
  display: inline-flex;
  gap: 8px;
  align-items: center;
  margin: 0 0 12px;
  font-size: 14px;
  font-weight: 700;
  color: var(--meeting-text);

  &::before {
    flex-shrink: 0;
    width: 4px;
    height: 14px;
    content: "";
    background: var(--el-color-primary);
    border-radius: 2px;
  }
}

.section-header .section-title {
  margin-bottom: 0;
}

.section-count {
  font-size: 12px;
  color: var(--meeting-text-secondary);
}

.autosave-status {
  font-size: 12px;

  &.is-pending {
    color: var(--meeting-text-muted);
  }

  &.is-saving {
    color: var(--el-color-primary);
  }

  &.is-saved {
    color: var(--el-color-primary-light-3);
  }

  &.is-error {
    color: var(--el-color-danger);
  }
}

.duration-pill {
  padding: 1px 8px;
  font-size: 12px;
  color: var(--meeting-text-secondary);
  background: #fff;
  border: 1px solid var(--meeting-border);
  border-radius: 999px;
}

.mono-text {
  font-family: inherit;
  font-size: 12px;
  color: var(--meeting-text-secondary);
  word-break: break-all;
}

.info-attendee-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1.2fr);
  gap: 16px;
  align-items: stretch;
  margin-bottom: 16px;
}

.info-card-section {
  min-width: 0;
  margin-bottom: 0;
}

.attendee-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
  gap: 10px;
  max-height: 210px;
  padding-right: 2px;
  overflow-y: auto;
}

.attendee-chip {
  display: flex;
  gap: 10px;
  align-items: center;
  padding: 9px 12px;
  background: #fff;
  border: 1px solid var(--meeting-border);
  border-radius: 8px;

  &.is-host {
    background: var(--el-color-primary-light-9);
    border-color: var(--el-color-primary-light-7);
  }
}

.attendee-avatar {
  display: inline-flex;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  width: 30px;
  height: 30px;
  overflow: hidden;
  font-size: 13px;
  font-weight: 600;
  color: #fff;
  background: var(--el-color-primary);
  border-radius: 999px;

  &.is-host {
    background: var(--el-color-primary-dark-2);
  }
}

.attendee-meta {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.attendee-name-row {
  display: flex;
  gap: 6px;
  align-items: center;
}

.attendee-name {
  overflow: hidden;
  font-size: 13px;
  font-weight: 600;
  color: var(--meeting-text);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.attendee-status {
  font-size: 12px;
  color: var(--meeting-text-secondary);
}

.file-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.file-item-actions {
  display: flex;
  flex-shrink: 0;
  gap: 10px;
  align-items: center;
}

.section-empty {
  padding: 20px;
  font-size: 13px;
  color: var(--meeting-text-muted);
  text-align: center;
  background: #fff;
  border: 1px dashed var(--meeting-border);
  border-radius: 8px;
}

.doc-editor {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.editor-block {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;

  /* 最大化：铺满整个视口，Esc 或点「还原」退出 */
  &.is-maximized {
    position: fixed;
    inset: 0;
    z-index: 3000;
    gap: 10px;
    padding: 16px 24px 20px;
    overscroll-behavior: contain;
    background: #fff;

    .editor-label-row {
      flex-shrink: 0;
    }

    .editor-label {
      font-size: 16px;
      font-weight: 700;
      color: var(--meeting-text);
    }

    .rich-editor-wrap {
      display: flex;
      flex: 1;
      flex-direction: column;
      min-height: 0;
      border-radius: 10px;
    }

    .rich-editor-toolbar {
      flex-shrink: 0;
    }

    .rich-editor-body {
      flex: 1;
      height: auto !important;
      min-height: 0;
    }
  }
}

.rich-editor-wrap {
  overflow: hidden;
  background: #fff;
  border: 1px solid var(--meeting-border);
  border-radius: 8px;

  &.is-disabled {
    opacity: 0.78;
  }
}

.rich-editor-toolbar {
  border-bottom: 1px solid var(--meeting-border);

  :deep(.w-e-bar) {
    background: var(--meeting-surface);
  }
}

.rich-editor-body {
  height: 240px !important;
  overflow-y: auto;

  :deep(.w-e-text-container) {
    font-size: 14px;
    color: var(--meeting-text);
  }
}

.editor-label-row {
  display: flex;
  gap: 10px;
  align-items: center;
  justify-content: space-between;
}

.decision-actions {
  display: flex;
  gap: 8px;
  align-items: center;
}

.editor-label {
  font-size: 13px;
  font-weight: 600;
  color: var(--meeting-text);
}

.decision-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.decision-row {
  display: flex;
  gap: 10px;
  align-items: flex-start;
  border-radius: 8px;
  transition:
    background-color 0.15s ease,
    box-shadow 0.15s ease;

  &.is-delete-hover {
    background: var(--el-color-primary-light-9);
    box-shadow:
      0 0 0 6px var(--el-color-primary-light-9),
      0 0 0 7px var(--el-color-primary-light-7);
  }
}

.decision-index {
  display: inline-flex;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  margin-top: 4px;
  font-size: 12px;
  font-weight: 600;
  color: var(--el-color-primary);
  background: var(--el-color-primary-light-9);
  border-radius: 999px;
}

.decision-input {
  flex: 1;
}

.decision-empty {
  padding: 14px;
}

/* AI 生成决策勾选弹窗 */
.ai-decisions-tip {
  padding: 8px 12px;
  margin-bottom: 12px;
  font-size: 13px;
  line-height: 1.6;
  color: var(--el-color-primary);
  background: var(--el-color-primary-light-9);
  border: 1px solid var(--el-color-primary-light-7);
  border-radius: 8px;
}

.ai-decision-list {
  max-height: 360px;
  padding: 2px;
  overflow-y: auto;
}

.ai-decision-checks {
  display: flex;
  flex-direction: column;
  gap: 8px;
  width: 100%;
}

.ai-decision-item {
  display: flex;
  align-items: flex-start;
  width: 100%;
  height: auto;
  padding: 10px 12px;
  margin-right: 0;
  white-space: normal;
  background: #f7f9fc;
  border: 1px solid var(--pure-border-color);
  border-radius: 8px;
  transition:
    background-color 0.15s ease,
    border-color 0.15s ease;

  &:hover {
    border-color: var(--el-color-primary-light-5);
  }

  &.is-checked {
    background: var(--el-color-primary-light-9);
    border-color: var(--el-color-primary-light-5);
  }

  :deep(.el-checkbox__input) {
    margin-top: 2px;
  }

  :deep(.el-checkbox__label) {
    display: inline-flex;
    gap: 8px;
    align-items: flex-start;
    padding-left: 8px;
    font-size: 13px;
    line-height: 1.5;
    color: #1f2329;
    white-space: normal;
  }
}

.ai-decision-index {
  display: inline-flex;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  font-size: 12px;
  font-weight: 600;
  color: var(--el-color-primary);
  background: #fff;
  border: 1px solid var(--el-color-primary-light-7);
  border-radius: 999px;
}

.ai-decision-text {
  flex: 1;
  word-break: break-word;
}

.dialog-footer {
  display: flex;
  gap: 10px;
  justify-content: flex-end;
}

.dialog-footer .el-button + .el-button {
  margin-left: 0;
}

.doc-card {
  display: flex;
  gap: 8px;
  align-items: center;
  padding: 8px 12px;
  font-size: 12px;
  color: var(--meeting-text-secondary);
  background: #fff;
  border: 1px dashed var(--meeting-border);
  border-radius: 8px;
}

.detail-card {
  padding: 16px 18px;
  margin-bottom: 16px;
  background: var(--meeting-surface);
  border: 1px solid var(--meeting-border);
  border-radius: 10px;
}

.edit-window-tip {
  display: flex;
  gap: 8px;
  align-items: center;
  padding: 8px 12px;
  margin-bottom: 16px;
  font-size: 13px;
  line-height: 1.6;
  color: var(--el-color-primary);
  background: var(--el-color-primary-light-9);
  border: 1px solid var(--el-color-primary-light-7);
  border-radius: 8px;

  svg {
    flex-shrink: 0;
    width: 16px;
    height: 16px;
  }
}

.info-rows {
  display: flex;
  flex-direction: column;
  gap: 0;
  margin-top: 2px;
}

.info-row {
  display: flex;
  gap: 12px;
  align-items: center;
  justify-content: space-between;
  padding: 10px 0;
  border-bottom: 1px solid var(--meeting-border);

  &:last-child {
    padding-bottom: 0;
    border-bottom: none;
  }
}

.info-row-label {
  display: inline-flex;
  flex-shrink: 0;
  gap: 8px;
  align-items: center;
  font-size: 13px;
  color: var(--meeting-text-secondary);
}

.info-icon-pill {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  font-size: 13px;
  color: var(--el-color-primary);
  background: var(--el-color-primary-light-9);
  border-radius: 6px;

  svg {
    width: 14px;
    height: 14px;
  }
}

.info-row-value {
  display: inline-flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
  justify-content: flex-end;
  font-size: 13px;
  font-weight: 600;
  color: var(--meeting-text);
  text-align: right;
}

.doc-icon {
  display: inline-flex;
  align-items: center;
  color: var(--meeting-text-muted);

  svg {
    width: 14px;
    height: 14px;
  }
}

.doc-label {
  flex-shrink: 0;
  color: var(--meeting-text-secondary);
}

.detail-empty {
  display: flex;
  flex: 1;
  align-items: center;
  justify-content: center;
  height: 100%;
}

.meeting-shared-panel {
  display: flex;
  flex-direction: column;
  flex-shrink: 0;
  width: 340px;
  overflow: hidden;
  transition: width 0.22s ease;

  &.is-collapsed {
    width: 48px;
  }
}

.right-files-scroll {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 16px;
  padding: 14px 16px;
  overflow-y: auto;
}

.right-section {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.right-section-header {
  display: flex;
  gap: 8px;
  align-items: center;
  justify-content: space-between;
}

.right-section-title {
  display: inline-flex;
  gap: 6px;
  align-items: center;
  font-size: 14px;
  font-weight: 700;
  color: var(--meeting-text);

  &::before {
    flex-shrink: 0;
    width: 4px;
    height: 14px;
    content: "";
    background: var(--el-color-primary);
    border-radius: 2px;
  }
}

.right-upload-option {
  margin-top: -4px;
}

.right-file-meta {
  display: flex;
  gap: 8px;
  align-items: center;
  justify-content: space-between;
}

.right-empty {
  padding: 14px 10px;
  font-size: 12px;
}

.shared-cards-wrap {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.doc-logs-body {
  padding: 4px 6px 16px;
}

.doc-log-card {
  padding: 10px 12px;
  background: #f7f9fc;
  border: 1px solid var(--pure-border-color);
  border-radius: 8px;
}

.doc-log-head {
  display: flex;
  gap: 8px;
  align-items: center;
  justify-content: space-between;
}

.doc-log-operator {
  display: flex;
  gap: 6px;
  align-items: center;
}

.doc-log-name {
  font-size: 13px;
  font-weight: 600;
  color: #1f2329;
}

.doc-log-brief {
  margin-top: 6px;
  font-size: 12px;
  color: #6b7280;
}

.doc-log-snapshot {
  padding-top: 10px;
  margin-top: 10px;
  font-size: 12px;
  line-height: 1.5;
  color: #4b5563;
  border-top: 1px dashed var(--pure-border-color);
}

.snapshot-label {
  margin-bottom: 4px;
  font-weight: 600;
  color: #6b7280;
}

.snapshot-text {
  margin-bottom: 8px;
  word-break: break-word;
  white-space: pre-wrap;
}

.snapshot-list {
  padding-left: 18px;
  margin: 0;

  li {
    margin-bottom: 2px;
  }
}

.shared-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 16px 18px 12px;
  border-bottom: 1px solid var(--meeting-border);
}

.shared-title-wrap {
  display: flex;
  gap: 8px;
  align-items: center;
}

.shared-title {
  margin: 0;
  font-size: 16px;
  font-weight: 700;
  color: var(--meeting-text);
}

.shared-tip {
  font-size: 13px;
  line-height: 1.6;
}

.shared-file-card {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 12px;
  background: #fff;
  border: 1px solid var(--meeting-border);
  border-radius: 8px;
  transition: border-color 0.15s ease;

  &:hover {
    border-color: var(--el-color-primary-light-5);
  }
}

.shared-file-head {
  display: flex;
  gap: 8px;
  align-items: center;
  justify-content: space-between;
}

.shared-uploader {
  display: flex;
  gap: 5px;
  align-items: center;
  min-width: 0;
  font-size: 12px;
  font-weight: 500;
  color: var(--meeting-text-secondary);

  svg {
    flex-shrink: 0;
    width: 13px;
    height: 13px;
    color: var(--meeting-text-muted);
  }

  span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
}

.shared-file-link {
  display: flex;
  gap: 6px;
  align-items: flex-start;
  font-size: 13px;
  line-height: 1.4;
  color: var(--el-color-primary);
  text-decoration: none;
  word-break: break-all;

  &:hover {
    text-decoration: underline;
  }

  &.is-disabled {
    color: var(--meeting-text-secondary);
    pointer-events: none;
  }
}

.shared-link-icon {
  display: inline-flex;
  flex-shrink: 0;
  margin-top: 2px;

  svg {
    width: 15px;
    height: 15px;
  }
}

.shared-file-time {
  font-size: 12px;
  color: var(--meeting-text-muted);
}

.shrink-0 {
  flex-shrink: 0;
}

.meeting-item.is-muted {
  opacity: 0.72;
}

.meeting-item.is-ongoing:not(.is-active) {
  border-left-color: var(--el-color-primary);
}

.status-badge {
  :deep(.el-tag__content) {
    display: inline-flex;
    gap: 5px;
    align-items: center;
  }
}

/* 状态标签：只用主色蓝的深浅区分（进行中实心 → 审批中中蓝 → 未开始浅蓝 → 已结束灰） */
.status-tag {
  font-weight: 600;
  border-radius: 6px;

  &.tone-solid {
    --el-tag-bg-color: var(--el-color-primary);
    --el-tag-border-color: var(--el-color-primary);
    --el-tag-text-color: #fff;
  }

  &.tone-medium {
    --el-tag-bg-color: var(--el-color-primary-light-7);
    --el-tag-border-color: var(--el-color-primary-light-5);
    --el-tag-text-color: var(--el-color-primary-dark-2);
  }

  &.tone-light {
    --el-tag-bg-color: var(--el-color-primary-light-9);
    --el-tag-border-color: var(--el-color-primary-light-7);
    --el-tag-text-color: var(--el-color-primary);
  }

  &.tone-muted {
    --el-tag-bg-color: #f5f7ff;
    --el-tag-border-color: #e6ebff;
    --el-tag-text-color: #a4b8fe;
  }
}

.btn-ico {
  display: inline-flex;
  align-items: center;
  justify-content: center;

  svg {
    width: 15px;
    height: 15px;
  }
}

.icon-btn-wrap {
  display: inline-flex;
  align-items: center;
}

/* 图标 + 文字时留间距；纯图标按钮（图标是最后一个子元素）不留 */
.btn-ico:not(:last-child) {
  margin-right: 6px;
}

.el-button.is-loading .btn-ico {
  display: none;
}

.status-dot {
  display: inline-block;
  width: 6px;
  height: 6px;
  background: currentcolor;
  border-radius: 999px;

  &.dot-ongoing {
    animation: meeting-pulse 1.6s ease-in-out infinite;
  }
}

@keyframes meeting-pulse {
  0%,
  100% {
    opacity: 1;
    transform: scale(1);
  }

  50% {
    opacity: 0.45;
    transform: scale(0.85);
  }
}

@media (width <= 1100px) {
  .info-attendee-grid {
    grid-template-columns: 1fr;
  }
}

@media (width <= 1200px) {
  .meeting-layout {
    flex-wrap: wrap;
    height: auto;
  }

  .meeting-shared-panel {
    width: 100%;
    max-height: 360px;
  }
}

@media (width <= 900px) {
  .meeting-layout {
    flex-direction: column;
    height: auto;
  }

  .meeting-sidebar {
    width: 100%;
    max-height: 420px;
  }
}

/* 录音转文字弹窗 */
.asr-tip {
  padding: 8px 12px;
  margin-bottom: 12px;
  font-size: 13px;
  line-height: 1.6;
  color: var(--el-color-primary);
  background: var(--el-color-primary-light-9);
  border: 1px solid var(--el-color-primary-light-7);
  border-radius: 8px;
}

.asr-submit-mode {
  margin-bottom: 12px;
}

.asr-url-panel {
  margin-bottom: 14px;
}

.asr-url-row {
  display: flex;
  gap: 8px;
  align-items: center;
}

.asr-url-hint {
  margin-top: 6px;
  font-size: 12px;
  line-height: 1.6;
  color: #8a919f;
}

.asr-uploader {
  width: 100%;
  margin-bottom: 14px;

  :deep(.el-upload-dragger) {
    display: flex;
    flex-direction: column;
    gap: 8px;
    align-items: center;
    justify-content: center;
    width: 100%;
    padding: 20px 16px;
    background: #f7f9fc;
    border-color: var(--pure-border-color);
    border-radius: 10px;

    &:hover {
      border-color: var(--el-color-primary-light-5);
    }
  }
}

.asr-upload-icon {
  font-size: 26px;
  color: var(--el-color-primary);
}

.asr-upload-text {
  font-size: 13px;
  line-height: 1.5;
  color: #6b7280;
  text-align: center;
}

.asr-upload-progress {
  width: 100%;
}

.asr-task-card {
  padding: 12px;
  margin-bottom: 14px;
  background: #f7f9fc;
  border: 1px solid var(--pure-border-color);
  border-radius: 10px;
}

.asr-task-head {
  display: flex;
  gap: 10px;
  align-items: center;
  justify-content: space-between;
}

.asr-task-name {
  display: flex;
  gap: 6px;
  align-items: center;
  min-width: 0;
  font-size: 13px;
  font-weight: 600;
  color: #1f2329;

  span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
}

.asr-task-meta {
  margin-top: 6px;
  font-size: 12px;
  color: #8a919f;
}

.asr-task-running {
  display: flex;
  gap: 6px;
  align-items: center;
  margin-top: 8px;
  font-size: 13px;
  color: var(--el-color-primary);
}

.asr-pulse {
  display: inline-block;
  width: 6px;
  height: 6px;
  background: currentcolor;
  border-radius: 999px;
  animation: meeting-pulse 1.6s ease-in-out infinite;
}

.asr-task-error {
  margin-top: 8px;
  font-size: 13px;
  line-height: 1.5;
  color: var(--el-color-danger);
  word-break: break-word;
}

.asr-audio {
  width: 100%;
  height: 36px;
  margin-top: 8px;
}

.asr-transcript-preview {
  max-height: 160px;
  padding: 10px 12px;
  margin-top: 10px;
  overflow-y: auto;
  font-size: 12px;
  line-height: 1.6;
  color: #4b5563;
  word-break: break-word;
  white-space: pre-wrap;
  background: #fff;
  border: 1px solid var(--pure-border-color);
  border-radius: 8px;
}

.asr-task-actions {
  display: flex;
  justify-content: flex-end;
  margin-top: 10px;
}

.asr-empty {
  padding: 16px 0;
  font-size: 13px;
  color: #8a919f;
  text-align: center;
}

.asr-history {
  margin-top: 4px;
}

.asr-history-title {
  margin-bottom: 8px;
  font-size: 13px;
  font-weight: 600;
  color: #1f2329;
}

.asr-history-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
  max-height: 180px;
  overflow-y: auto;
}

.asr-history-item {
  display: flex;
  gap: 8px;
  align-items: center;
  padding: 8px 10px;
  cursor: pointer;
  background: #fff;
  border: 1px solid var(--pure-border-color);
  border-radius: 8px;
  transition:
    background-color 0.15s ease,
    border-color 0.15s ease;

  &:hover {
    border-color: var(--el-color-primary-light-5);
  }

  &.is-active {
    background: var(--el-color-primary-light-9);
    border-color: var(--el-color-primary-light-5);
  }
}

.asr-history-name {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  font-size: 13px;
  color: #1f2329;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.asr-history-time {
  flex-shrink: 0;
  font-size: 12px;
  color: #8a919f;
}

/* 转写结果回填确认弹窗 */
.asr-apply-section {
  margin-bottom: 12px;
}

.asr-apply-label {
  margin-bottom: 6px;
  font-size: 13px;
  font-weight: 600;
  color: #1f2329;
}

.asr-apply-file {
  display: flex;
  flex-direction: column;
  padding: 8px 12px;
  font-size: 13px;
  color: #1f2329;
  background: #f7f9fc;
  border: 1px solid var(--pure-border-color);
  border-radius: 8px;
}

.asr-apply-file-name {
  word-break: break-all;
}

.asr-apply-transcript {
  max-height: 240px;
  padding: 12px;
  overflow-y: auto;
  font-size: 13px;
  line-height: 1.7;
  color: #1f2329;
  word-break: break-word;
  white-space: pre-wrap;
  background: #f7f9fc;
  border: 1px solid var(--pure-border-color);
  border-radius: 8px;
}

.asr-apply-decisions {
  max-height: 180px;
  padding: 2px;
  overflow-y: auto;
}

.asr-apply-hint {
  font-size: 12px;
  color: #8a919f;
}
</style>
