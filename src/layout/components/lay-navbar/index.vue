<script setup lang="ts">
import { useNav } from "@/layout/hooks/useNav";
import LaySearch from "../lay-search/index.vue";
import LayNotice from "../lay-notice/index.vue";
import LayNavMix from "../lay-sidebar/NavMix.vue";
import LaySidebarFullScreen from "../lay-sidebar/components/SidebarFullScreen.vue";
import LaySidebarTopCollapse from "../lay-sidebar/components/SidebarTopCollapse.vue";
import { computed } from "vue";
import { useRoute } from "vue-router";

import LogoutCircleRLine from "@iconify-icons/ri/logout-circle-r-line";
import ArrowDownIcon from "@iconify-icons/ri/arrow-down-s-line";
import Setting from "@iconify-icons/ri/settings-3-line";
import { emitter } from "@/utils/mitt";

const route = useRoute();
const pageTitle = computed(() => (route.meta?.title as string) || "");

const {
  layout,
  device,
  logout,
  onPanel,
  pureApp,
  username,
  userAvatar,
  toggleSideBar
} = useNav();
emitter.on("logout", () => {
  logout();
});
</script>

<template>
  <div class="navbar bg-[#fff] shadow-sm shadow-[rgba(0,21,41,0.08)]">
    <LaySidebarTopCollapse
      v-if="device === 'mobile'"
      class="hamburger-container"
      :is-active="pureApp.sidebar.opened"
      @toggleClick="toggleSideBar"
    />

    <div
      v-if="layout !== 'mix' && device !== 'mobile'"
      class="breadcrumb-container"
    >
      <span class="page-title">{{ pageTitle }}</span>
    </div>

    <LayNavMix v-if="layout === 'mix'" />

    <div v-if="layout === 'vertical'" class="vertical-header-right">
      <!-- 菜单搜索 -->
      <!-- <LaySearch id="header-search" /> -->
      <!-- 全屏 -->
      <!-- <LaySidebarFullScreen id="full-screen" /> -->
      <!-- 消息通知 -->
      <!-- <LayNotice id="header-notice" /> -->
      <!-- 退出登录 -->
      <el-dropdown trigger="click">
        <span class="el-dropdown-link navbar-bg-hover select-none">
          <img :src="userAvatar" class="user-avatar" />
          <span v-if="username" class="user-name">{{ username }}</span>
          <span class="user-caret">
            <IconifyIconOffline :icon="ArrowDownIcon" />
          </span>
        </span>
        <template #dropdown>
          <el-dropdown-menu class="logout">
            <el-dropdown-item @click="logout">
              <IconifyIconOffline
                :icon="LogoutCircleRLine"
                style="margin: 5px"
              />
              退出系统
            </el-dropdown-item>
          </el-dropdown-menu>
        </template>
      </el-dropdown>
      <!-- <span
        class="set-icon navbar-bg-hover"
        title="打开系统配置"
        @click="onPanel"
      >
        <IconifyIconOffline :icon="Setting" />
      </span> -->
    </div>
  </div>
</template>

<style lang="scss" scoped>
.navbar {
  width: 100%;
  height: 48px;
  padding: 0 16px;
  overflow: hidden;
  background: #fff;
  border-bottom: 1px solid #eef0f3;

  .hamburger-container {
    float: left;
    height: 100%;
    line-height: 48px;
    cursor: pointer;
  }

  .breadcrumb-container {
    display: flex;
    float: left;
    align-items: center;
    height: 48px;
    margin-left: 4px;

    .page-title {
      position: relative;
      padding-left: 12px;
      font-size: 16px;
      font-weight: 700;
      color: #1f2329;
      letter-spacing: 0.2px;

      &::before {
        position: absolute;
        top: 50%;
        left: 0;
        width: 4px;
        height: 16px;
        content: "";
        background: var(--el-color-primary);
        border-radius: 2px;
        transform: translateY(-50%);
      }
    }
  }

  .vertical-header-right {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    min-width: 220px;
    height: 48px;
    color: #1f2329;

    .el-dropdown-link {
      display: flex;
      gap: 8px;
      align-items: center;
      height: 36px;
      padding: 4px 10px 4px 6px;
      color: #1f2329;
      cursor: pointer;
      border-radius: 18px;
      transition: background-color 0.2s ease;

      &:hover {
        background: #f2f4f7;
      }

      .user-avatar {
        width: 28px;
        height: 28px;
        object-fit: cover;
        border: 2px solid #fff;
        border-radius: 50%;
        box-shadow: 0 0 0 1px #e5e7eb;
      }

      .user-name {
        max-width: 160px;
        overflow: hidden;
        font-size: 14px;
        font-weight: 600;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .user-caret {
        display: inline-flex;
        align-items: center;
        color: #9aa0a6;

        svg {
          width: 16px;
          height: 16px;
        }
      }
    }
  }
}

.logout {
  width: 120px;

  ::v-deep(.el-dropdown-menu__item) {
    display: inline-flex;
    flex-wrap: wrap;
    min-width: 100%;
  }
}
</style>
