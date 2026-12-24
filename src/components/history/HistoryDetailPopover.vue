<script setup lang="ts">
import { computed, watch } from "vue";
import type {
  CandyHistoryItem,
  PelicanHistoryItem,
  ProbeHistoryItem,
} from "../../types";
import type { GlobalAnalysisResult } from "../../utils/fingerprint";
import {
  formatReasoningEffort,
  formatHistoryTime,
} from "../../utils/pelicanFormatters";
import { formatDurationMs } from "../../utils/connectionMetrics";
import { candyVerdict, candyStepVerdict } from "../../utils/candyEvaluation";
import { candyUsage } from "../../utils/candyFormatters";
import {
  describeProbeDecision,
  formatProbePercent,
  type ProbeDecisionView,
} from "../../utils/probeEvaluation";
import { useClipboard } from "../../composables/useClipboard";
import { useToast } from "../../composables/useToast";

const props = withDefaults(
  defineProps<{
    item: PelicanHistoryItem | ProbeHistoryItem | CandyHistoryItem;
    isPinned?: boolean;
    placement?: "top" | "bottom";
  }>(),
  {
    isPinned: false,
    placement: "bottom",
  }
);

function isProbeItem(
  target: PelicanHistoryItem | ProbeHistoryItem | CandyHistoryItem
): target is ProbeHistoryItem {
  return "predictionName" in target;
}

function isCandyItem(
  target: PelicanHistoryItem | ProbeHistoryItem | CandyHistoryItem
): target is CandyHistoryItem {
  return "diagnostics" in target && "passed" in target;
}

function isPelicanItem(
  target: PelicanHistoryItem | ProbeHistoryItem | CandyHistoryItem
): target is PelicanHistoryItem {
  return "content" in target && "contentType" in target;
}

function formatProb(prob: number | undefined): string {
  if (prob === undefined || isNaN(prob)) return "0.0%";
  return `${(prob * 100).toFixed(1)}%`;
}

const probeDecision = computed<ProbeDecisionView | null>(() => {
  if (!isProbeItem(props.item)) return null;
  const raw = props.item.fullAnalysis;
  if (!raw || typeof raw !== "object" || !("prediction" in raw) || !("results" in raw)) {
    return null;
  }
  return describeProbeDecision(raw as GlobalAnalysisResult);
});

const isProbeRejected = computed(() =>
  Boolean(probeDecision.value?.isV6 && !probeDecision.value.accepted)
);

const {
  copied: promptCopied,
  copy: copyPromptText,
  reset: resetPromptCopy,
} = useClipboard();
const { showToast } = useToast();

const pelicanPrompt = computed(() =>
  isPelicanItem(props.item) && props.item.prompt?.trim()
    ? props.item.prompt
    : ""
);

watch(pelicanPrompt, () => {
  resetPromptCopy();
});

async function handleCopyPrompt(prompt: string): Promise<void> {
  if (!prompt) return;
  const copied = await copyPromptText(prompt);
  showToast(
    copied
      ? { type: "success", title: "已复制提示词", duration: 2000 }
      : {
          type: "error",
          title: "复制失败",
          message: "请检查剪贴板权限后重试",
          duration: 3000,
        }
  );
}
</script>

<template>
  <div
    class="info-tooltip-popover"
    :class="[
      `placement-${placement}`,
      { 'is-pinned': isPinned }
    ]"
    role="tooltip"
    @click.stop
  >
    <div v-if="!isPelicanItem(item)" class="popover-header">
      <span class="popover-title">测试参数详情</span>
    </div>
    <div class="popover-list">
      <!-- 配置名称（如果是保存的配置） -->
      <div v-if="item.configName" class="popover-item">
        <span class="item-label">配置名称</span>
        <span class="item-value config-name-badge">
          {{ item.configName }}
        </span>
      </div>

      <!-- Base URL -->
      <div class="popover-item">
        <span class="item-label">Base URL</span>
        <span
          class="item-value font-mono break-all selectable"
          :title="item.baseUrl"
        >
          {{ item.baseUrl }}
        </span>
      </div>

      <!-- API Key -->
      <div class="popover-item">
        <span class="item-label">API Key</span>
        <span class="item-value font-mono">{{ item.apiKey }}</span>
      </div>

      <!-- 调用模型 -->
      <div class="popover-item">
        <span class="item-label">调用模型</span>
        <span class="item-value model-highlight">{{ item.modelName }}</span>
      </div>

      <!-- 思考强度 -->
      <div class="popover-item">
        <span class="item-label">思考强度</span>
        <span class="item-value">
          {{ formatReasoningEffort(item.reasoningEffort) }}
        </span>
      </div>

      <!-- 鹈鹕测试特有字段：提示词 -->
      <div v-if="pelicanPrompt" class="popover-item">
        <span class="item-label">提示词</span>
        <button
          type="button"
          class="item-value single-line copyable-value"
          :class="{ 'is-copied': promptCopied }"
          :title="`点击复制完整提示词：${pelicanPrompt}`"
          aria-label="复制完整提示词"
          @mousedown.prevent
          @click.stop="handleCopyPrompt(pelicanPrompt)"
        >
          {{ pelicanPrompt }}
        </button>
      </div>

      <!-- 探测模式特有字段：归因结论 / 判定模型 -->
      <template v-if="isProbeItem(item)">
        <div v-if="probeDecision?.isV6 && !probeDecision.accepted" class="popover-item">
          <span class="item-label">归因结论</span>
          <span class="item-value rejected-highlight">
            暂不归因
          </span>
        </div>
        <div v-else-if="probeDecision?.isV6" class="popover-item">
          <span class="item-label">归因结论</span>
          <span class="item-value winner-highlight">
            {{ probeDecision.conclusionTitle }} ({{ formatProb(probeDecision.topProbability) }})
          </span>
        </div>
        <div v-else class="popover-item">
          <span class="item-label">判定模型</span>
          <span class="item-value winner-highlight">
            {{ item.predictionName }} ({{ formatProb(item.probability) }})
          </span>
        </div>

        <div v-if="isProbeRejected && probeDecision" class="popover-item">
          <span class="item-label">库内首选</span>
          <span class="item-value">
            {{ probeDecision.topModelName }} ({{ formatProb(probeDecision.topProbability) }})
          </span>
        </div>

        <div
          v-if="probeDecision?.isV6 && probeDecision.unknownProbability !== null"
          class="popover-item"
        >
          <span class="item-label">未知来源</span>
          <span class="item-value" :class="{ 'rejected-highlight': isProbeRejected }">
            {{ formatProbePercent(probeDecision.unknownProbability) }}
          </span>
        </div>
      </template>

      <!-- 探测模式特有字段：模型家族 -->
      <div
        v-if="isProbeItem(item) && !isProbeRejected && item.familyPredictionName"
        class="popover-item"
      >
        <span class="item-label">模型家族</span>
        <span class="item-value">{{ item.familyPredictionName }}</span>
      </div>

      <!-- 糖果测试特有字段 -->
      <div v-if="isCandyItem(item)" class="popover-item">
        <span class="item-label">测试结论</span>
        <span
          class="item-value"
          :class="item.passed ? 'winner-highlight' : ''"
        >
          {{ candyVerdict(item.passed) }} ({{ item.correctCount }}/{{ item.totalCount }})
        </span>
      </div>

      <template v-if="isCandyItem(item) && item.template === 'dot_matrix'">
        <div v-for="d in item.diagnostics" :key="d.index" class="popover-item">
          <span class="item-label">点阵 {{ d.index + 1 }}</span>
          <span class="item-value">{{ candyStepVerdict(d) }} · {{ candyUsage(d) }}</span>
        </div>
      </template>

      <div v-if="isCandyItem(item)" class="popover-item">
        <span class="item-label">平均耗时</span>
        <span class="item-value font-mono">
          {{ formatDurationMs(item.avgDurationMs) }}
        </span>
      </div>

      <!-- 测试时间 / 生成时间 -->
      <div v-if="item.createdAt" class="popover-item">
        <span class="item-label">{{
          isProbeItem(item) || isCandyItem(item) ? "测试时间" : "生成时间"
        }}</span>
        <span class="item-value text-muted">{{
          formatHistoryTime(item.createdAt)
        }}</span>
      </div>
    </div>
  </div>
</template>

<style lang="scss" scoped>
/* 详情面板弹出层动画与样式 */
@keyframes popoverFadeInDown {
  from {
    opacity: 0;
    transform: translateY(-6px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

@keyframes popoverFadeInUp {
  from {
    opacity: 0;
    transform: translateY(6px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

.info-tooltip-popover {
  display: none;
  position: absolute;
  right: 0;
  width: 290px;
  background: var(--bg-popover);
  border: 1px solid rgba(var(--accent-rgb), 0.38);
  border-radius: var(--radius-sm);
  box-shadow: var(--shadow-popover);
  padding: 12px;
  z-index: 100;
  user-select: text;
  cursor: default;
  animation-duration: 0.18s;
  animation-timing-function: cubic-bezier(0.16, 1, 0.3, 1);
  animation-fill-mode: forwards;

  /* 默认向下弹出 */
  &.placement-bottom {
    top: calc(100% + 8px);
    bottom: auto;
    animation-name: popoverFadeInDown;

    &::before {
      content: "";
      position: absolute;
      top: -10px;
      bottom: auto;
      left: 0;
      right: 0;
      height: 10px;
    }
  }

  /* 向上自适应弹出 */
  &.placement-top {
    bottom: calc(100% + 8px);
    top: auto;
    animation-name: popoverFadeInUp;

    &::before {
      content: "";
      position: absolute;
      bottom: -10px;
      top: auto;
      left: 0;
      right: 0;
      height: 10px;
    }
  }

  &.is-pinned {
    display: block !important;
    pointer-events: auto;
  }

  &::selection,
  *::selection {
    background: rgba(var(--accent-rgb), 0.45);
    color: #ffffff;
  }

  .popover-header {
    padding-bottom: 8px;
    margin-bottom: 8px;
    border-bottom: 1px solid var(--overlay-medium);

    .popover-title {
      font-size: 12px;
      font-weight: 600;
      color: var(--text-body);
      user-select: text;
      cursor: text;
    }
  }

  .popover-list {
    display: flex;
    flex-direction: column;
    gap: 7px;
  }

  .popover-item {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: 8px;
    font-size: 12px;

    .item-label {
      color: var(--text-secondary);
      flex-shrink: 0;
      user-select: text;
      cursor: text;
    }

    .item-value {
      color: var(--text-strong);
      text-align: right;
      word-break: break-all;
      user-select: text;
      cursor: text;

      &.config-name-badge {
        color: var(--accent-text);
        font-weight: 600;
        background: rgba(var(--accent-rgb), 0.15);
        padding: 1px 6px;
        border-radius: 4px;
        user-select: text;
        cursor: text;
      }

      &.model-highlight {
        color: var(--accent-sky);
        font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas,
          monospace;
        user-select: text;
        cursor: text;
      }

      &.winner-highlight {
        color: var(--success-text);
        font-weight: 600;
        user-select: text;
        cursor: text;
      }

      &.rejected-highlight {
        color: var(--warning-text);
        font-weight: 600;
        user-select: text;
        cursor: text;
      }

      &.font-mono {
        font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas,
          monospace;
        user-select: text;
        cursor: text;
      }

      &.selectable {
        user-select: text;
        cursor: text;
      }

      &.single-line {
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        word-break: normal;
      }

      &.copyable-value {
        display: block;
        max-width: 100%;
        padding: 0;
        margin: 0;
        border: none;
        background: transparent;
        font: inherit;
        line-height: inherit;
        user-select: none;
        cursor: pointer;
        transition: color var(--transition-fast);

        &:hover {
          color: var(--accent-text);
          text-decoration: underline;
          text-decoration-style: dotted;
          text-underline-offset: 2px;
        }

        &.is-copied {
          color: var(--success-text);
        }

        &:focus-visible {
          outline: 2px solid var(--border-focus);
          outline-offset: 2px;
          border-radius: 3px;
        }
      }

      &.text-muted {
        color: var(--text-muted);
        user-select: text;
        cursor: text;
      }
    }
  }
}
</style>
