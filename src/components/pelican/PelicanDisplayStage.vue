<script setup lang="ts">
import { computed } from "vue";
import type { PelicanContentType } from "../../stores/pelicanTest";
import { formatHistoryTime } from "../../utils/pelicanFormatters";
import {
  buildPelicanPreviewDocument,
  getPelicanAnimationKey,
  resolvePelicanContentType,
} from "./pelicanPreview";

const props = withDefaults(
  defineProps<{
    isRunning: boolean;
    content?: string;
    svg?: string;
    contentType?: PelicanContentType;
    rawText: string;
    bgTheme?: "dark" | "light";
    testedAt?: number;
  }>(),
  {
    content: "",
    svg: "",
    contentType: "svg",
    bgTheme: "dark",
    testedAt: 0,
  }
);

const testedAtLabel = computed(() => formatHistoryTime(props.testedAt));

const displayContent = computed(() => props.content || props.svg || "");

const resolvedContentType = computed(() =>
  resolvePelicanContentType(props.contentType, displayContent.value)
);

const probeKey = computed(() =>
  displayContent.value
    ? getPelicanAnimationKey(resolvedContentType.value, displayContent.value)
    : ""
);

const previewDocument = computed(() => {
  if (!displayContent.value) return "";
  return buildPelicanPreviewDocument(
    {
      contentType: resolvedContentType.value,
      content: displayContent.value,
    },
    props.bgTheme,
    "contain",
    probeKey.value
  );
});
</script>

<template>
  <div class="display-container" :class="{ 'light-bg': bgTheme === 'light' }">
    <!-- 加载中态 -->
    <div v-if="isRunning" class="loading-state">
      <div class="radar-spinner"></div>
      <div class="loading-text">
        <p class="loading-title">正在调用模型生成...</p>
        <p class="loading-desc">生成通常耗时 30 ~ 90 秒，请稍候</p>
      </div>
    </div>

    <!-- 渲染成功态（SVG 与 HTML 统一走隔离预览文档与沙箱 iframe，保证与历史记录一致） -->
    <div
      v-else-if="displayContent"
      class="display-stage"
      :class="{ 'light-bg': bgTheme === 'light' }"
    >
      <div class="render-viewport">
        <iframe
          class="render-frame"
          :class="{
            'is-svg-frame': resolvedContentType === 'svg',
            'is-html-frame': resolvedContentType === 'html',
          }"
          :srcdoc="previewDocument"
          sandbox="allow-scripts allow-same-origin"
          title="Pelican Render Viewport"
          frameborder="0"
          scrolling="no"
        ></iframe>
      </div>
      <span v-if="testedAtLabel" class="stage-timestamp">{{ testedAtLabel }}</span>
    </div>

    <!-- 未提取出 SVG/HTML 且有原始返回文本态 -->
    <div v-else-if="rawText" class="fallback-text-box">
      <div class="fallback-tip">
        未能解析出标准 <code>&lt;svg&gt;</code> 或 <code>HTML</code> 结构，以下为模型返回的原始内容：
      </div>
      <pre class="raw-response-pre">{{ rawText }}</pre>
    </div>
  </div>
</template>

<style lang="scss" scoped>
.display-container {
  height: 440px;
  box-sizing: border-box;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border-subtle);
  overflow: hidden;
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--pelican-canvas-bg);
  transition: background 0.25s ease, border-color 0.25s ease;

  &.light-bg {
    background: #f8fafc;
    border-color: var(--border-subtle);

    .loading-state {
      .loading-title {
        color: #1e293b;
      }

      .loading-desc {
        color: #64748b;
      }
    }

    .fallback-text-box .fallback-tip {
      color: #b45309;

      code {
        color: #92400e;
      }
    }

    .stage-timestamp {
      color: rgba(51, 65, 85, 0.82);
      background: rgba(255, 255, 255, 0.68);
      border-color: rgba(100, 116, 139, 0.22);
    }
  }
}

.loading-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 14px;
  padding: 40px 20px;
  text-align: center;

  .radar-spinner {
    width: 36px;
    height: 36px;
    border: 3px solid rgba(var(--accent-rgb), 0.2);
    border-top-color: var(--accent-primary);
    border-radius: 50%;
    animation: spin 0.9s cubic-bezier(0.55, 0.15, 0.45, 0.85) infinite;
  }

  .loading-title {
    font-size: 13px;
    font-weight: 600;
    color: #e2e8f0;
  }

  .loading-desc {
    font-size: 12px;
    color: #94a3b8;
    margin-top: 3px;
  }
}

.display-stage {
  width: 100%;
  height: 100%;
  box-sizing: border-box;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
  position: relative;
  background: var(--pelican-canvas-radial);
  transition: background 0.25s ease;
  overflow: hidden;

  &.light-bg {
    background: radial-gradient(circle at center, #ffffff 0%, #f1f5f9 100%);
  }
}

.render-viewport {
  width: 100%;
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  position: relative;
  overflow: hidden;
  border-radius: var(--radius-sm);
}

.render-frame {
  width: 100%;
  height: 100%;
  border: none;
  background: transparent;
  display: block;
}

.stage-timestamp {
  position: absolute;
  right: 10px;
  bottom: 8px;
  z-index: 2;
  display: inline-flex;
  align-items: center;
  height: 19px;
  padding: 0 7px;
  border-radius: 9999px;
  font-size: 11px;
  line-height: 1;
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-variant-numeric: tabular-nums;
  letter-spacing: -0.2px;
  color: rgba(226, 232, 240, 0.72);
  background: rgba(0, 0, 0, 0.35);
  border: 1px solid rgba(255, 255, 255, 0.09);
  backdrop-filter: blur(6px);
  -webkit-backdrop-filter: blur(6px);
  pointer-events: none;
  user-select: none;
  transition: background 0.2s ease, border-color 0.2s ease, color 0.2s ease;
}

.fallback-text-box {
  width: 100%;
  height: 100%;
  box-sizing: border-box;
  padding: 14px;
  display: flex;
  flex-direction: column;
  gap: 8px;
  overflow: hidden;

  .fallback-tip {
    font-size: 12px;
    color: #fbbf24;

    code {
      color: #fde68a;
    }
  }
}

.raw-response-pre {
  background: var(--bg-elevated-strong);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  padding: 10px;
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-size: 12px;
  color: var(--text-soft);
  line-height: 1.45;
  white-space: pre-wrap;
  word-break: break-all;
  flex: 1;
  max-height: 100%;
  overflow-y: auto;
  user-select: text;
}
</style>
