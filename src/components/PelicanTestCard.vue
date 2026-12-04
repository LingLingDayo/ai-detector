<script setup lang="ts">
import { ref, computed, watch, nextTick } from "vue";
import { AlertCircle } from "@lucide/vue";
import { useClipboard } from "../composables/useClipboard";
import { usePelicanExportStore } from "../stores/pelicanExport";
import type { PelicanDownloadFormat } from "../services/pelicanExportTypes";
import { canExportPelicanGif } from "../services/pelicanGif";
import { DEFAULT_PELICAN_PROMPT, type PelicanContentType, hasExtraneousText } from "../stores/pelicanTest";
import type { PelicanCustomPreset } from "../data/pelicanPresets";
import { resolvePelicanContentType } from "./pelican/pelicanPreview";
import PelicanHeader from "./pelican/PelicanHeader.vue";
import PelicanPromptBox from "./pelican/PelicanPromptBox.vue";
import PelicanStatusBar from "./pelican/PelicanStatusBar.vue";
import PelicanDisplayStage from "./pelican/PelicanDisplayStage.vue";
import PelicanCodeViewer from "./pelican/PelicanCodeViewer.vue";
import PelicanRawResponse from "./pelican/PelicanRawResponse.vue";

const props = withDefaults(
  defineProps<{
    isRunning: boolean;
    isGenerating?: boolean;
    svg?: string;
    content?: string;
    contentType?: PelicanContentType;
    rawText: string;
    streamedCharCount?: number;
    streamedTextTail?: string;
    durationMs: number;
    testedAt?: number;
    thinkingMs?: number;
    retryAttempt?: number;
    modelName: string;
    errorMessage: string | null;
    hasTested: boolean;
    prompt?: string;
    customPresets?: PelicanCustomPreset[];
  }>(),
  {
    isGenerating: false,
    svg: "",
    content: "",
    contentType: "svg",
    streamedCharCount: 0,
    streamedTextTail: "",
    testedAt: 0,
    thinkingMs: 0,
    retryAttempt: 0,
    prompt: DEFAULT_PELICAN_PROMPT,
    customPresets: () => [],
  }
);

const emit = defineEmits<{
  (e: "update:prompt", value: string): void;
  (e: "reset-prompt"): void;
  (e: "rename-custom-preset", id: string, name: string): void;
  (e: "delete-custom-preset", id: string): void;
}>();

import { usePelicanTestStore } from "../stores";

const pelicanStore = usePelicanTestStore();
const { copied: svgCopied, copy: copySvg } = useClipboard();
const pelicanExportStore = usePelicanExportStore();
const stageRootRef = ref<HTMLElement | null>(null);
const gifAvailable = canExportPelicanGif();

watch(
  () => pelicanStore.showCode,
  (val) => {
    if (val) {
      scrollToBottom();
    }
  }
);

function scrollToBottom(): void {
  nextTick(() => {
    let attempts = 0;
    const maxAttempts = 15;
    let lastTargetTop: number | null = null;

    const performScroll = () => {
      const scrollHeight = Math.max(
        document.documentElement.scrollHeight,
        document.body.scrollHeight,
        document.documentElement.offsetHeight,
        document.body.offsetHeight
      );

      if (lastTargetTop === null || Math.abs(scrollHeight - lastTargetTop) > 2) {
        lastTargetTop = scrollHeight;
        window.scrollTo({
          top: scrollHeight,
          behavior: "smooth",
        });
        if (document.documentElement && document.documentElement.scrollTop !== undefined) {
          document.documentElement.scrollTo?.({
            top: scrollHeight,
            behavior: "smooth",
          });
        }
        if (document.body && document.body.scrollTop !== undefined) {
          document.body.scrollTo?.({
            top: scrollHeight,
            behavior: "smooth",
          });
        }
      }

      if (attempts < maxAttempts) {
        attempts++;
        requestAnimationFrame(performScroll);
      }
    };

    requestAnimationFrame(() => {
      performScroll();
      setTimeout(performScroll, 80);
      setTimeout(performScroll, 200);
      setTimeout(performScroll, 350);
    });
  });
}

const displayContent = computed(() => props.content || props.svg || "");

const resolvedContentType = computed(() =>
  resolvePelicanContentType(props.contentType, displayContent.value)
);

const isAnimated = computed(() =>
  pelicanExportStore.isContentAnimated(resolvedContentType.value, displayContent.value)
);

const shouldShowRawResponse = computed(() => {
  if (props.isRunning || !displayContent.value || !props.rawText) {
    return false;
  }
  return hasExtraneousText(props.rawText, displayContent.value);
});

function handleCopyContent(): void {
  if (displayContent.value) {
    copySvg(displayContent.value);
  }
}

async function handleDownloadContent(format: PelicanDownloadFormat): Promise<void> {
  if (!displayContent.value || props.isRunning || pelicanExportStore.isExporting) return;
  await pelicanExportStore.exportFile({
    content: displayContent.value,
    contentType: props.contentType,
    modelName: props.modelName,
    bgTheme: pelicanStore.bgTheme,
    getPreviewElement: () => stageRootRef.value?.querySelector<HTMLElement>(".render-frame") ?? null,
  }, format);
}
</script>

<template>
  <section ref="stageRootRef" class="card pelican-card" id="pelican-section">
    <!-- 卡片顶部标头 -->
    <PelicanHeader />

    <!-- 提示词展示与编辑模块 -->
    <PelicanPromptBox
      :prompt="prompt"
      :custom-presets="customPresets"
      :is-running="isRunning"
      @update:prompt="emit('update:prompt', $event)"
      @rename-custom-preset="(id, name) => emit('rename-custom-preset', id, name)"
      @delete-custom-preset="emit('delete-custom-preset', $event)"
    />

    <!-- 状态指示条（如果有测试信息或正在测试） -->
    <PelicanStatusBar
      v-if="hasTested || isRunning"
      :is-running="isRunning"
      :is-generating="isGenerating"
      :error-message="errorMessage"
      :svg="displayContent"
      :content="displayContent"
      :content-type="contentType"
      :streamed-char-count="streamedCharCount"
      :streamed-text-tail="streamedTextTail"
      :model-name="modelName"
      :duration-ms="durationMs"
      :tested-at="testedAt"
      :thinking-ms="thinkingMs"
      :retry-attempt="retryAttempt"
      :bg-theme="pelicanStore.bgTheme"
      :show-code="pelicanStore.showCode"
      :svg-copied="svgCopied"
      :disabled="pelicanExportStore.isExporting"
      :gif-available="gifAvailable"
      :is-animated="isAnimated"
      @update:bg-theme="pelicanStore.setBgTheme"
      @update:show-code="pelicanStore.setShowCode"
      @copy-svg="handleCopyContent"
      @download="handleDownloadContent"
    />

    <!-- 错误警告提示 -->
    <div v-if="errorMessage && !isRunning" class="alert-box error">
      <AlertCircle :size="16" class="alert-icon" />
      <div class="alert-content">
        <span class="alert-title">测试失败：</span>
        <span class="alert-msg">{{ errorMessage }}</span>
      </div>
    </div>

    <!-- 主展示区（测试开始后展示） -->
    <PelicanDisplayStage
      v-if="hasTested || isRunning"
      :is-running="isRunning"
      :svg="displayContent"
      :content="displayContent"
      :content-type="contentType"
      :raw-text="rawText"
      :bg-theme="pelicanStore.bgTheme"
    />

    <!-- 可折叠的源码展示区 -->
    <PelicanCodeViewer
      v-if="pelicanStore.showCode && displayContent && !isRunning"
      :svg="displayContent"
      :content="displayContent"
      :content-type="contentType"
      :svg-copied="svgCopied"
      @copy-svg="handleCopyContent"
    />

    <!-- 可折叠的完整模型原始文本展示区 -->
    <PelicanRawResponse
      v-if="shouldShowRawResponse"
      :raw-text="rawText"
    />
  </section>
</template>

<style lang="scss" scoped>
.pelican-card {
  display: flex;
  flex-direction: column;
  gap: 12px;
  animation: fadeIn 0.25s ease-out;
}

/* 错误警告条 */
.alert-box {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 10px;
  border-radius: var(--radius-sm);
  font-size: 12px;

  &.error {
    background: var(--danger-bg);
    border: 1px solid rgba(239, 68, 68, 0.3);
    color: var(--danger-text);
    user-select: text;
    -webkit-user-select: text;

    .alert-content {
      user-select: text;
      -webkit-user-select: text;
      cursor: text;
    }
  }

  .alert-icon {
    width: 16px;
    height: 16px;
    color: #ef4444;
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    user-select: none;
    -webkit-user-select: none;
    pointer-events: none;
  }

  .alert-title {
    font-weight: 600;
    user-select: text;
    -webkit-user-select: text;
  }
}
</style>
