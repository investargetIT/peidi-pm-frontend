import { ref } from "vue";
import { getUserPage } from "@/api/ui";

/** 员工 dingId -> 姓名 缓存（全局只拉一次） */
const nameMap = ref<Map<string, string>>(new Map());
let loaded = false;
let loading: Promise<void> | null = null;

/**
 * 获取（并缓存）员工姓名映射；组件里直接当作 Map 使用（template 会自动解包 ref）。
 */
export const useUserNameMap = () => {
  if (!loaded && !loading) {
    loading = getUserPage({ pageNo: 1, pageSize: 10000 })
      .then((res: any) => {
        const m = new Map<string, string>();
        (res?.data?.records || []).forEach((u: any) => {
          if (u?.dingId) m.set(String(u.dingId), u.fullName || u.username || "");
        });
        nameMap.value = m;
      })
      .catch(() => {})
      .finally(() => {
        loaded = true;
        loading = null;
      });
  }
  return nameMap;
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
