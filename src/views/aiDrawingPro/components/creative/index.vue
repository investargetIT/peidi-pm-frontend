<script setup lang="ts">
import { onUnmounted, reactive, ref } from "vue";
import { ElMessage } from "element-plus";
import type { UploadProps } from "element-plus";

import { Plus } from "@element-plus/icons-vue";
import {
  PictureIcon,
  RefreshIcon,
  DownloadIcon,
  UploadIcon,
  Save2Icon,
  StarIcon
} from "../../assets/svg/index";

import {
  downloadFile,
  getMaterialPage,
  newMaterial,
  uploadDraw,
  transferDraw,
  transferDrawAliyun,
  transferDrawQnaigc
} from "@/api/aiDraw";

import {
  fileToBase64,
  downloadImageFromUrl,
  generateID,
  resizeImageIfNeeded
} from "../../utils/general";
import { imageCache } from "../../utils/imageCache";
import { blobManager } from "../../utils/blobManager";
import { saveToMaterialLibrary } from "../../utils/operationIogic/saveToMaterialLibrary";

import PictureSizeDailog from "./pictureSizeDailog.vue";
import ResultCard from "./resultCard.vue";

import { AI_MODEL_OPTIONS_WITH_PARAMS } from "./utils/config";

const pictureSizeDailogRef = ref(null);
const resultCardRef = ref(null);

const loading = ref(false);
const aiModel = ref(AI_MODEL_OPTIONS_WITH_PARAMS[0].modelName);
const configForm = reactive({
  size: AI_MODEL_OPTIONS_WITH_PARAMS[0].imageSize[0],
  ratio: AI_MODEL_OPTIONS_WITH_PARAMS[0].imageRatio[0],
  number: AI_MODEL_OPTIONS_WITH_PARAMS[0].imageNumber[0],
  prompt: ""
});
const resultPictures = ref<string[]>([
  // "https://images.unsplash.com/photo-1501594907352-04cda38ebc29?w=800&h=800&fit=crop"
]);
const resultInfo = ref<any>(null);
const selectedPictureIndex = ref<number>(0);

// 添加图片上传相关变量（支持多图）
const fileList = ref<any[]>([]);
const dialogImageUrl = ref("");
const dialogVisible = ref(false);
const MAX_IMAGE_COUNT = 9;

const handleModelChange = () => {
  // 初始化图片尺寸、比例、生成数量等
  configForm.size = AI_MODEL_OPTIONS_WITH_PARAMS.find(
    item => item.modelName === aiModel.value
  ).imageSize[0];
  configForm.ratio = AI_MODEL_OPTIONS_WITH_PARAMS.find(
    item => item.modelName === aiModel.value
  ).imageRatio[0];
  configForm.number = AI_MODEL_OPTIONS_WITH_PARAMS.find(
    item => item.modelName === aiModel.value
  ).imageNumber[0];
};

const handleSizeRatioChange = (type: "size" | "ratio") => {
  if (aiModel.value !== "openai/gpt-image-2") return;

  if (type === "size" && configForm.size !== "自动") {
    // 选择了具体尺寸，把宽高比设为自动
    configForm.ratio = "自动";
  } else if (type === "ratio" && configForm.ratio !== "自动") {
    // 选择了具体宽高比，把尺寸设为自动
    configForm.size = "自动";
  }
};
//#region 素材图片相关逻辑
const handleFileChange: UploadProps["onChange"] = (uploadFile, uploadFiles) => {
  if (uploadFiles.length > MAX_IMAGE_COUNT) {
    ElMessage.warning(
      `最多只能上传 ${MAX_IMAGE_COUNT} 张图片，已自动移除超出的图片`
    );
    uploadFiles = uploadFiles.slice(0, MAX_IMAGE_COUNT);
    fileList.value = uploadFiles;
    return false;
  }

  const isImage = uploadFile.raw?.type.startsWith("image/");
  if (!isImage) {
    ElMessage.error("只能上传图片文件!");
    return false;
  }

  const isLt50M = (uploadFile.size || 0) / 1024 / 1024 < 50;
  if (!isLt50M) {
    ElMessage.error("图片大小不能超过50MB!");
    return false;
  }

  fileList.value = uploadFiles;

  return false;
};

const handleRemove: UploadProps["onRemove"] = (uploadFile, uploadFiles) => {
  fileList.value = uploadFiles;
};

const handlePictureCardPreview: UploadProps["onPreview"] = uploadFile => {
  dialogImageUrl.value = uploadFile.url!;
  dialogVisible.value = true;
};
//#endregion

//#region 历史记录相关逻辑
const handleGenerateClick = async () => {
  // 检查是否已生成 200 条记录
  if (resultCardRef.value?.isMonthlyLimitReached()) {
    ElMessage.warning("本月已生成 200 条记录，无法继续生成");
    return;
  }

  if (!configForm.prompt) {
    ElMessage.error("提示词不能为空");
    return;
  }

  loading.value = true;
  resultInfo.value = null;

  const paramsContent = await formatParams();

  const promises = [];
  for (let i = 0; i < configForm.number; i++) {
    if (
      aiModel.value === "wan2.7-image" ||
      aiModel.value === "wan2.7-image-pro"
    ) {
      promises.push(
        transferDrawAliyun({ urlParam: JSON.stringify(paramsContent) })
      );
    } else {
      promises.push(
        transferDrawQnaigc({ urlParam: JSON.stringify(paramsContent) })
      );
    }
  }

  Promise.all(promises)
    .then((results: any[]) => {
      const validImages: string[] = [];
      const failedResponses: any[] = [];

      results.forEach(res => {
        if (res?.code === 200 && res?.data) {
          let imageUrl = null;

          if (
            aiModel.value === "wan2.7-image" ||
            aiModel.value === "wan2.7-image-pro"
          ) {
            imageUrl = res.data;
          } else {
            const dataArray =
              typeof res.data === "string" ? JSON.parse(res.data) : res.data;

            if (dataArray?.[0]?.b64_json) {
              imageUrl = "data:image/png;base64," + dataArray[0].b64_json;
            }
          }

          if (imageUrl) {
            validImages.push(imageUrl);
          } else {
            failedResponses.push(res);
          }
        } else {
          failedResponses.push(res);
        }
      });

      const successCount = validImages.length;

      if (successCount > 0) {
        resultPictures.value = validImages;
        selectedPictureIndex.value = 0;

        if (successCount === configForm.number) {
          resultInfo.value = `生成完成，成功 ${successCount}/${configForm.number}`;
          ElMessage.success(resultInfo.value);
        } else {
          const rawError = failedResponses
            .map(res => JSON.stringify(res))
            .join("；");
          resultInfo.value = `生成完成，成功 ${successCount}/${configForm.number}，失败 ${configForm.number - successCount}/${configForm.number}；接口返回：${rawError}`;
          ElMessage.warning(resultInfo.value);
        }

        // console.log("resultPictures.value:", resultPictures.value);
        // return;
        const addRecordPromises = resultPictures.value.map((pic, index) => {
          return (
            resultCardRef.value?.addDrawRecord(pic, generateID()) ||
            Promise.resolve()
          );
        });

        Promise.all(addRecordPromises)
          .then(() => {
            resultCardRef.value?.updateData();
          })
          .catch(error => {
            console.error("更新图片记录失败:", error);
          });
      } else {
        const rawError = failedResponses.length
          ? failedResponses.map(res => JSON.stringify(res)).join("；")
          : "所有请求均未返回有效结果";
        console.error("生图接口返回:", failedResponses);
        resultInfo.value = `生成失败：${rawError}`;
        ElMessage.error(resultInfo.value);
      }
    })
    .catch((error: any) => {
      const rawError = error?.response?.data ?? error;
      console.error("生图接口报错:", rawError);
      const rawText =
        typeof rawError === "string"
          ? rawError
          : rawError instanceof Error
            ? rawError.message
            : JSON.stringify(rawError);
      resultInfo.value = `生成失败：${rawText}`;
      ElMessage.error(resultInfo.value);
    })
    .finally(() => {
      loading.value = false;
    });
};

// 解析尺寸字符串为像素值
const parseImageSize = (size: string) => {
  // 处理 "1024x1024" 格式
  if (size.includes("x")) {
    const [w, h] = size.split("x").map(Number);
    return { width: w || 1024, height: h || 1024 };
  }
  // 处理 "512", "1K", "2K", "4K" 格式
  const sizeMap: { [key: string]: number } = {
    "512": 512,
    "1K": 1024,
    "2K": 2048,
    "4K": 4096
  };
  const baseSize = sizeMap[size] || 1024;
  return { width: baseSize, height: baseSize };
};

// 根据尺寸和比例计算最终宽高
const calculateDimensions = (size: string, ratio: string) => {
  const { width: baseWidth, height: baseHeight } = parseImageSize(size);

  if (ratio === "自动") {
    return { width: baseWidth, height: baseHeight };
  }

  const [wRatio, hRatio] = ratio.split(":").map(Number);
  const ratioValue = wRatio / hRatio;

  if (ratioValue > 1) {
    // 宽屏
    return { width: baseWidth, height: Math.round(baseWidth / ratioValue) };
  } else {
    // 竖屏或正方形
    return { width: Math.round(baseHeight * ratioValue), height: baseHeight };
  }
};

// 生成空白图片的 base64
const generateBlankImageBase64 = (width = 512, height = 512) => {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, width, height);
  }
  return canvas.toDataURL("image/png");
};

const formatParams = async () => {
  let base64Urls = [];
  if (fileList.value && fileList.value.length > 0) {
    try {
      const promises = fileList.value.map(async file => {
        if (file.raw) {
          const resizedFile = await resizeImageIfNeeded(file.raw);
          if (resizedFile !== file.raw) {
            // ElMessage.success(`图片 "${file.name}" 已自动调整为合适尺寸`);
          }
          return fileToBase64({ raw: resizedFile } as any);
        }
        return Promise.resolve(file.url || "");
      });
      base64Urls = await Promise.all(promises);
    } catch (error) {
      console.error("转换图片为 base64 失败:", error);
      ElMessage.error("图片转换失败:" + error.message);
    }
  } else {
    // 没有上传素材图时，根据用户选择的尺寸和比例生成空白图片
    const { width, height } = calculateDimensions(
      configForm.size,
      configForm.ratio
    );
    base64Urls = [generateBlankImageBase64(width, height)];
  }

  // 图片配置
  // const PictureConfigPrompt =
  //   "图片尺寸: " + configForm.size + " 图片比例: " + configForm.ratio;

  if (
    aiModel.value === "wan2.7-image" ||
    aiModel.value === "wan2.7-image-pro"
  ) {
    return {
      model: aiModel.value,
      input: {
        messages: [
          {
            role: "user",
            content: [
              {
                text: configForm.prompt
              },
              ...base64Urls.map(url => ({ image: url }))
            ]
          }
        ]
      },
      parameters: {
        size: configForm.size,
        n: 1,
        watermark: false,
        thinking_mode: true
      }
    };
  } else if (aiModel.value === "openai/gpt-image-2") {
    // 七牛云 gpt-image-2 独立参数格式（仅支持图生图）
    const processedImageList = base64Urls.map(url => {
      return url.replace(
        "data:application/json;base64,",
        "data:image/png;base64,"
      );
    });

    // 在 prompt 中添加上尺寸和比例的要求
    const enhancedPrompt = `${configForm.prompt}

【要求】
- 图片尺寸：${configForm.size === "自动" ? "auto" : configForm.size}
- 图片宽高比：${configForm.ratio === "自动" ? "auto" : configForm.ratio}`;

    return {
      model: aiModel.value,
      prompt: enhancedPrompt,
      image: processedImageList, // 数组格式
      quality: "auto" // 可以改为 "low", "medium", "high" 或 "auto"
    };
  } else {
    // 其他七牛云模型（如 nano-banana-2）
    const processedImageList = base64Urls.map(url => {
      return url.replace(
        "data:application/json;base64,",
        "data:image/png;base64,"
      );
    });

    return {
      model: aiModel.value,
      prompt: configForm.prompt,
      image: processedImageList,
      image_config: {
        aspect_ratio: configForm.ratio === "自动" ? "1:1" : configForm.ratio,
        image_size: configForm.size
      }
    };
  }
};
//#endregion

//#region 预览相关逻辑
const handleDownloadClick = () => {
  if (!resultPictures.value[selectedPictureIndex.value]) {
    ElMessage.warning("没有可下载的图片");
    return;
  }
  pictureSizeDailogRef.value?.initDetail(
    resultPictures.value[selectedPictureIndex.value]
  );
};

const handleSaveToMaterialLibraryClick = () => {
  if (!resultPictures.value[selectedPictureIndex.value]) {
    ElMessage.warning("没有可保存的图片");
    return;
  }

  saveToMaterialLibrary(
    resultPictures.value[selectedPictureIndex.value],
    "template"
  );
};

const selectPicture = (index: number) => {
  selectedPictureIndex.value = index;
};
//#endregion

const initCreativeStudio = async (url: string) => {
  try {
    const cachedImageBlob = await imageCache.getImageBlob(url, "originalBlob");

    if (cachedImageBlob) {
      console.log("从缓存加载图片:", url);

      const base64String = await blobManager.blobToBase64(cachedImageBlob);

      const blobUrl = URL.createObjectURL(cachedImageBlob);

      fileList.value = [
        {
          name: url.split("/").pop() || "cached-image",
          url: blobUrl,
          raw: cachedImageBlob
        }
      ];
    } else {
      console.log("缓存中未找到图片，正在从服务器获取:", url);

      const response: any = await downloadFile({ objectName: url });

      const blobUrl = URL.createObjectURL(response);

      fileList.value = [
        {
          name: url.split("/").pop() || "downloaded-image",
          url: blobUrl,
          raw: response
        }
      ];
    }
  } catch (error) {
    console.error("初始化创意工作室失败:", error);
    ElMessage.error("初始化创意工作室失败：" + error.message);
  }
};

defineExpose({
  initCreativeStudio
});

onUnmounted(() => {
  fileList.value.forEach(file => {
    if (file.url && file.url.startsWith("blob:")) {
      URL.revokeObjectURL(file.url);
    }
  });
  resultPictures.value.forEach(pic => {
    if (pic && pic.startsWith("blob:")) {
      URL.revokeObjectURL(pic);
    }
  });
});
</script>

<template>
  <div>
    <el-scrollbar height="calc(100vh - 100px)">
      <div class="px-[10px]">
        <el-row :gutter="20">
          <el-col :xs="24" :sm="24" :md="12" :lg="8" class="mb-5 xl:mb-0">
            <el-card
              shadow="never"
              style="border-radius: 10px"
              class="peidi-aiDrawingPro-creative-card-equal-height"
            >
              <div class="flex items-center justify-between mb-[24px]">
                <h2 class="text-xl font-semibold text-[#0a0a0a]">生成器</h2>
                <el-select
                  v-model="aiModel"
                  placeholder="请选择 AI 模型"
                  style="width: 180px"
                  @change="handleModelChange"
                >
                  <!-- <el-option label="nano-banana-2" value="nano-banana-2" />
                  <el-option label="nano-banana-pro" value="nano-banana-pro" />
                  <el-option label="nano-banana" value="nano-banana" />
                  <el-option
                    label="nano-banana-fast"
                    value="nano-banana-fast"
                  /> -->
                  <el-option
                    v-for="item in AI_MODEL_OPTIONS_WITH_PARAMS"
                    :key="item.modelName"
                    :label="item.labelName"
                    :value="item.modelName"
                  />
                </el-select>
              </div>

              <el-form :model="configForm" :label-position="'top'">
                <el-form-item label="素材图片">
                  <el-upload
                    v-model:file-list="fileList"
                    action=""
                    list-type="picture-card"
                    :auto-upload="false"
                    :on-change="handleFileChange"
                    :on-remove="handleRemove"
                    :on-preview="handlePictureCardPreview"
                    accept="image/*"
                    multiple
                    :limit="MAX_IMAGE_COUNT"
                  >
                    <el-icon class="text-gray-400">
                      <Plus />
                    </el-icon>
                    <template #tip>
                      <div class="text-xs text-gray-500 mt-[8px]">
                        最多上传 {{ MAX_IMAGE_COUNT }} 张图片，支持 JPG, JPEG,
                        PNG, WEBP 格式
                      </div>
                    </template>
                  </el-upload>
                </el-form-item>

                <div class="flex items-center justify-between">
                  <el-form-item label="图片尺寸" style="width: 33%">
                    <el-select
                      v-model="configForm.size"
                      placeholder="请选择图片尺寸"
                      style="width: 160px"
                      :disabled="
                        aiModel === 'openai/gpt-image-2' &&
                        configForm.ratio !== '自动'
                      "
                      @change="handleSizeRatioChange('size')"
                    >
                      <el-option
                        v-for="item in AI_MODEL_OPTIONS_WITH_PARAMS.find(
                          item => item.modelName === aiModel
                        ).imageSize"
                        :key="item"
                        :label="item"
                        :value="item"
                      />
                    </el-select>
                  </el-form-item>
                  <el-form-item label="宽高比" style="width: 33%">
                    <el-select
                      v-model="configForm.ratio"
                      placeholder="请选择宽高比"
                      style="width: 160px"
                      :disabled="
                        aiModel === 'openai/gpt-image-2' &&
                        configForm.size !== '自动'
                      "
                      @change="handleSizeRatioChange('ratio')"
                    >
                      <el-option
                        v-for="item in AI_MODEL_OPTIONS_WITH_PARAMS.find(
                          item => item.modelName === aiModel
                        ).imageRatio"
                        :key="item"
                        :label="item"
                        :value="item"
                      />
                    </el-select>
                  </el-form-item>

                  <el-form-item label="生成数量" style="width: 33%">
                    <el-select
                      v-model="configForm.number"
                      placeholder="请选择生成数量"
                      style="width: 160px"
                    >
                      <el-option
                        v-for="item in AI_MODEL_OPTIONS_WITH_PARAMS.find(
                          item => item.modelName === aiModel
                        ).imageNumber"
                        :key="item"
                        :label="item"
                        :value="item"
                      />
                    </el-select>
                  </el-form-item>
                </div>

                <el-form-item label="提示词">
                  <el-input
                    v-model="configForm.prompt"
                    placeholder="描述你想要生成的图片内容..."
                    type="textarea"
                    :rows="5"
                  />
                </el-form-item>
                <el-form-item>
                  <el-button
                    type="primary"
                    style="width: 100%; font-size: 16px; padding: 24px 0"
                    :loading="loading"
                    @click="handleGenerateClick"
                  >
                    <StarIcon
                      v-show="!loading"
                      color="none"
                      style="width: 16px; height: 16px"
                    />
                    生成图片
                  </el-button>
                  <el-alert
                    v-if="resultInfo"
                    :title="resultInfo"
                    type="primary"
                    :closable="false"
                    show-icon
                    style="margin-top: 16px"
                  />
                </el-form-item>
              </el-form>
            </el-card>
          </el-col>

          <el-col :xs="24" :sm="24" :md="12" :lg="9" class="mb-5 xl:mb-0">
            <el-card
              shadow="never"
              style="border-radius: 10px"
              class="peidi-aiDrawingPro-creative-card-equal-height"
            >
              <div class="flex items-center justify-between mb-[16px]">
                <h2 class="text-xl font-semibold text-[#0a0a0a]">预览</h2>
                <div v-show="resultPictures.length > 0" class="flex">
                  <el-button
                    color="#F3F5F8"
                    style="font-size: 13px"
                    @click="handleGenerateClick"
                  >
                    <RefreshIcon color="none" /> 重新生成</el-button
                  >
                  <el-button
                    color="#F3F5F8"
                    style="font-size: 13px"
                    @click="handleDownloadClick"
                  >
                    <DownloadIcon color="none" /> 下载</el-button
                  >
                  <el-button
                    type="primary"
                    style="font-size: 13px"
                    @click="handleSaveToMaterialLibraryClick"
                  >
                    <Save2Icon color="none" /> 保存到素材库</el-button
                  >
                </div>
              </div>

              <div
                v-if="resultPictures.length === 0"
                class="relative aspect-square rounded-lg overflow-hidden bg-[#eaeff5]"
              >
                <div
                  class="absolute inset-0 flex flex-col items-center justify-center text-[#0a0a0a]"
                >
                  <div
                    class="w-16 h-16 rounded-full bg-[#eaeff5] flex items-center justify-center mb-4"
                  >
                    <PictureIcon color="none" />
                  </div>
                  <p class="text-sm font-medium">生成的图片将显示在这里</p>
                  <p class="text-xs mt-1">请在左侧输入提示词并点击生成</p>
                </div>
              </div>

              <div v-else>
                <div class="grid grid-cols-2 gap-2 mb-3">
                  <div
                    v-for="(picture, index) in resultPictures"
                    :key="index"
                    class="relative aspect-square rounded-lg overflow-hidden bg-[#eaeff5] cursor-pointer border-2 transition-all"
                    :class="
                      selectedPictureIndex === index
                        ? 'border-[var(--el-color-primary)]'
                        : 'border-transparent hover:border-gray-300'
                    "
                    @click="selectPicture(index)"
                  >
                    <img
                      :alt="`Generated ${index + 1}`"
                      class="w-full h-full object-cover"
                      :src="picture"
                    />
                    <div
                      v-if="selectedPictureIndex === index"
                      class="absolute top-1 right-1 w-5 h-5 bg-[var(--el-color-primary)] rounded-full flex items-center justify-center"
                    >
                      <svg
                        class="w-3 h-3 text-white"
                        fill="currentColor"
                        viewBox="0 0 20 20"
                      >
                        <path
                          fill-rule="evenodd"
                          d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z"
                          clip-rule="evenodd"
                        />
                      </svg>
                    </div>
                  </div>
                </div>

                <div
                  class="relative aspect-[4/3] rounded-lg overflow-hidden bg-[#eaeff5]"
                >
                  <img
                    alt="Selected"
                    class="w-full h-full object-contain"
                    :src="resultPictures[selectedPictureIndex]"
                  />
                </div>
              </div>
            </el-card>
          </el-col>

          <el-col :xs="24" :sm="24" :md="12" :lg="7" class="mb-5 xl:mb-0">
            <el-card
              shadow="never"
              style="border-radius: 10px"
              class="peidi-aiDrawingPro-creative-card-equal-height"
            >
              <ResultCard ref="resultCardRef" />
            </el-card>
          </el-col>
        </el-row>
      </div>
    </el-scrollbar>

    <div>
      <PictureSizeDailog ref="pictureSizeDailogRef" />
    </div>

    <!-- 预览对话框 -->
    <el-dialog v-model="dialogVisible">
      <img w-full :src="dialogImageUrl" alt="Preview Image" />
    </el-dialog>
  </div>
</template>

<style lang="scss" scoped>
.peidi-aiDrawingPro-creative-card-equal-height {
  @media (min-width: 768px) {
    & {
      height: 100%;
    }
  }

  @media (max-width: 767px) {
    & {
      height: auto;
    }
  }
}

:deep(.el-form-item__label) {
  color: #0a0a0a;
}

:deep(.el-upload-list--picture-card) {
  margin-top: 8px;
}

:deep(.el-upload--picture-card) {
  width: 100px;
  height: 100px;
}

:deep(.el-upload-list__item) {
  margin-right: 8px;
  margin-bottom: 8px;
  width: 100px;
  height: 100px;
}
</style>
