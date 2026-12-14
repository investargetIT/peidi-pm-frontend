/**
 * 校准任务系统使用的 ddUserInfo.userid。
 *
 * 任务里的 userId 可能是「钉钉 userid（dingId）」，
 * 未绑定钉钉的员工则是「用户中心内部 id」。
 * 历史登录可能把 userid 写成 null / 钉钉端 id，导致「分配给我的」查不到任务。
 * 这里用 user-check-info 的结果做一次自愈，刷新页面即可恢复，无需重新登录。
 */
export const repairTaskUserId = () => {
  try {
    const raw = localStorage.getItem("ddUserInfo");
    if (!raw) return;
    const dd = JSON.parse(raw) || {};
    const check =
      JSON.parse(localStorage.getItem("user-check-info") || "{}") || {};
    const canonical = check.dingId || check.id;
    let changed = false;
    if (canonical && String(dd.userid || "") !== String(canonical)) {
      dd.userid = canonical;
      changed = true;
    }
    if (!dd.name && check.username) {
      dd.name = check.username;
      changed = true;
    }
    if ((!dd.dept_id_list || !dd.dept_id_list.length) && check.deptId) {
      dd.dept_id_list = [check.deptId];
      changed = true;
    }
    if (changed) {
      localStorage.setItem("ddUserInfo", JSON.stringify(dd));
    }
  } catch {
    /* 忽略 */
  }
};
