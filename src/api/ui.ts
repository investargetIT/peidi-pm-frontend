import { http } from "@/utils/http";

const baseUrlApi = (url: string) => `https://api.peidigroup.cn/ui${url}`;

export interface UiUserRecord {
  id: string;
  userId: string; // 内部 snowflake id
  dingId?: string; // 钉钉 userid（任务系统作为 emplId/userId 使用）
  fullName: string;
  site?: string;
  deptId?: string | number;
  avatarUrl?: string;
  [property: string]: any;
}

/** 员工分页列表（积分/HR 用户中心） */
export const getUserPage = (params?: object) => {
  return http.request("get", baseUrlApi("/user/page"), { params });
};
