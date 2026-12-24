// import "@/utils/sso";
import Cookies from "js-cookie";
import { getConfig } from "@/config";
import NProgress from "@/utils/progress";
import { buildHierarchyTree } from "@/utils/tree";
import { repairTaskUserId } from "@/utils/taskUser";
import { MEETING_ALLOWED_IDS, canViewMeeting } from "@/utils/permission";
import remainingRouter from "./modules/remaining";
import { useMultiTagsStoreHook } from "@/store/modules/multiTags";
import { usePermissionStoreHook } from "@/store/modules/permission";
import { isUrl, openLink, storageLocal, isAllEmpty } from "@pureadmin/utils";
import {
  ascending,
  getTopMenu,
  initRouter,
  isOneOfArray,
  getHistoryMode,
  findRouteByPath,
  handleAliveRoute,
  formatTwoStageRoutes,
  formatFlatteningRoutes
} from "./utils";
import {
  type Router,
  createRouter,
  type RouteRecordRaw,
  type RouteComponent
} from "vue-router";
import {
  type DataInfo,
  userKey,
  removeToken,
  multipleTabsKey
} from "@/utils/auth";

import pdIcon from "../assets/png/prodIcon.png";
import priceIcon from "../assets/png/priceIcon.png";
import suplierIcon from "../assets/png/suplierIcon.png";

/** 自动导入全部静态路由，无需再手动引入！匹配 src/router/modules 目录（任何嵌套级别）中具有 .ts 扩展名的所有文件，除了 remaining.ts 文件
 * 如何匹配所有文件请看：https://github.com/mrmlnc/fast-glob#basic-syntax
 * 如何排除文件请看：https://cn.vitejs.dev/guide/features.html#negative-patterns
 */
const modules: Record<string, any> = import.meta.glob(
  ["./modules/**/*.ts", "!./modules/**/remaining.ts"],
  {
    eager: true
  }
);
const Layout = () => import("@/layout/index.vue");

/** 原始静态路由（未做任何处理） */
const routes = [
  // {
  // path: "/classify",
  // name: "category",
  // component: () => import("@/views/classify/index.vue"),
  // meta: {
  //   title: "商品分类管理",
  // },
  //   children: [
  //   {
  //     path: "/fighting/index",
  //     name: "Fighting",
  //     component: () => import("@/views/fighting/index.vue"),
  //     meta: {
  //       title: "加油"
  //     }
  //   }
  // ]
  // },
  {
    path: "/addTasks",
    name: "addTaskRoot",
    redirect: "/addTask/index",
    component: Layout,
    meta: {
      icon: "ri:add-circle-line",
      title: "",
      rank: 2
    },
    children: [
      {
        path: "/addTask/index",
        name: "addTask",
        component: () => import("@/views/addTask/index.vue"),
        meta: {
          title: "添加任务",
          showParent: false
        }
      }
    ]
  },
  {
    path: "/my",
    name: "myRoot",
    redirect: "/my/index",
    component: Layout,
    meta: {
      icon: "ri:user-3-line",
      title: "",
      rank: 1
    },
    children: [
      {
        path: "/my/index",
        name: "my",
        component: () => import("@/views/my/index.vue"),
        meta: {
          title: "我的",
          showParent: false
        }
      }
    ]
  },
  {
    path: "/meeting",
    name: "meetingRoot",
    redirect: "/meeting/index",
    component: Layout,
    meta: {
      icon: "ri:calendar-event-line",
      title: "",
      rank: 4,
      // 仅白名单用户（沈皓钰、杨世豪）可在侧边栏看到「我的会议」
      whitelist: MEETING_ALLOWED_IDS
    },
    children: [
      {
        path: "/meeting/index",
        name: "meeting",
        component: () => import("@/views/meeting/index.vue"),
        meta: {
          title: "我的会议",
          showParent: false
        }
      }
    ]
  },
  // {
  //   path: "/aiDrawing",
  //   name: "aiDrawing",
  //   redirect: "/aiDrawing/index",
  //   component: Layout,
  //   meta: {
  //     icon: "ri:input-method-line",
  //     title: "",
  //     rank: 22
  //   },
  //   children: [
  //     {
  //       path: "/aiDrawing/index",
  //       name: "aiDrawing",
  //       component: () => import("@/views/aiDrawing/index.vue"),
  //       meta: {
  //         title: "AI绘图",
  //         showParent: false
  //       }
  //     }
  //   ]
  // },

  {
    path: "/demo",
    name: "demo",
    component: () => import("@/views/demo/index.vue"),
    hidden: true,
    meta: {
      rank: 1000,
      showLink: false // 方式4：自定义hideInMenu属性
    }
  },
  {
    path: "/debug",
    name: "debug",
    component: () => import("@/views/debug/index.vue"),
    hidden: true,
    meta: {
      icon: "ri:bug-line",
      title: "调试页面",
      rank: 1002,
      showLink: false // 任务系统侧边栏不展示调试页
    }
  },
  {
    path: "/login_",
    name: "login_",
    component: () => import("@/views/login/index_.vue"),
    hidden: true,
    meta: {
      rank: 1001,
      showLink: false // 方式4：自定义hideInMenu属性
    }
  }
  // {
  //   path: "/gante",
  //   name: "gante",
  //   redirect: "/gante/index",
  //   component: Layout,
  //   meta: {
  //     icon: "prime:book",
  //     title: "",
  //     rank: 0
  //   },
  //   children: [
  //     {
  //       path: "/gante/index",
  //       name: "gante",
  //       component: () => import("@/views/gante/index.vue"),
  //       meta: {
  //         title: "工时分配及汇总",
  //         showParent: false
  //       }
  //     }
  //   ]
  // }
  // {
  //   path: "/quota",
  //   name: "quota",
  //   redirect: "/quota/index",
  //   component: Layout,
  //   meta: {
  //     icon: "akar-icons:coin",
  //     title: "报价管理",
  //     rank: 0
  //   },
  //   children: [
  //     {
  //       path: "/quota/index",
  //       name: "quota",
  //       component: () => import("@/views/quota/index.vue"),
  //       meta: {
  //         title: "报价管理",
  //         showParent: false
  //       }
  //     }
  //   ]
  // },
  // {
  //   path: "/supplier",
  //   name: "supplier",
  //   redirect: "/supplier/index",
  //   component: Layout,
  //   meta: {
  //     icon: "flowbite:address-book-outline",
  //     title: "供应商管理",
  //     rank: 0
  //   },
  //   children: [
  //     {
  //       path: "/supplier/index",
  //       name: "supplier",
  //       component: () => import("@/views/supplier/index.vue"),
  //       meta: {
  //         title: "供应商管理",
  //         showParent: false,
  //         icon: "flowbite:address-book-outline"
  //       }
  //     }
  //   ]
  // }
];

Object.keys(modules).forEach(key => {
  routes.push(modules[key].default);
});

/** 导出处理后的静态路由（三级及以上的路由全部拍成二级） */
export const constantRoutes: Array<RouteRecordRaw> = formatTwoStageRoutes(
  formatFlatteningRoutes(buildHierarchyTree(ascending(routes.flat(Infinity))))
);

/** 用于渲染菜单，保持原始层级 */
export const constantMenus: Array<RouteComponent> = ascending(
  routes.flat(Infinity)
).concat(...remainingRouter);

/** 不参与菜单的路由 */
export const remainingPaths = Object.keys(remainingRouter).map(v => {
  return remainingRouter[v].path;
});

/** 创建路由实例 */
export const router: Router = createRouter({
  history: getHistoryMode(import.meta.env.VITE_ROUTER_HISTORY),
  routes: constantRoutes.concat(...(remainingRouter as any)),
  strict: true,
  scrollBehavior(to, from, savedPosition) {
    return new Promise(resolve => {
      if (savedPosition) {
        return savedPosition;
      } else {
        if (from.meta.saveSrollTop) {
          const top: number =
            document.documentElement.scrollTop || document.body.scrollTop;
          resolve({ left: 0, top });
        }
      }
    });
  }
});

/** 重置路由 */
export function resetRouter() {
  router.getRoutes().forEach(route => {
    const { name, meta } = route;
    if (name && router.hasRoute(name) && meta?.backstage) {
      router.removeRoute(name);
      router.options.routes = formatTwoStageRoutes(
        formatFlatteningRoutes(
          buildHierarchyTree(ascending(routes.flat(Infinity)))
        )
      );
    }
  });
  usePermissionStoreHook().clearAllCachePage();
}

/** 路由白名单 */
const whiteList = ["/login", "/login_"];

const { VITE_HIDE_HOME } = import.meta.env;

router.beforeEach((to: ToRouteType, _from, next) => {
  // 任务系统 userId 自愈：历史上可能把 ddUserInfo.userid 写成 null / 钉钉端 id
  repairTaskUserId();
  if (to.meta?.keepAlive) {
    handleAliveRoute(to, "add");
    if (_from.name === undefined || _from.name === "Redirect") {
      handleAliveRoute(to);
    }
  }
  // 消息链接直达：/#/index?taskId=xxx（兼容 detailId）与 /#/meeting/index?id=xxx 要跨登录保留
  const isTaskLink =
    to.path === "/index" && (to.query.taskId || to.query.detailId);
  const isMeetingLink = to.path === "/meeting/index" && Boolean(to.query.id);
  if (
    to.path === "/examination" ||
    to.path === "/aiDrawingApp" ||
    to.path === "/workHoursBoard" ||
    isTaskLink ||
    isMeetingLink
  ) {
    localStorage.setItem("redirectPath", to.fullPath);
  } else if (to.path !== "/login" && to.path !== "/login_") {
    localStorage.removeItem("redirectPath");
  }
  const userInfo = storageLocal().getItem<DataInfo<number>>(userKey);
  NProgress.start();
  const externalLink = isUrl(to?.name as string);
  if (!externalLink) {
    to.matched.some(item => {
      if (!item.meta.title) return "";
      const Title = getConfig().Title;
      if (Title) document.title = `${item.meta.title} | ${Title}`;
      else document.title = item.meta.title as string;
    });
  }
  function toCorrectRoute() {
    whiteList.includes(to.fullPath) ? next(_from.fullPath) : next();
  }
  if (Cookies.get(multipleTabsKey) && userInfo) {
    // 「我的会议」仅白名单用户（沈皓钰、杨世豪）可访问，直接输 URL 也拦截
    if (to.path.startsWith("/meeting") && !canViewMeeting()) {
      NProgress.done();
      next({ path: "/error/403" });
      return;
    }
    if (to.meta?.roles && !isOneOfArray(to.meta?.roles, userInfo?.roles)) {
      next({ path: "/error/403" });
    }
    if (VITE_HIDE_HOME === "true" && to.fullPath === "/classify") {
      next({ path: "/error/404" });
    }
    if (_from?.name) {
      // name为超链接
      if (externalLink) {
        openLink(to?.name as string);
        NProgress.done();
      } else {
        toCorrectRoute();
      }
    } else {
      // 刷新
      if (
        usePermissionStoreHook().wholeMenus.length === 0 &&
        to.path !== "/login"
      ) {
        initRouter().then((router: Router) => {
          if (!useMultiTagsStoreHook().getMultiTagsCache) {
            const { path } = to;
            const route = findRouteByPath(
              path,
              router.options.routes[0].children
            );
            getTopMenu(true);
            // query、params模式路由传参数的标签页不在此处处理
            if (route && route.meta?.title) {
              if (isAllEmpty(route.parentId) && route.meta?.backstage) {
                // 此处为动态顶级路由（目录）
                const { path, name, meta } = route.children[0];
                useMultiTagsStoreHook().handleTags("push", {
                  path,
                  name,
                  meta
                });
              } else {
                const { path, name, meta } = route;
                useMultiTagsStoreHook().handleTags("push", {
                  path,
                  name,
                  meta
                });
              }
            }
          }
          // 确保动态路由完全加入路由列表并且不影响静态路由（注意：动态路由刷新时router.beforeEach可能会触发两次，第一次触发动态路由还未完全添加，第二次动态路由才完全添加到路由列表，如果需要在router.beforeEach做一些判断可以在to.name存在的条件下去判断，这样就只会触发一次）
          if (isAllEmpty(to.name)) router.push(to.fullPath);
        });
      }
      toCorrectRoute();
    }
  } else {
    if (to.path !== "/login") {
      if (whiteList.indexOf(to.path) !== -1) {
        next();
      } else {
        removeToken();
        next({ path: "/login" });
      }
    } else {
      next();
    }
  }
});

/** 任务系统的路由：任务列表、我的、添加任务、我的会议 */
const TASK_SYSTEM_ROUTES = [
  "/index",
  "/my/index",
  "/addTask/index",
  "/meeting/index"
];

router.afterEach(to => {
  // 仅在这些路由给 body 挂 task-system，使其专属样式生效（含侧边栏白底 + 主题色激活胶囊）；
  // 其它路由（绩效 / AI 绘图等）不受任务系统样式影响
  document.body.classList.toggle(
    "task-system",
    TASK_SYSTEM_ROUTES.includes(to.path)
  );
  NProgress.done();
});

export default router;
