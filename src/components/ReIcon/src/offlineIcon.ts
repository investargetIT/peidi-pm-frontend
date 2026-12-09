// 这里存放本地图标，在 src/layout/index.vue 文件中加载，避免在首启动加载
import { addIcon } from "@iconify/vue/dist/offline";

// 本地菜单图标，后端在路由的 icon 中返回对应的图标字符串并且前端在此处使用 addIcon 添加即可渲染菜单图标
// @iconify-icons/ep
import Lollipop from "@iconify-icons/ep/lollipop";
import HomeFilled from "@iconify-icons/ep/home-filled";
import suplierIcon from "@iconify-icons/ep/avatar";
// import cateIcon from "../../../assets/png/cateIcon.png"
addIcon("ep:lollipop", Lollipop);
addIcon("ep:home-filled", HomeFilled);
addIcon("ep:cate", suplierIcon);
// @iconify-icons/ri
import Search from "@iconify-icons/ri/search-line";
import InformationLine from "@iconify-icons/ri/information-line";
import RiInputMethodLine from "@iconify-icons/ri/input-method-line";
addIcon("ri:search-line", Search);
addIcon("ri:information-line", InformationLine);
addIcon("ri:input-method-line", RiInputMethodLine);
import RiBugLine from "@iconify-icons/ri/bug-line";
addIcon("ri:bug-line", RiBugLine);
// 任务系统菜单图标（统一 Remix 线性风格）
import RiListCheck2 from "@iconify-icons/ri/list-check-2";
import RiAddCircleLine from "@iconify-icons/ri/add-circle-line";
import RiUser3Line from "@iconify-icons/ri/user-3-line";
addIcon("ri:list-check-2", RiListCheck2);
addIcon("ri:add-circle-line", RiAddCircleLine);
addIcon("ri:user-3-line", RiUser3Line);
