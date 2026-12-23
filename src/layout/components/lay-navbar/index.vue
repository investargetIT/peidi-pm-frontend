<script setup lang="ts">
import { useNav } from "@/layout/hooks/useNav";
import LaySearch from "../lay-search/index.vue";
import LayNotice from "../lay-notice/index.vue";
import LayNavMix from "../lay-sidebar/NavMix.vue";
import LaySidebarFullScreen from "../lay-sidebar/components/SidebarFullScreen.vue";
import LaySidebarTopCollapse from "../lay-sidebar/components/SidebarTopCollapse.vue";
import { computed, reactive, ref, onMounted } from "vue";
import { useRoute } from "vue-router";
import { ElMessage, ElMessageBox } from "element-plus";
import { isSuperAdmin } from "@/utils/permission";

import LogoutBoxRLine from "@iconify-icons/ri/logout-box-r-line";
import LockIcon from "@iconify-icons/ri/lock-password-line";
import CheckLine from "@iconify-icons/ri/check-line";
import CloseLine from "@iconify-icons/ri/close-line";
import ArrowDownIcon from "@iconify-icons/ri/arrow-down-s-line";
import Setting from "@iconify-icons/ri/settings-3-line";
import { emitter } from "@/utils/mitt";
import { updateUserPassword } from "@/api/user";

const route = useRoute();
const pageTitle = computed(() => (route.meta?.title as string) || "");

// 当前用户角色（任务系统）：超管 / 员工
const isAdmin = ref(false);
// 角色异步判定完成前先不显示，避免首屏闪一下“员工”
const roleLoaded = ref(false);
onMounted(() => {
  isSuperAdmin()
    .then(v => (isAdmin.value = v))
    .catch(() => {})
    .finally(() => {
      roleLoaded.value = true;
    });
});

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

// #region 修改密码
const showPasswordDialog = ref(false);
const passwordFormRef = ref<any>();
const passwordForm = reactive({
  oldPassword: "",
  newPassword: "",
  confirmPassword: ""
});
const validateConfirmPassword = (_rule: any, value: any, callback: any) => {
  if (value !== passwordForm.newPassword) {
    callback(new Error("两次输入密码不一致"));
  } else {
    callback();
  }
};
const passwordRules: any = reactive({
  oldPassword: [
    { required: true, message: "请输入旧密码", trigger: "blur" }
  ],
  newPassword: [
    { required: true, message: "请输入新密码", trigger: "blur" }
  ],
  confirmPassword: [
    { required: true, message: "请确认新密码", trigger: "blur" },
    { required: true, validator: validateConfirmPassword, trigger: "blur" }
  ]
});
const changePassword = () => {
  showPasswordDialog.value = true;
};
const getIdentifier = () => {
  try {
    const info = JSON.parse(localStorage.getItem("user-check-info") || "{}");
    return info?.id;
  } catch {
    return undefined;
  }
};
const handlePasswordUpdate = () => {
  passwordFormRef.value?.validate((valid: boolean) => {
    if (!valid) return;
    const identifier = getIdentifier();
    if (!identifier) {
      ElMessage.error("未获取到当前用户信息，请重新登录");
      return;
    }
    updateUserPassword({
      identifier,
      oldPassword: passwordForm.oldPassword,
      newPassword: passwordForm.newPassword
    })
      .then((res: any) => {
        if (res?.code === 200) {
          ElMessage.success("修改密码成功");
          passwordFormRef.value?.resetFields();
          showPasswordDialog.value = false;
        } else {
          ElMessage.error("修改密码失败：" + (res?.msg || "请稍后重试"));
        }
      })
      .catch(() => ElMessage.error("修改密码失败，请稍后重试"));
  });
};
// #endregion

// 退出系统二次确认
const handleLogout = () => {
  ElMessageBox.confirm("确定要退出系统吗？", "退出确认", {
    type: "warning",
    confirmButtonText: "退出",
    cancelButtonText: "取消"
  })
    .then(() => logout())
    .catch(() => {});
};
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
          <el-tag v-if="roleLoaded" class="role-tag" size="small" :type="isAdmin ? 'primary' : 'info'" effect="light" round>
            {{ isAdmin ? "超管" : "员工" }}
          </el-tag>
          <span class="user-caret">
            <IconifyIconOffline :icon="ArrowDownIcon" />
          </span>
        </span>
        <template #dropdown>
          <el-dropdown-menu class="logout">
            <el-dropdown-item @click="changePassword">
              <IconifyIconOffline :icon="LockIcon" style="margin: 5px" />
              修改密码
            </el-dropdown-item>
            <el-dropdown-item divided @click="handleLogout">
              <IconifyIconOffline
                :icon="LogoutBoxRLine"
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

    <el-dialog
      v-model="showPasswordDialog"
      width="440px"
      :close-on-click-modal="false"
      @closed="passwordFormRef?.resetFields()"
    >
      <template #header>
        <div class="pwd-header">
          <span class="pwd-header-icon"><IconifyIconOffline :icon="LockIcon" /></span>
          <span class="pwd-header-title">修改密码</span>
        </div>
      </template>
      <div class="pwd-tip">为保证账号安全，请设置新的登录密码；修改成功后请牢记。</div>
      <el-form
        ref="passwordFormRef"
        :model="passwordForm"
        :rules="passwordRules"
        label-position="top"
        class="pwd-form"
      >
        <el-form-item label="旧密码" prop="oldPassword">
          <el-input v-model="passwordForm.oldPassword" type="password" show-password placeholder="请输入当前密码">
            <template #prefix><IconifyIconOffline :icon="LockIcon" /></template>
          </el-input>
        </el-form-item>
        <el-form-item label="新密码" prop="newPassword">
          <el-input v-model="passwordForm.newPassword" type="password" show-password placeholder="请输入新密码">
            <template #prefix><IconifyIconOffline :icon="LockIcon" /></template>
          </el-input>
        </el-form-item>
        <el-form-item label="确认密码" prop="confirmPassword">
          <el-input v-model="passwordForm.confirmPassword" type="password" show-password placeholder="请再次输入新密码">
            <template #prefix><IconifyIconOffline :icon="LockIcon" /></template>
          </el-input>
        </el-form-item>
      </el-form>
      <template #footer>
        <div class="pwd-footer">
          <el-button @click="showPasswordDialog = false">
            <span class="btn-icon"><IconifyIconOffline :icon="CloseLine" /></span>
            取消
          </el-button>
          <el-button type="primary" @click="handlePasswordUpdate">
            <span class="btn-icon"><IconifyIconOffline :icon="CheckLine" /></span>
            确认修改
          </el-button>
        </div>
      </template>
    </el-dialog>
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

      .role-tag {
        flex: none;
        margin-left: 2px;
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

/* ===== 修改密码弹窗 ===== */
.pwd-header {
  display: flex;
  gap: 8px;
  align-items: center;
  font-size: 16px;
  font-weight: 700;
  color: #1f2329;

  .pwd-header-icon {
    display: inline-flex;
    color: var(--el-color-primary);

    svg {
      width: 18px;
      height: 18px;
    }
  }
}

.pwd-tip {
  padding: 8px 12px;
  margin-bottom: 14px;
  font-size: 12px;
  line-height: 1.5;
  color: #8a919f;
  background: #f7f9fc;
  border-radius: 8px;
}

.pwd-form {
  :deep(.el-form-item) {
    margin-bottom: 16px;
  }

  :deep(.el-form-item__label) {
    font-weight: 600;
    color: #1f2329;
  }

  :deep(.el-input__wrapper) {
    border-radius: 8px;
  }

  :deep(.el-input__prefix) svg {
    width: 15px;
    height: 15px;
  }
}

.pwd-footer {
  display: flex;
  gap: 12px;
  justify-content: flex-end;
}

.pwd-footer .el-button + .el-button {
  margin-left: 0;
}

.btn-icon {
  display: inline-flex;
  margin-right: 6px;

  svg {
    width: 15px;
    height: 15px;
  }
}
</style>
