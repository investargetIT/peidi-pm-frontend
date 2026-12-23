export function removeDuplicates(arr) {
  const seen = new Object();
  const result = [];
  for (const item of arr) {
    const value = item.value;
    if (!seen[value]) {
      seen[value] = true;
      result.push(item);
    }
  }
  return result;
}

export function extractEmplId(arr) {
  const result = [];
  for (const item of arr) {
    result.push(item.emplId || item.userId);
  }
  return result;
}

export function extractInfo(str) {
  const parts = str.split("/");
  const [nameAndFiles, workerMasterId] = parts;
  const nameAndFilesArr = nameAndFiles.split("#");
  const name = nameAndFilesArr[0];
  const filenames = nameAndFilesArr.slice(1);

  return {
    name: name,
    filename: filenames,
    workerMasterId: workerMasterId
  };
}

export function splitTaskType(val){
  let arr = val.split('&');
  return {
    value : arr[0],
    priority : arr[1]
  }
}

// 判断是否是外部承接人
export function isExternalTask(id) {
  const externalTask = localStorage.getItem('workerExEnum');
  if (!externalTask) return false;
  const externalTaskArr = JSON.parse(externalTask);
  return externalTaskArr.some(item => item.id === id);
}

/** 任务类型常用项置顶顺序（其余保持原顺序） */
const TASK_TYPE_FIRST = [
  "部门内",
  "跨部门协同",
  "总经办任务",
  "系统操作", // 后端实际为“系统操作等”
  "资源维护",
  "日常"
];

/** 设计部的工作类型：创意设计组 + 营销视觉组（deptId 固定，名称兜底） */
export const DESIGN_DEPT_IDS = [
  "858106826", // 创意设计组：包装设计 / 品牌设计 / 集团设计
  "858185566" // 营销视觉组：线上营销设计 / 商品详情页 / 拍摄 / 线下营销设计
];
const DESIGN_WORK_TYPES = [
  "包装设计",
  "品牌设计",
  "集团设计",
  "线上营销设计",
  "商品详情页",
  "拍摄",
  "线下营销设计"
];

/**
 * 是否为设计部工作类型（用于下拉里用不同颜色圆点区分）。
 * 优先按 deptId 判断，兼容只有名称（level2）的场景。
 */
export function isDesignWorkTypeItem(item) {
  if (!item) return false;
  if (DESIGN_DEPT_IDS.includes(String(item.deptId ?? ""))) return true;
  const name = item.level1 || item.level2 || "";
  return DESIGN_WORK_TYPES.some(t => name === t || name.startsWith(t));
}

/**
 * 工作类型圆点颜色：统一主色蓝点（类型区分交给分组标题）。
 */
export function workTypeDotColor() {
  return "#4870fd";
}

/**
 * 工作类型选项排序：公共类型（蓝点）放最上面，其余保持原顺序。
 */
export function sortWorkTypeOptions(list) {
  return (list || [])
    .map((it, idx) => ({ it, idx }))
    .sort(
      (a, b) =>
        (isPublicWorkType(b.it) ? 1 : 0) - (isPublicWorkType(a.it) ? 1 : 0) ||
        a.idx - b.idx
    )
    .map(x => x.it);
}

/**
 * 是否为公共工作类型（deptId <= 0，如个人事务 / 年度目标 / 月度目标 / 周目标）。
 * 用于下拉里加主色小圆点，和部门工作类型区分。
 */
export function isPublicWorkType(item) {
  const d = item?.deptId;
  if (d === null || d === undefined || d === "") return false;
  const n = Number(d);
  return !Number.isNaN(n) && n <= 0;
}

/**
 * 是否为“常用”任务类型（部门内/跨部门协同/总经办任务/系统操作等/资源维护/日常）。
 * 用于下拉里加主色小圆点做区分。
 */
export function isPrimaryTaskType(name) {
  const n = String(name || "").split("&")[0];
  return TASK_TYPE_FIRST.some(p => n === p || n.startsWith(p));
}

/**
 * 任务类型选项排序：常用 6 类放最前面，其余保持原顺序。
 * 兼容 value 形如 "部门内&17"（& 后面是优先级 id）的数据。
 */
export function sortTaskTypeOptions(list, getName) {
  const get = getName || (it => String(it?.value || "").split("&")[0]);
  const rank = it => {
    const name = get(it) || "";
    const i = TASK_TYPE_FIRST.findIndex(p => name === p || name.startsWith(p));
    return i === -1 ? TASK_TYPE_FIRST.length : i;
  };
  return (list || [])
    .map((it, idx) => ({ it, idx }))
    .sort((a, b) => rank(a.it) - rank(b.it) || a.idx - b.idx)
    .map(x => x.it);
}
