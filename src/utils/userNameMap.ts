import { ref } from "vue";
import { getUserPage } from "@/api/ui";

/** 员工 dingId -> 姓名 / 头像 缓存（全局只拉一次） */
const nameMap = ref<Map<string, string>>(new Map());
const avatarMap = ref<Map<string, string>>(new Map());
let loaded = false;
let loading: Promise<void> | null = null;

const ensure = () => {
  if (loaded || loading) return;
  loading = getUserPage({ pageNo: 1, pageSize: 10000 })
    .then((res: any) => {
      const nm = new Map<string, string>();
      const am = new Map<string, string>();
      (res?.data?.records || []).forEach((u: any) => {
        // 任务里的 userId 可能是钉钉 userid（dingId），也可能是内部 id（没绑钉钉的员工）
        const keys = [u?.dingId, u?.userId, u?.id]
          .filter(Boolean)
          .map(k => String(k));
        keys.forEach(k => {
          nm.set(k, u.fullName || u.username || "");
          am.set(k, u.avatarUrl || "");
        });
      });
      nameMap.value = nm;
      avatarMap.value = am;
    })
    .catch(() => {})
    .finally(() => {
      loaded = true;
      loading = null;
    });
};

/** 姓名映射（template 里自动解包为 Map） */
export const useUserNameMap = () => {
  ensure();
  return nameMap;
};

/** 头像映射 */
export const useUserAvatarMap = () => {
  ensure();
  return avatarMap;
};

/**
 * 负责人的姓名（来自任务记录的 workerAds）。
 * 优先用 workerAds[].userName（后端有时会带），否则用 dingId 映射姓名。去重。
 */
export const leaderNamesFromWorkers = (
  workerAds: any[],
  map?: Map<string, string>
) => {
  const set = new Set<string>();
  (workerAds || []).forEach(a => {
    const name = a?.userName || map?.get(String(a?.userId)) || "";
    if (name) set.add(name);
  });
  return Array.from(set).join("、");
};
