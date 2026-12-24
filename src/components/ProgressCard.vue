<script setup lang="ts">
import { ref, computed } from "vue";
import { RefreshCw } from "@lucide/vue";
import type { ProbeStepItem, StatusAlertInfo } from "../types";
import ProbeDetailModal from "./ProbeDetailModal.vue";
import { candyTemplateLabel } from "../data/candyTemplates";
import { formatBankBuiltDate } from "../utils/probeEvaluation";
import { useProbeTestStore } from "../stores";

interface FingerprintUpdatePreview {
  builtAt: string;
  modelCount: number;
  addedModels: string[];
  removedModels: string[];
  sourceUrl?: string;
}

const props = withDefaults(
  defineProps<{
    visible?: boolean;
    title: string;
    desc: string;
    percent: number;
    completedCount: number;
    totalCount: number;
    steps: ProbeStepItem[];
    statusAlert: StatusAlertInfo | null;
    isRunning?: boolean;
    hasStarted?: boolean;
    hasFingerprintUpdate?: boolean;
    isUpdatingFingerprint?: boolean;
    fingerprintUpdateInfo?: FingerprintUpdatePreview | null;
    detailModalOpen?: boolean;
    detailModalIndex?: number;
    modalTitle?: string;
    refreshButtonTitle?: string;
  }>(),
  {
    visible: true,
    isRunning: false,
    hasStarted: false,
    hasFingerprintUpdate: false,
    isUpdatingFingerprint: false,
    fingerprintUpdateInfo: undefined,
    detailModalOpen: undefined,
    detailModalIndex: undefined,
    modalTitle: undefined,
    refreshButtonTitle: "重新随机抽取一组题目 (3 道不同测试题目)",
  }
);

const emit = defineEmits<{
  (e: "refreshQuestions"): void;
  (e: "refreshSingleQuestion", index: number): void;
  (e: "retrySingleQuestion", index: number): void;
  (e: "updateFingerprint"): void;
  (e: "openDetail", index: number): void;
  (e: "closeDetail"): void;
}>();

const alertLines = computed<string[]>(() => {
  if (!props.statusAlert?.message) return [];
  return props.statusAlert.message
    .split("\n")
    .map((line) => line.trim().replace(/[;；]$/, ""))
    .filter(Boolean);
});

const probeStore = useProbeTestStore();

const resolvedUpdateInfo = computed<FingerprintUpdatePreview | null>(() => {
  if (props.fingerprintUpdateInfo !== undefined) {
    return props.fingerprintUpdateInfo;
  }
  return probeStore.fingerprintUpdateInfo ?? null;
});

const updateDeltaBadge = computed<string>(() => {
  const info = resolvedUpdateInfo.value;
  if (!info || info.addedModels.length === 0) return "";
  return `+${info.addedModels.length}`;
});

const updateButtonTitle = computed<string>(() => {
  if (props.isUpdatingFingerprint) return "正在同步指纹库…";
  const info = resolvedUpdateInfo.value;
  if (!info) return "检测到上游指纹题库有更新，点击立即同步";
  const parts = [`上游指纹库更新`];
  const dateText = formatBankBuiltDate(info.builtAt);
  if (dateText) parts.push(dateText);
  parts.push(`${info.modelCount} 个模型`);
  if (info.addedModels.length > 0) {
    const preview = info.addedModels.slice(0, 5).join("、");
    const suffix = info.addedModels.length > 5 ? " 等" : "";
    parts.push(`新增 ${info.addedModels.length}: ${preview}${suffix}`);
  }
  if (info.removedModels.length > 0) {
    parts.push(`移除 ${info.removedModels.length}`);
  }
  return parts.join(" · ");
});

const resolvedModalOpen = computed(() =>
  props.detailModalOpen !== undefined ? props.detailModalOpen : probeStore.isDetailModalOpen
);

const resolvedModalIndex = computed(() =>
  props.detailModalIndex !== undefined ? props.detailModalIndex : probeStore.selectedDetailIndex
);

function openDetail(idx: number): void {
  if (props.detailModalOpen !== undefined) {
    emit("openDetail", idx);
  } else {
    probeStore.openDetailModal(idx);
  }
}

function closeDetail(): void {
  if (props.detailModalOpen !== undefined) {
    emit("closeDetail");
  } else {
    probeStore.closeDetailModal();
  }
}
</script>

<template>
  <section v-if="visible" class="card progress-card" id="progress-section">
    <div class="progress-header">
      <div class="progress-title-wrap">
        <div class="title-row">
          <h2 id="progress-title">{{ title }}</h2>
          <button
            v-if="refreshButtonTitle"
            type="button"
            class="btn-refresh-icon"
            :disabled="isRunning"
            :title="refreshButtonTitle"
            @click="emit('refreshQuestions')"
          >
            <RefreshCw :size="13" />
          </button>
        </div>
        <span class="progress-status-desc" id="progress-status-desc">{{ desc }}</span>
      </div>

      <div class="progress-header-right">
        <!-- 更新指纹库按钮 -->
        <button
          v-if="hasFingerprintUpdate"
          type="button"
          class="btn-update-fingerprint"
          :disabled="isUpdatingFingerprint || isRunning"
          :title="updateButtonTitle"
          @click="emit('updateFingerprint')"
        >
          <RefreshCw
            v-if="isUpdatingFingerprint"
            :size="11"
            class="update-spin"
          />
          <span>{{ isUpdatingFingerprint ? "更新中" : "更新" }}</span>
          <span
            v-if="!isUpdatingFingerprint && updateDeltaBadge"
            class="update-delta-badge"
          >
            {{ updateDeltaBadge }}
          </span>
        </button>

        <div v-if="hasStarted" class="progress-numeric">
          <span id="progress-percent">{{ percent }}%</span>
          <small id="progress-count-text">完成 {{ completedCount }}/{{ totalCount }} 题</small>
        </div>
        <slot name="controls" />
      </div>
    </div>

    <div class="progress-bar-track" :class="{ 'has-border': hasStarted }">
      <div
        class="progress-bar-fill"
        id="progress-bar-fill"
        :style="{ width: `${percent}%` }"
      ></div>
    </div>

    <div class="probe-steps-grid" id="probe-steps">
      <div
        v-for="(step, idx) in steps"
        :key="step.id"
        class="probe-step clickable"
        :class="[step.state, { unknown: step.isCorrect === null }]"
        :id="`step-${idx}`"
        title="点击查看抽取的题目与模型回答"
        @click="openDetail(idx)"
      >
        <div class="step-badge">{{ idx + 1 }}</div>
        <div class="step-info">
          <div class="step-title-row">
            <strong>{{ step.template ? candyTemplateLabel(step.template) : `测试 ${idx + 1}` }}</strong>
            <RefreshCw
              v-if="step.state === 'working'"
              :size="10"
              class="step-running-icon"
            />
          </div>
          <span class="step-state">{{ step.stateText }}</span>
        </div>
        <div class="step-stat">{{ step.statText }}</div>
        <button
          v-if="step.state === 'error'"
          type="button"
          class="btn-step-retry"
          title="重试此题"
          aria-label="重试此题"
          @click.stop="emit('retrySingleQuestion', idx)"
        >
          <RefreshCw :size="13" />
        </button>
      </div>
    </div>

    <div
      v-if="statusAlert && alertLines.length > 0"
      class="status-alert"
      :class="statusAlert.type"
      id="status-alert"
    >
      <div
        v-for="(line, idx) in alertLines"
        :key="idx"
        class="status-alert-line"
      >
        {{ line }}
      </div>
    </div>

    <!-- 题目内容与模型回答弹窗 -->
    <ProbeDetailModal
      :is-open="resolvedModalOpen"
      :steps="steps"
      :initial-index="resolvedModalIndex"
      :is-running="isRunning"
      :title="modalTitle"
      @refresh-single-question="(idx) => emit('refreshSingleQuestion', idx)"
      @retry-single-question="(idx) => emit('retrySingleQuestion', idx)"
      @close="closeDetail"
    />
  </section>
</template>

<style lang="scss" scoped>
.progress-card {
  position: relative;
  z-index: 20;
  border-color: rgba(var(--accent-rgb), 0.3);
  animation: fadeIn var(--transition-normal);
  padding: 10px 14px;

  // 下拉菜单向上展开时需要盖住上方的配置卡片。
  &:has(.custom-select-wrapper.is-open) {
    z-index: 31;
  }

  &:hover {
    .btn-refresh-icon {
      opacity: 1;
      pointer-events: auto;

      &:disabled {
        opacity: 0.35;
      }
    }
  }

  .progress-header {
    min-height: 36px;
    display: flex;
    justify-content: space-between;
    gap: 12px;
    align-items: center;
    margin-bottom: 6px;

    .progress-title-wrap {
      display: flex;
      flex-direction: column;
      gap: 2px;
      line-height: 1.5;

      .title-row {
        display: flex;
        align-items: center;
        gap: 8px;
      }

      h2 {
        font-size: 14px;
        font-weight: 600;
        color: var(--text-strong);
      }

      .btn-refresh-icon {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        background: transparent;
        border: none;
        color: var(--text-muted);
        cursor: pointer;
        width: 17px;
        height: 17px;
        padding: 0;
        line-height: 0;
        :deep(svg) { display: block; flex-shrink: 0; }
        border-radius: var(--radius-sm);
        opacity: 0;
        pointer-events: none;
        transition: opacity var(--transition-fast), color var(--transition-fast), transform var(--transition-fast);

        &:hover:not(:disabled) {
          color: var(--text-primary);
          transform: rotate(45deg);
        }

        &:focus-visible {
          opacity: 1;
          pointer-events: auto;
        }

        &:disabled {
          opacity: 0.35;
          cursor: not-allowed;
        }
      }

      .progress-status-desc {
        font-size: 12px;
        color: var(--text-secondary);
      }
    }

    .progress-header-right {
      display: flex;
      align-items: center;
      flex-shrink: 0;
      gap: 12px;

      .btn-update-fingerprint {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 5px;
        height: 24px;
        padding: 0 9px;
        font-size: 12px;
        font-weight: 500;
        color: var(--accent-text-contrast);
        background: linear-gradient(135deg, rgba(var(--accent-rgb), 0.22), rgba(168, 85, 247, 0.18));
        border: 1px solid rgba(var(--accent-icon-rgb), 0.45);
        border-radius: var(--radius-sm, 6px);
        cursor: pointer;
        box-shadow: 0 0 10px rgba(var(--accent-rgb), 0.2);
        transition: all var(--transition-fast, 0.15s ease);
        user-select: none;
        line-height: 1;
        font-family: inherit;

        :deep(svg) {
          display: block;
          flex-shrink: 0;
        }

        .update-delta-badge {
          display: inline-flex;
          align-items: center;
          height: 15px;
          padding: 0 4px;
          border-radius: 9999px;
          font-size: 10px;
          font-weight: 600;
          line-height: 1;
          background: var(--overlay-strong);
          color: var(--accent-text-soft);
        }

        &:hover:not(:disabled) {
          background: linear-gradient(135deg, rgba(var(--accent-rgb), 0.42), rgba(168, 85, 247, 0.32));
          border-color: rgba(165, 180, 252, 0.85);
          color: var(--text-strong);
          box-shadow: 0 0 14px rgba(var(--accent-rgb), 0.45);
          transform: translateY(-1px);
        }

        &:active:not(:disabled) {
          transform: translateY(0);
        }

        &:disabled {
          opacity: 0.55;
          cursor: not-allowed;
          box-shadow: none;
        }

        .update-spin {
          animation: spin 1s linear infinite;
        }
      }

      .progress-numeric {
        white-space: nowrap;
        text-align: right;
        display: flex;
        flex-direction: column;
        align-items: flex-end;

        span {
          font-size: 18px;
          font-weight: 700;
          background: var(--accent-gradient);
          background-clip: text;
          -webkit-background-clip: text;
          -webkit-text-fill-color: transparent;
          line-height: 1.1;
        }

        small {
          font-size: 11px;
          color: var(--text-muted);
        }
      }
    }
  }

  .progress-bar-track {
    width: 100%;
    height: 5px;
    background: var(--bg-inset-strong);
    border-radius: 9999px;
    overflow: hidden;
    margin-bottom: 8px;
    border: 1px solid transparent;
    transition: border-color var(--transition-normal);

    &.has-border {
      border-color: var(--border-subtle);
    }

    .progress-bar-fill {
      height: 100%;
      background: var(--accent-gradient);
      border-radius: 9999px;
      transition: width 0.5s cubic-bezier(0.16, 1, 0.3, 1);
      box-shadow: 0 0 8px rgba(var(--accent-rgb), 0.5);
    }
  }

  .probe-steps-grid {
    display: grid;
    grid-auto-flow: column;
    grid-auto-columns: 1fr;
    gap: 8px;

    .probe-step {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 6px 8px;
      background: var(--bg-panel);
      border: 1px solid var(--border-subtle);
      border-radius: var(--radius-sm);
      transition: all var(--transition-normal);

      .step-badge {
        width: 18px;
        height: 18px;
        border-radius: 50%;
        display: flex;
        align-items: center;
        justify-content: center;
        font-size: 11px;
        font-weight: 700;
        line-height: 1;
        background: var(--bg-input);
        color: var(--text-muted);
        border: 1px solid var(--border-subtle);
        flex-shrink: 0;
      }

      .step-info {
        display: flex;
        flex-direction: column;
        flex: 1;
        min-width: 0;

        .step-title-row {
          display: flex;
          align-items: center;
          gap: 4px;

          strong {
            font-size: 12px;
            color: var(--text-primary);
            line-height: 1.2;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
          }

          .step-running-icon {
            color: var(--accent-primary);
            animation: spin 1s linear infinite;
            flex-shrink: 0;
          }
        }

        .step-state {
          font-size: 11px;
          color: var(--text-muted);
          line-height: 1.2;
        }
      }

      .step-stat {
        font-size: 11px;
        font-weight: 600;
        color: var(--text-muted);
        flex-shrink: 0;
      }

      &.clickable {
        cursor: pointer;
        user-select: none;
        transition: all var(--transition-fast);

        &:hover {
          border-color: var(--accent-primary);
          box-shadow: var(--shadow-hover);
        }
      }

      &.working {
        border-color: var(--accent-primary);
        background: rgba(var(--accent-rgb), 0.08);

        .step-badge {
          background: var(--accent-primary);
          border-color: transparent;
          color: var(--accent-contrast);
          box-shadow: 0 0 6px rgba(var(--accent-rgb), 0.5);
        }

        .step-state {
          color: var(--accent-primary);
        }
      }

      &.done {
        border-color: rgba(16, 185, 129, 0.4);
        background: rgba(16, 185, 129, 0.06);

        .step-badge {
          background: var(--success);
          border-color: transparent;
          color: #fff;
        }

        .step-state,
        .step-stat {
          color: var(--success);
        }
      }

      &.error {
        border-color: rgba(239, 68, 68, 0.4);
        background: rgba(239, 68, 68, 0.06);

        .step-badge {
          background: var(--danger);
          border-color: transparent;
          color: #fff;
        }

        .step-state {
          color: var(--danger);
        }

        .btn-step-retry {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          background: transparent;
          border: none;
          color: #f87171;
          cursor: pointer;
          width: 17px;
          height: 17px;
          padding: 0;
          line-height: 0;
          :deep(svg) { display: block; flex-shrink: 0; }
          border-radius: var(--radius-sm);
          flex-shrink: 0;
          transition: all var(--transition-fast);

          &:hover:not(:disabled) {
            background: transparent;
            color: var(--danger-text);
            transform: rotate(90deg);
          }

          &:disabled {
            opacity: 0.35;
            cursor: not-allowed;
          }
        }
      }

      &.unknown,
      &.cancelled {
        border-color: rgba(245, 158, 11, 0.4);
        background: rgba(245, 158, 11, 0.06);

        .step-badge {
          background: rgba(245, 158, 11, 0.2);
          border-color: rgba(245, 158, 11, 0.4);
          color: var(--warning-text);
        }

        .btn-step-retry,
        .step-state,
        .step-stat {
          color: var(--warning-text);
        }
      }
    }
  }

  .status-alert {
    margin-top: 8px;
    padding: 6px 10px;
    border-radius: var(--radius-sm);
    font-size: 12px;
    user-select: text;
    -webkit-user-select: text;
    cursor: text;
    display: flex;
    flex-direction: column;
    gap: 4px;

    &.warning {
      background: var(--warning-bg);
      color: var(--warning-text);
    }

    &.error {
      background: var(--danger-bg);
      border: 1px solid rgba(239, 68, 68, 0.3);
      color: var(--danger-text);
    }

    .status-alert-line {
      line-height: 1.45;
      word-break: break-word;
    }
  }
}
</style>
