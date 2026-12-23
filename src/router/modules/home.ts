const { VITE_HIDE_HOME } = import.meta.env;
const Layout = () => import("@/layout/index.vue");
import cateIcon from "../../assets/png/cateIcon.png";
export default {
  path: "/",
  name: "Home",
  redirect: "/my/index",
  component: Layout,
  meta: {
    icon: "ri:list-check-2",
    title: "首页",
    rank: 3
  },
  children: [
    {
      path: "/index",
      name: "task",
      component: () => import("@/views/classify/index.vue"),
      meta: {
        title: "任务列表",
        showParent: false
      }
    }
  ]
} satisfies RouteConfigsTable;
