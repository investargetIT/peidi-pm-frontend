import { storeToRefs } from "pinia";
import { getConfig } from "@/config";
import { emitter } from "@/utils/mitt";
import Avatar from "@/assets/user.jpg";
import { getTopMenu } from "@/router/utils";
import { useFullscreen } from "@vueuse/core";
import type { routeMetaType } from "../types";
import { useRouter, useRoute } from "vue-router";
import { router, remainingPaths } from "@/router";
import { computed, ref, type CSSProperties } from "vue";
import { useAppStoreHook } from "@/store/modules/app";
import { useUserStoreHook } from "@/store/modules/user";
import { useGlobal, isAllEmpty } from "@pureadmin/utils";
import { usePermissionStoreHook } from "@/store/modules/permission";
import { getUserPage } from "@/api/ui";
import { getToken } from "@/utils/auth";
import ExitFullscreen from "@iconify-icons/ri/fullscreen-exit-fill";
import Fullscreen from "@iconify-icons/ri/fullscreen-fill";

const errorInfo =
  "The current routing configuration is incorrect, please check the configuration";

// 当前登录人的钉钉头像（按 dingId 从员工接口获取，取不到再回退默认头像）
const remoteAvatarUrl = ref("");
let avatarTriedFor = "";
function loadDingAvatar() {
  try {
    // 未登录（无 token）不请求，避免触发鉴权拦截/登出跳转
    const tokenInfo: any = getToken();
    if (!tokenInfo?.accessToken) return;
    const dd = JSON.parse(localStorage.getItem("ddUserInfo") || "{}");
    const check = JSON.parse(localStorage.getItem("user-check-info") || "{}");
    const dingId = dd?.userid || dd?.dingId || check?.dingId;
    if (!dingId || avatarTriedFor === dingId) return;
    if (avatarTriedFor !== dingId) remoteAvatarUrl.value = "";
    avatarTriedFor = dingId;
    getUserPage({
      pageNo: 1,
      pageSize: 1,
      searchStr: JSON.stringify([
        { searchName: "dingId", searchType: "equals", searchValue: dingId }
      ])
    })
      .then((res: any) => {
        const url = res?.data?.records?.[0]?.avatarUrl;
        if (url) remoteAvatarUrl.value = url;
      })
      .catch(() => {});
  } catch {
    /* ignore */
  }
}

export function useNav() {
  const route = useRoute();
  const pureApp = useAppStoreHook();
  const routers = useRouter().options.routes;
  const { isFullscreen, toggle } = useFullscreen();
  const { wholeMenus } = storeToRefs(usePermissionStoreHook());
  /** 平台`layout`中所有`el-tooltip`的`effect`配置，默认`light` */
  const tooltipEffect = getConfig()?.TooltipEffect ?? "light";

  // 加载当前登录人的钉钉头像（同一用户仅请求一次）
  loadDingAvatar();

  const getDivStyle = computed((): CSSProperties => {
    return {
      width: "100%",
      display: "flex",
      alignItems: "center",
      justifyContent: "space-between",
      overflow: "hidden"
    };
  });

  /** 头像：优先登录接口 avatar → 钉钉头像(ddUserInfo.avatar) → 接口拉取 → 默认头像 */
  const userAvatar = computed(() => {
    const storeAvatar = useUserStoreHook()?.avatar;
    if (!isAllEmpty(storeAvatar)) return storeAvatar;
    try {
      const dd = JSON.parse(localStorage.getItem("ddUserInfo") || "{}");
      if (dd?.avatar) return dd.avatar;
    } catch {
      /* ignore */
    }
    return remoteAvatarUrl.value || Avatar;
  });

  /** 昵称（昵称/用户名为空时，从本地登录信息兜底） */
  const username = computed(() => {
    const storeName = isAllEmpty(useUserStoreHook()?.nickname)
      ? useUserStoreHook()?.username
      : useUserStoreHook()?.nickname;
    if (!isAllEmpty(storeName)) return storeName;
    try {
      const dd = JSON.parse(localStorage.getItem("ddUserInfo") || "{}");
      const check = JSON.parse(
        localStorage.getItem("user-check-info") || "{}"
      );
      return dd?.name || check?.username || check?.name || "";
    } catch {
      return "";
    }
  });

  const avatarsStyle = computed(() => {
    return username.value ? { marginRight: "10px" } : "";
  });

  const isCollapse = computed(() => {
    return !pureApp.getSidebarStatus;
  });

  const device = computed(() => {
    return pureApp.getDevice;
  });

  const { $storage, $config } = useGlobal<GlobalPropertiesApi>();
  const layout = computed(() => {
    return $storage?.layout?.layout;
  });

  const title = computed(() => {
    return $config.Title;
  });

  /** 动态title */
  function changeTitle(meta: routeMetaType) {
    const Title = getConfig().Title;
    if (Title) document.title = `${meta.title} | ${Title}`;
    else document.title = meta.title;
  }

  /** 退出登录 */
  function logout() {
    useUserStoreHook().logOut();
  }

  function backTopMenu() {
    router.push(getTopMenu()?.path);
  }

  function onPanel() {
    emitter.emit("openPanel");
  }

  function toggleSideBar() {
    pureApp.toggleSideBar();
  }

  function handleResize(menuRef) {
    menuRef?.handleResize();
  }

  function resolvePath(route) {
    if (!route.children) return console.error(errorInfo);
    const httpReg = /^http(s?):\/\//;
    const routeChildPath = route.children[0]?.path;
    if (httpReg.test(routeChildPath)) {
      return route.path + "/" + routeChildPath;
    } else {
      return routeChildPath;
    }
  }

  function menuSelect(indexPath: string) {
    if (wholeMenus.value.length === 0 || isRemaining(indexPath)) return;
    emitter.emit("changLayoutRoute", indexPath);
  }

  /** 判断路径是否参与菜单 */
  function isRemaining(path: string) {
    return remainingPaths.includes(path);
  }

  /** 获取`logo` */
  function getLogo() {
    return new URL("/logo.svg", import.meta.url).href;
  }

  return {
    route,
    title,
    device,
    layout,
    logout,
    routers,
    $storage,
    isFullscreen,
    Fullscreen,
    ExitFullscreen,
    toggle,
    backTopMenu,
    onPanel,
    getDivStyle,
    changeTitle,
    toggleSideBar,
    menuSelect,
    handleResize,
    resolvePath,
    getLogo,
    isCollapse,
    pureApp,
    username,
    userAvatar,
    avatarsStyle,
    tooltipEffect
  };
}
