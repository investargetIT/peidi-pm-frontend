import { getAdminUserEnum } from "../api/pmApi";
import { getToken } from "./auth";
// 相关权限的判断
const isInArr = (val, arr) => {
  const item = arr.find(item => item.userId == val);
  return Boolean(item);
};

// isCreator
const isCreator = (val, obj) => {
  return val == obj.userId;
};


// 判断当前用户是否是超级用户
export const isSuperAdmin = async () => {
  // 未登录（还没有 token）时直接返回 false，不请求 adminUser 枚举。
  // 否则启动阶段的无效请求会被拦截器误判成"登录过期"，把人踢回登录页。
  try {
    const tokenInfo: any = getToken();
    if (!tokenInfo?.accessToken) return false;
  } catch {
    return false;
  }
  return new Promise(async (resolve) => {
    let ddUserInfo: any = localStorage.getItem("ddUserInfo");
    try {
      if (ddUserInfo) {
        ddUserInfo = JSON.parse(ddUserInfo);
      }
      const res = await getAdminUserEnum();
      const superAdmin: any[] = Array.isArray(res) ? res : [];
      let flag = false;
      superAdmin.map(item => {
        if (item.value == ddUserInfo?.userid) {
          flag = true;
        }
      });
      resolve(flag);
    } catch {
      // 枚举请求失败不阻塞页面，按非超管处理
      resolve(false);
    }
  } )
}

// 当前登陆人是否可以看任务
export const canViewTask = data => {
  // creator creatorAD contacters contactersad workerIds workerIdsAD
  let ddUserInfo: any = localStorage.getItem("ddUserInfo");
  let userId = ddUserInfo?.userid;
  if (ddUserInfo) {
    ddUserInfo = JSON.parse(ddUserInfo);
  } else {
    return false;
  }
  const { contacters, contacterAds, creator, creatorAds, workers, workerAds } =
    data;
  return (
    isInArr(userId, contacters) ||
    isInArr(userId, contacterAds) ||
    isCreator(userId, creator) ||
    isInArr(userId, creatorAds) ||
    isInArr(userId, workers) ||
    isInArr(userId, workerAds)
  );
};

// 当前登陆人是否可以关闭任务
export const canCloseTask = data => {
  // creator workerAds
    let ddUserInfo: any = localStorage.getItem("ddUserInfo");
  if (ddUserInfo) {
    ddUserInfo = JSON.parse(ddUserInfo);
  } else {
    return false;
  }
  let userId = ddUserInfo?.userid;
  const { contacters, contacterAds, creator, creatorAds, workers, workerAds } =
    data;
  // return isInArr(userId, contacterAds)
  console.log("canExamineTask", userId, workerAds);
  // 测试是自己
  // return isInArr(userId, [{ userId }])
  return isInArr(userId, workerAds) || isCreator(userId, creator);
}

// 当前登陆人是否可以审核任务
export const canExamineTask = data => {
  // workerAds
  let ddUserInfo: any = localStorage.getItem("ddUserInfo");
  if (ddUserInfo) {
    ddUserInfo = JSON.parse(ddUserInfo);
  } else {
    return false;
  }
  let userId = ddUserInfo?.userid;
  const { contacters, contacterAds, creator, creatorAds, workers, workerAds } =
    data;
  // return isInArr(userId, contacterAds)
  console.log("canExamineTask", userId, workerAds);
  // 测试是自己
  // return isInArr(userId, [{ userId }])
  //  if (
  //    [
  //      "01120001112921100107" // 公菲艳钉钉id
  //    ].includes(userId)
  //  ) {
  //    return true;
  //  }
  return isInArr(userId, workerAds);
};

// 当前登陆人是否可以修改任务状态
export const canUpdateTaskStatus = data => {
  // worker workerAds
  let ddUserInfo: any = localStorage.getItem("ddUserInfo");
  if (ddUserInfo) {
    ddUserInfo = JSON.parse(ddUserInfo);
  } else {
    return false;
  }
  let userId = ddUserInfo?.userid;
  const { contacters, contacterAds, creator, creatorAds, workers, workerAds } =
    data;
  // return isInArr(userId, contacterAds)
  console.log("canExamineTask", userId, workerAds);
  // 测试是自己
  // return isInArr(userId, [{ userId }])
  return isInArr(userId, workerAds) || isInArr(userId, workers);
};

// 是否可以新增任务记录
export const canAddTaskRecord = data => {
  // worker
  let ddUserInfo: any = localStorage.getItem("ddUserInfo");
  if (ddUserInfo) {
    ddUserInfo = JSON.parse(ddUserInfo);
  } else {
    return false;
  }
  let userId = ddUserInfo?.userid;
  const { contacters, contacterAds, creator, creatorAds, workers, workerAds } =
    data;
  // return isInArr(userId, contacterAds)
  console.log("canExamineTask", userId, workerAds);
  // 测试是自己
  // return isInArr(userId, [{ userId }])
  return isInArr(userId, workers);
};

// 是否可以修改任务记录
export const canUpdateTaskRecord = data => {
  // worker workerAds
  let ddUserInfo: any = localStorage.getItem("ddUserInfo");
  if (ddUserInfo) {
    ddUserInfo = JSON.parse(ddUserInfo);
  } else {
    return false;
  }
  let userId = ddUserInfo?.userid;
  const { contacters, contacterAds, creator, creatorAds, workers, workerAds } =
    data;
  // return isInArr(userId, contacterAds)
  console.log("canExamineTask", userId, workerAds);
  // 测试是自己
  // return isInArr(userId, [{ userId }])
  return isInArr(userId, workerAds) || isInArr(userId, workers);
};

// 是否可以修改期望日期
export const updateExpectData = data => {
  // creator creatorAD
  let ddUserInfo: any = localStorage.getItem("ddUserInfo");
  if (ddUserInfo) {
    ddUserInfo = JSON.parse(ddUserInfo);
  } else {
    return false;
  }
  let userId = ddUserInfo?.userid;
  const { contacters, contacterAds, creator, creatorAds, workers, workerAds } =
    data;
  // return isInArr(userId, contacterAds)
  console.log("canExamineTask", userId, workerAds);
  // 测试是自己
  // return isInArr(userId, [{ userId }])
  return isCreator(userId, creator) || isInArr(userId, creatorAds);
};


// 是否可以修改优先级
export const updatePrivorty = data => {
  //  workerAds
  let ddUserInfo: any = localStorage.getItem("ddUserInfo");
  if (ddUserInfo) {
    ddUserInfo = JSON.parse(ddUserInfo);
  } else {
    return false;
  }
  let userId = ddUserInfo?.userid;
  const { contacters, contacterAds, creator, creatorAds, workers, workerAds } =
    data;
  // return isInArr(userId, contacterAds)
  console.log("canExamineTask", userId, workerAds);
  // 测试是自己
  // return isInArr(userId, [{ userId }])
  return isInArr(userId, workerAds);
}