<script setup lang="ts">
import { ref, shallowRef, computed, watch, nextTick, onMounted, onBeforeUnmount } from "vue";
import { useRoute } from "vue-router";
import "@wangeditor/editor/dist/css/style.css";
import { Editor, Toolbar } from "@wangeditor/editor-for-vue";
import type {
  IDomEditor,
  IToolbarConfig,
  IEditorConfig
} from "@wangeditor/editor";
import { ElMessage, type UploadRequestOptions } from "element-plus";
import {
  Clock,
  Location,
  Refresh,
  Document,
  Link,
  User,
  Upload,
  Plus,
  Delete,
  Fold,
  Expand,
  DArrowRight,
  DArrowLeft,
  MagicStick
} from "@element-plus/icons-vue";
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
  type MeetingRole,
  type MeetingRoomBookItem,
  type MeetingRoomFileItem,
  type SharedMeetingFileItem,
  type MeetingAttendeeItem,
  type MeetingRoomDoc,
  type MeetingRoomDocLog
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

const STATUS_MAP: Record<
  string,
  { label: string; type: "success" | "warning" | "info" | "danger" }
> = {
  SUCCESS: { label: "已预定", type: "success" },
  APPROVALING: { label: "审批中", type: "warning" },
  CANCELLED: { label: "已取消", type: "info" },
  REFUSED: { label: "已拒绝", type: "danger" },
  INIT: { label: "初始", type: "info" }
};

const RESPONSE_STATUS_MAP: Record<string, string> = {
  accepted: "已接受",
  declined: "已拒绝",
  tentative: "待定",
  needsAction: "未回复"
};

const getStatusMeta = (status?: string) => {
  if (!status) return { label: "-", type: "info" as const };
  return STATUS_MAP[status] || { label: status, type: "info" as const };
};

interface MeetingStatusMeta {
  key: "ongoing" | "upcoming" | "ended" | "approvaling" | "cancelled" | "refused" | "init";
  label: string;
  tagType: "success" | "primary" | "warning" | "info" | "danger";
  muted: boolean;
}

const getMeetingStatusMeta = (item: MeetingRoomBookItem): MeetingStatusMeta => {
  const bookStatus = item.bookStatus;
  if (bookStatus === "CANCELLED") {
    return { key: "cancelled", label: "已取消", tagType: "info", muted: true };
  }
  if (bookStatus === "REFUSED") {
    return { key: "refused", label: "已拒绝", tagType: "danger", muted: true };
  }
  if (bookStatus === "APPROVALING") {
    return { key: "approvaling", label: "审批中", tagType: "warning", muted: false };
  }
  if (bookStatus === "INIT") {
    return { key: "init", label: "待确认", tagType: "info", muted: false };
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
      return { key: "upcoming", label: "未开始", tagType: "primary", muted: false };
    }
    if (now >= startMs && now <= endMs) {
      return { key: "ongoing", label: "进行中", tagType: "success", muted: false };
    }
    return { key: "ended", label: "已结束", tagType: "info", muted: true };
  }
  if (!Number.isNaN(startMs)) {
    return now < startMs
      ? { key: "upcoming", label: "未开始", tagType: "primary", muted: false }
      : { key: "ended", label: "已结束", tagType: "info", muted: true };
  }
  const fallback = getStatusMeta(bookStatus);
  return {
    key: "upcoming",
    label: fallback.label,
    tagType: fallback.type,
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
    return { canEdit: false, reason: "会议已取消，当前为只读状态", graceTip: "" };
  }
  if (item.bookStatus === "REFUSED") {
    return { canEdit: false, reason: "会议已拒绝，当前为只读状态", graceTip: "" };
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

const getAvatarChar = (person: MeetingAttendeeItem) => {
  const name = (person.displayName || person.userId || "人").trim();
  return name.slice(-1);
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
    console.error("获取纪要编辑记录失败:", err);
    ElMessage.error(err?.message || "获取编辑记录失败");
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
  const text = html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  return text || "（空）";
};

const handleGenerateDecisions = async () => {
  const current = selectedMeeting.value;
  if (!current || !canEditMeeting.value) return;
  const plainText = (
    editorRef.value?.getText?.() ||
    docSummary.value.replace(/<[^>]+>/g, " ")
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
    const cleaned = generated.map(item => String(item).trim()).filter(Boolean);
    if (cleaned.length === 0) {
      ElMessage.info("未从会议纪要中提取到明确的决策与共识");
      return;
    }
    const existingSet = new Set(docDecisions.value.map(i => i.trim()));
    const toAppend = cleaned.filter(item => !existingSet.has(item));
    if (toAppend.length === 0) {
      ElMessage.info("生成的决策与共识已存在于列表中");
      return;
    }
    docDecisions.value.push(...toAppend);
    ElMessage.success(`已生成并追加 ${toAppend.length} 条决策与共识`);
  } catch (err: any) {
    console.error("AI 生成决策失败:", err);
    ElMessage.error(err?.message || "AI 生成决策失败");
  } finally {
    aiGenerating.value = false;
  }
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
  docDecisions.value.splice(index, 1);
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

onBeforeUnmount(() => {
  clearAutoSaveTimer();
  editorRef.value?.destroy();
});

const selectMeeting = (item: MeetingRoomBookItem) => {
  extraSelectedMeeting.value = null;
  selectedId.value = item.id;
};

const handleRoleChange = () => {
  pageNo.value = 1;
  fetchMeetings();
};

const handleCurrentChange = (page: number) => {
  pageNo.value = page;
  fetchMeetings();
};

watch(selectedId, newId => {
  clearAutoSaveTimer();
  if (newId !== null) {
    fetchDoc(newId);
    fetchSharedFiles(newId);
    fetchAttendees(newId);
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
        title="展开会议列表"
        @click="leftCollapsed = false"
      >
        <el-button
          :icon="Expand"
          circle
          size="small"
          @click.stop="leftCollapsed = false"
        />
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
              type="warning"
              effect="light"
              size="small"
            >
              超管
            </el-tag>
          </div>
          <div class="header-actions">
            <el-button
              :icon="Refresh"
              circle
              size="small"
              :loading="loading"
              title="刷新列表"
              @click="fetchMeetings"
            />
            <el-button
              :icon="Fold"
              circle
              size="small"
              title="折叠列表"
              @click="leftCollapsed = true"
            />
          </div>
        </div>

      <div class="sidebar-filter">
        <el-radio-group
          v-model="roleFilter"
          size="small"
          class="role-tabs"
          @change="handleRoleChange"
        >
          <el-radio-button value="">全部</el-radio-button>
          <el-radio-button value="ORGANIZER">我主持</el-radio-button>
          <el-radio-button value="ATTENDEE">我参与</el-radio-button>
        </el-radio-group>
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
            <span class="meeting-item-title" :title="item.title">
              {{ item.title || "未命名会议" }}
            </span>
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
            <el-icon><Clock /></el-icon>
            <span>{{ formatMeetingTime(item.startTime, item.endTime) }}</span>
          </div>

          <div class="meeting-item-bottom">
            <div class="meeting-item-location">
              <el-icon><Location /></el-icon>
              <span :title="item.roomName">{{ item.roomName || "-" }}</span>
            </div>
            <el-tag
              :type="getMeetingStatusMeta(item).tagType"
              effect="light"
              size="small"
              class="shrink-0 status-badge"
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
          background
          @current-change="handleCurrentChange"
        />
      </div>
      </template>
    </aside>

    <!-- 右侧：会议详情 -->
    <main class="meeting-detail">
      <template v-if="selectedMeeting">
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
                :type="getMeetingStatusMeta(selectedMeeting).tagType"
                effect="light"
                class="status-badge"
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

        <el-alert
          v-if="!canEditMeeting && meetingEditState.reason"
          :title="meetingEditState.reason"
          type="info"
          :closable="false"
          show-icon
          class="edit-window-alert"
        />
        <el-alert
          v-else-if="meetingEditState.graceTip"
          :title="meetingEditState.graceTip"
          type="warning"
          :closable="false"
          show-icon
          class="edit-window-alert"
        />

        <!-- 基本信息 & 参会人员 左右分布 -->
        <div class="info-attendee-grid">
          <section class="detail-card info-card-section">
            <h3 class="section-title">基本信息</h3>
            <div class="info-rows">
              <div class="info-row">
                <div class="info-row-label">
                  <span class="info-icon-pill">
                    <el-icon><Clock /></el-icon>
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
                    <el-icon><Location /></el-icon>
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
                    <el-icon><Document /></el-icon>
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
              <el-button
                :icon="Refresh"
                circle
                size="small"
                :loading="attendeesLoading"
                title="刷新参会人员"
                @click="fetchAttendees(selectedMeeting.id)"
              />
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
                <span
                  class="attendee-avatar"
                  :class="{ 'is-host': isAttendeeHost(person) }"
                >
                  {{ getAvatarChar(person) }}
                </span>
                <div class="attendee-meta">
                  <div class="attendee-name-row">
                    <span class="attendee-name">
                      {{ person.displayName || person.userId || "参会人" }}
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
              <el-tag type="success" effect="light" size="small">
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
            </div>
            <div class="header-actions">
              <el-button
                size="small"
                :icon="Clock"
                plain
                @click="openDocLogsDrawer"
              >
                编辑记录
              </el-button>
              <el-button
                type="primary"
                size="small"
                :loading="docSaving"
                :disabled="!canEditMeeting"
                @click="handleSaveDoc"
              >
                保存纪要
              </el-button>
            </div>
          </div>

          <div class="doc-editor">
            <div class="editor-block">
              <label class="editor-label">会议纪要</label>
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
                    :icon="MagicStick"
                    :loading="aiGenerating"
                    @click="handleGenerateDecisions"
                  >
                    AI 生成决策
                  </el-button>
                  <el-button
                    size="small"
                    link
                    type="primary"
                    :icon="Plus"
                    @click="addDecision"
                  >
                    新增决策
                  </el-button>
                </div>
              </div>

              <div v-if="docDecisions.length > 0" class="decision-list">
                <div
                  v-for="(_, index) in docDecisions"
                  :key="index"
                  class="decision-row"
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
                  <el-button
                    v-if="canEditMeeting"
                    :icon="Delete"
                    circle
                    size="small"
                    type="danger"
                    plain
                    title="删除此条决策"
                    @click="removeDecision(index)"
                  />
                </div>
              </div>
              <div v-else class="section-empty decision-empty">
                暂无决策与共识，点击「新增决策」添加
              </div>
            </div>

            <div class="doc-card">
              <el-icon class="doc-icon"><Document /></el-icon>
              <span class="doc-label">关联文档 ID：</span>
              <span class="mono-text">{{
                selectedMeeting.docId || "保存后自动生成"
              }}</span>
            </div>
          </div>
        </section>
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
        title="展开会议文件"
        @click="rightCollapsed = false"
      >
        <el-button
          :icon="DArrowLeft"
          circle
          size="small"
          @click.stop="rightCollapsed = false"
        />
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
            <el-button
              v-if="selectedMeeting"
              :icon="Refresh"
              circle
              size="small"
              :loading="sharedLoading"
              title="刷新共享文件"
              @click="fetchSharedFiles(selectedMeeting.id)"
            />
            <el-button
              :icon="DArrowRight"
              circle
              size="small"
              title="折叠会议文件"
              @click="rightCollapsed = true"
            />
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
                    :icon="Upload"
                    :loading="uploading"
                    :disabled="!canEditMeeting"
                  >
                    上传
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
                  <a
                    v-if="file.url"
                    :href="file.url"
                    target="_blank"
                    rel="noopener noreferrer"
                    class="shared-file-link"
                    :title="getFileName(file.url)"
                  >
                    <el-icon class="shared-link-icon"><Link /></el-icon>
                    <span>{{ getFileName(file.url) }}</span>
                  </a>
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
                      <el-popconfirm
                        title="确定删除该文件吗？"
                        confirm-button-text="删除"
                        cancel-button-text="取消"
                        :disabled="!canEditMeeting"
                        @confirm="handleDeleteFile(file)"
                      >
                        <template #reference>
                          <el-button
                            :icon="Delete"
                            circle
                            size="small"
                            type="danger"
                            plain
                            :loading="deletingFileUrl === file.url"
                            :disabled="!file.url || !canEditMeeting"
                            title="删除文件"
                          />
                        </template>
                      </el-popconfirm>
                    </div>
                  </div>
                </div>
              </div>

              <div v-else class="section-empty right-empty">
                暂无上传文件
              </div>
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
                      <el-icon><User /></el-icon>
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

                  <a
                    v-if="file.url"
                    :href="file.url"
                    target="_blank"
                    rel="noopener noreferrer"
                    class="shared-file-link"
                    :title="getFileName(file.url)"
                  >
                    <el-icon class="shared-link-icon"><Link /></el-icon>
                    <span>{{ getFileName(file.url) }}</span>
                  </a>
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

    <!-- 共享纪要编辑记录抽屉 -->
    <el-drawer
      v-model="docLogsVisible"
      title="纪要编辑记录"
      size="420px"
      append-to-body
    >
      <div v-loading="docLogsLoading" class="doc-logs-body">
        <el-empty
          v-if="!docLogsLoading && docLogs.length === 0"
          description="暂无编辑记录"
          :image-size="68"
        />

        <el-timeline v-else>
          <el-timeline-item
            v-for="log in docLogs"
            :key="log.id"
            :timestamp="(log.operatedAt || '').replace('T', ' ').slice(0, 19)"
            placement="top"
            :type="log.action === 'CREATE' ? 'success' : 'primary'"
          >
            <div class="doc-log-card">
              <div class="doc-log-head">
                <div class="doc-log-operator">
                  <span class="doc-log-name">
                    {{ log.operatorName || log.operatorUserId || "参会人" }}
                  </span>
                  <el-tag
                    :type="log.action === 'CREATE' ? 'success' : 'primary'"
                    size="small"
                    effect="light"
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
  </div>
</template>

<style scoped lang="scss">
.meeting-layout {
  display: flex;
  gap: 14px;
  height: calc(100vh - 104px);
  min-height: 560px;
  padding: 14px;
  background: var(--el-fill-color-lighter);
  box-sizing: border-box;
}

.meeting-sidebar {
  display: flex;
  flex-direction: column;
  width: 316px;
  flex-shrink: 0;
  background: var(--el-bg-color);
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 12px;
  box-shadow: 0 1px 3px rgba(15, 23, 42, 0.04);
  overflow: hidden;
  transition: width 0.22s ease;

  &.is-collapsed {
    width: 48px;
  }
}

.header-actions {
  display: flex;
  align-items: center;
  gap: 6px;
}

.collapsed-rail {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
  height: 100%;
  padding: 14px 4px;
  cursor: pointer;
  user-select: none;
  transition: background-color 0.15s ease;

  &:hover {
    background: var(--el-fill-color-light);
  }
}

.rail-label {
  writing-mode: vertical-rl;
  font-size: 13px;
  font-weight: 600;
  letter-spacing: 2px;
  color: var(--el-text-color-regular);
}

.sidebar-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 14px 16px 10px;
}

.sidebar-title-wrap {
  display: flex;
  align-items: center;
  gap: 8px;
}

.sidebar-title {
  margin: 0;
  font-size: 16px;
  font-weight: 600;
  color: var(--el-text-color-primary);
}

.sidebar-count {
  padding: 1px 8px;
  font-size: 12px;
  font-weight: 500;
  color: var(--el-color-primary);
  background: var(--el-color-primary-light-9);
  border-radius: 999px;
}

.sidebar-filter {
  padding: 0 16px 12px;
  border-bottom: 1px solid var(--el-border-color-lighter);
}

.role-tabs {
  display: flex;
  width: 100%;

  :deep(.el-radio-button) {
    flex: 1;
  }

  :deep(.el-radio-button__inner) {
    width: 100%;
  }
}

.sidebar-list {
  flex: 1;
  overflow-y: auto;
  padding: 10px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.meeting-item {
  padding: 12px 14px;
  border: 1px solid var(--el-border-color-lighter);
  border-left: 3px solid transparent;
  border-radius: 8px;
  cursor: pointer;
  transition: all 0.18s ease;
  background: var(--el-bg-color);

  &:hover {
    border-color: var(--el-border-color);
    background: var(--el-fill-color-light);
  }

  &.is-active {
    border-color: var(--el-color-primary-light-7);
    border-left-color: var(--el-color-primary);
    background: var(--el-color-primary-light-9);
  }
}

.meeting-item-top {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 8px;
}

.meeting-item-title {
  font-size: 14px;
  font-weight: 600;
  line-height: 1.4;
  color: var(--el-text-color-primary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.meeting-item-meta {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  color: var(--el-text-color-secondary);
  margin-bottom: 6px;
}

.meeting-item-bottom {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.meeting-item-location {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  font-size: 12px;
  color: var(--el-text-color-secondary);

  span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
}

.sidebar-pagination {
  display: flex;
  justify-content: center;
  padding: 10px 12px;
  border-top: 1px solid var(--el-border-color-lighter);
}

.meeting-detail {
  flex: 1;
  min-width: 0;
  background: var(--el-bg-color);
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 12px;
  box-shadow: 0 1px 3px rgba(15, 23, 42, 0.04);
  padding: 20px 24px;
  overflow-y: auto;
}

.detail-header {
  padding-bottom: 18px;
  margin-bottom: 20px;
  border-bottom: 1px solid var(--el-border-color-lighter);
}

.detail-header-main {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.detail-title {
  margin: 0;
  font-size: 20px;
  font-weight: 600;
  color: var(--el-text-color-primary);
  line-height: 1.4;
}

.detail-badges {
  display: flex;
  align-items: center;
  gap: 8px;
}

.detail-section {
  margin-bottom: 24px;
}

.section-header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 12px;
}

.section-title-group {
  display: flex;
  align-items: baseline;
  gap: 10px;
}

.section-title {
  margin: 0 0 12px;
  font-size: 15px;
  font-weight: 600;
  color: var(--el-text-color-primary);
}

.section-header .section-title {
  margin-bottom: 0;
}

.section-count {
  font-size: 12px;
  color: var(--el-text-color-secondary);
}

.autosave-status {
  font-size: 12px;

  &.is-pending {
    color: var(--el-color-warning);
  }

  &.is-saving {
    color: var(--el-color-primary);
  }

  &.is-saved {
    color: var(--el-color-success);
  }

  &.is-error {
    color: var(--el-color-danger);
  }
}

.upload-actions {
  display: flex;
  align-items: center;
  gap: 12px;
}

.desc-inline {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.desc-icon {
  color: var(--el-text-color-secondary);
}

.duration-pill {
  padding: 1px 8px;
  font-size: 12px;
  color: var(--el-text-color-secondary);
  background: var(--el-fill-color);
  border-radius: 999px;
}

.mono-text {
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-size: 13px;
  color: var(--el-text-color-regular);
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
  margin-bottom: 0;
  min-width: 0;
}

.attendee-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
  gap: 10px;
  max-height: 210px;
  overflow-y: auto;
  padding-right: 2px;
}

@media (max-width: 1100px) {
  .info-attendee-grid {
    grid-template-columns: 1fr;
  }
}

.attendee-chip {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 9px 12px;
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 8px;
  background: var(--el-fill-color-blank);

  &.is-host {
    border-color: var(--el-color-primary-light-7);
    background: var(--el-color-primary-light-9);
  }
}

.attendee-avatar {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 30px;
  height: 30px;
  font-size: 13px;
  font-weight: 600;
  color: var(--el-text-color-regular);
  background: var(--el-fill-color);
  border-radius: 999px;
  flex-shrink: 0;

  &.is-host {
    color: #fff;
    background: var(--el-color-primary);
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
  align-items: center;
  gap: 6px;
}

.attendee-name {
  font-size: 13px;
  font-weight: 500;
  color: var(--el-text-color-primary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.attendee-status {
  font-size: 11px;
  color: var(--el-text-color-secondary);
}

.file-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.file-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 12px 14px;
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 8px;
  background: var(--el-fill-color-blank);
}

.file-item-left {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}

.file-item-actions {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-shrink: 0;
}

.file-icon {
  color: var(--el-color-primary);
  font-size: 16px;
  flex-shrink: 0;
}

.file-info {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.file-name {
  font-size: 14px;
  color: var(--el-color-primary);
  text-decoration: none;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;

  &:hover {
    text-decoration: underline;
  }
}

.file-time {
  font-size: 12px;
  color: var(--el-text-color-secondary);
}

.section-empty {
  padding: 20px;
  text-align: center;
  font-size: 13px;
  color: var(--el-text-color-secondary);
  background: var(--el-fill-color-lighter);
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
}

.rich-editor-wrap {
  border: 1px solid var(--el-border-color-light);
  border-radius: 8px;
  overflow: hidden;
  background: var(--el-bg-color);

  &.is-disabled {
    opacity: 0.78;
  }
}

.rich-editor-toolbar {
  border-bottom: 1px solid var(--el-border-color-lighter);
}

.rich-editor-body {
  height: 240px !important;
  overflow-y: auto;
}

.editor-label-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.decision-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}

.editor-label {
  font-size: 13px;
  font-weight: 500;
  color: var(--el-text-color-regular);
}

.decision-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.decision-row {
  display: flex;
  align-items: flex-start;
  gap: 10px;
}

.decision-index {
  display: inline-flex;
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
  flex-shrink: 0;
}

.decision-input {
  flex: 1;
}

.decision-empty {
  padding: 14px;
}

.doc-card {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 12px;
  background: var(--el-fill-color-lighter);
  border: 1px dashed var(--el-border-color-lighter);
  border-radius: 8px;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}

.detail-card {
  padding: 16px 20px;
  margin-bottom: 16px;
  background: var(--el-bg-color);
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 10px;
  box-shadow: 0 1px 2px rgba(15, 23, 42, 0.03);
}

.edit-window-alert {
  margin-bottom: 16px;
  border-radius: 8px;
}

.info-rows {
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin-top: 10px;
}

.info-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 9px 0;
  border-bottom: 1px solid var(--el-border-color-extra-light);

  &:last-child {
    border-bottom: none;
    padding-bottom: 0;
  }
}

.info-row-label {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
  color: var(--el-text-color-secondary);
  flex-shrink: 0;
}

.info-icon-pill {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  border-radius: 6px;
  color: var(--el-color-primary);
  background: var(--el-color-primary-light-9);
  font-size: 13px;
}

.info-row-value {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
  font-size: 13px;
  font-weight: 500;
  color: var(--el-text-color-primary);
  text-align: right;
}

.doc-icon {
  color: var(--el-text-color-secondary);
}

.doc-label {
  color: var(--el-text-color-secondary);
  flex-shrink: 0;
}

.detail-empty {
  display: flex;
  align-items: center;
  justify-content: center;
  height: 100%;
}

.meeting-shared-panel {
  display: flex;
  flex-direction: column;
  width: 340px;
  flex-shrink: 0;
  background: var(--el-bg-color);
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 12px;
  box-shadow: 0 1px 3px rgba(15, 23, 42, 0.04);
  overflow: hidden;
  transition: width 0.22s ease;

  &.is-collapsed {
    width: 48px;
  }
}

.right-files-scroll {
  flex: 1;
  overflow-y: auto;
  padding: 12px;
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.right-section {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.right-section-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.right-section-title {
  font-size: 13px;
  font-weight: 600;
  color: var(--el-text-color-primary);
}

.right-upload-option {
  margin-top: -2px;
}

.right-file-meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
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
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 8px;
  background: var(--el-fill-color-blank);
}

.doc-log-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.doc-log-operator {
  display: flex;
  align-items: center;
  gap: 6px;
}

.doc-log-name {
  font-size: 13px;
  font-weight: 600;
  color: var(--el-text-color-primary);
}

.doc-log-brief {
  margin-top: 6px;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}

.doc-log-snapshot {
  margin-top: 10px;
  padding-top: 10px;
  border-top: 1px dashed var(--el-border-color-lighter);
  font-size: 12px;
  color: var(--el-text-color-regular);
  line-height: 1.5;
}

.snapshot-label {
  font-weight: 600;
  color: var(--el-text-color-secondary);
  margin-bottom: 4px;
}

.snapshot-text {
  margin-bottom: 8px;
  white-space: pre-wrap;
  word-break: break-word;
}

.snapshot-list {
  margin: 0;
  padding-left: 18px;

  li {
    margin-bottom: 2px;
  }
}

.shared-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 14px 16px;
  border-bottom: 1px solid var(--el-border-color-lighter);
}

.shared-title-wrap {
  display: flex;
  align-items: center;
  gap: 8px;
}

.shared-title {
  margin: 0;
  font-size: 15px;
  font-weight: 600;
  color: var(--el-text-color-primary);
}

.shared-list {
  flex: 1;
  overflow-y: auto;
  padding: 12px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.shared-tip {
  font-size: 13px;
  line-height: 1.6;
}

.shared-tip-sub {
  margin-top: 6px;
  font-size: 11px;
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  color: var(--el-text-color-placeholder);
  word-break: break-all;
}

.shared-file-card {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 12px;
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 8px;
  background: var(--el-fill-color-blank);
  transition: border-color 0.15s ease;

  &:hover {
    border-color: var(--el-border-color);
  }
}

.shared-file-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.shared-uploader {
  display: flex;
  align-items: center;
  gap: 5px;
  min-width: 0;
  font-size: 12px;
  font-weight: 500;
  color: var(--el-text-color-regular);

  span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
}

.shared-file-link {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  font-size: 13px;
  line-height: 1.4;
  color: var(--el-color-primary);
  text-decoration: none;
  word-break: break-all;

  &:hover {
    text-decoration: underline;
  }

  &.is-disabled {
    color: var(--el-text-color-secondary);
    pointer-events: none;
  }
}

.shared-link-icon {
  margin-top: 2px;
  flex-shrink: 0;
}

.shared-file-time {
  font-size: 11px;
  color: var(--el-text-color-secondary);
}

.shrink-0 {
  flex-shrink: 0;
}

.meeting-item.is-muted {
  opacity: 0.72;
}

.meeting-item.is-ongoing:not(.is-active) {
  border-left-color: var(--el-color-success);
}

.status-badge {
  :deep(.el-tag__content) {
    display: inline-flex;
    align-items: center;
    gap: 5px;
  }
}

.status-dot {
  display: inline-block;
  width: 6px;
  height: 6px;
  border-radius: 999px;
  background: currentColor;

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

@media (max-width: 1200px) {
  .meeting-layout {
    flex-wrap: wrap;
    height: auto;
  }

  .meeting-shared-panel {
    width: 100%;
    max-height: 360px;
  }
}

@media (max-width: 900px) {
  .meeting-layout {
    flex-direction: column;
    height: auto;
  }

  .meeting-sidebar {
    width: 100%;
    max-height: 420px;
  }
}
</style>
