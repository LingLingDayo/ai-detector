<script setup lang="ts">
import { RefreshCw, Copy, Check } from "@lucide/vue";
import { useClipboard } from "../../composables/useClipboard";
import type { CandyTemplate } from "../../types";

const props = defineProps<{
  prompt?: string;
  questionTemplate?: CandyTemplate;
  maxReasoningTokens?: number;
  expectedCount?: number;
  expectedAnswer?: number;
  optimalCircle?: number;
  optimalStar?: number;
  isRunning?: boolean;
}>();

const emit = defineEmits<{
  (e: "refreshSingle"): void;
}>();

const { copied: isPromptCopied, copy: copyPrompt } = useClipboard();

function handleCopy(): void {
  if (props.prompt) {
    copyPrompt(props.prompt);
  }
}
</script>

<template>
  <section class="probe-prompt-section">
    <div class="section-header">
      <div class="section-title-wrap">
        <span class="section-label">当前实际抽到的题目 (Prompt)</span>
        <span v-if="expectedAnswer !== undefined" class="section-hint answer-hint">
          正确答案：<strong>{{ expectedAnswer }}</strong>
          <template v-if="questionTemplate === 'dot_matrix'">
            （仅限整数，推理 ≤ {{ maxReasoningTokens }} token）
          </template>
          <template v-else-if="questionTemplate === 'badge'">
            （波纹边 {{ optimalCircle }} 枚 + 锯齿边 {{ optimalStar }} 枚）
          </template>
          <template v-else-if="optimalCircle && optimalStar">
            （圆形 {{ optimalCircle }} 颗 + 五角星 {{ optimalStar }} 颗）
          </template>
        </span>
        <span v-else-if="expectedCount" class="section-hint">
          抽取目标：{{ expectedCount }} 个无语义整数 (1~355)
        </span>
      </div>
      <div class="prompt-actions">
        <button
          v-if="prompt && (!questionTemplate || questionTemplate === 'candy')"
          type="button"
          class="btn-action btn-refresh"
          :disabled="isRunning"
          title="重新抽取当前这道测试题目"
          @click="emit('refreshSingle')"
        >
          <RefreshCw :size="13" />
          <span>换一题</span>
        </button>
        <button
          v-if="prompt"
          type="button"
          class="btn-action btn-copy"
          :class="{ copied: isPromptCopied }"
          title="复制题目 Prompt 文本"
          @click="handleCopy"
        >
          <Copy v-if="!isPromptCopied" :size="13" />
          <Check v-else :size="13" />
          <span>{{ isPromptCopied ? "已复制" : "复制" }}</span>
        </button>
      </div>
    </div>
    <div class="prompt-text-box" :class="{ matrix: questionTemplate === 'dot_matrix' }">
      {{ prompt || "暂无题目内容（测试尚未开始）" }}
    </div>
  </section>
</template>

<style lang="scss" scoped>
.probe-prompt-section {
  display: flex;
  flex-direction: column;
  gap: 8px;

  .section-header {
    display: flex;
    align-items: center;
    justify-content: space-between;

    .section-title-wrap {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;

      .section-label {
        font-size: 12px;
        font-weight: 600;
        color: var(--text-primary);
        letter-spacing: 0.02em;
      }

      .section-hint {
        font-size: 12px;
        color: var(--text-muted);
        background: var(--overlay-weak);
        padding: 1px 7px;
        border-radius: var(--radius-sm);
        border: 1px solid var(--border-subtle);

        &.answer-hint {
          color: var(--accent-text);
          background: rgba(var(--accent-rgb), 0.1);
          border-color: rgba(var(--accent-rgb), 0.3);

          strong {
            font-weight: 700;
            color: var(--text-strong);
          }
        }
      }
    }

    .prompt-actions {
      display: flex;
      align-items: center;
      gap: 6px;
    }

    .btn-action {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 4px;
      height: 24px;
      padding: 0 8px;
      line-height: 1;
      border-radius: var(--radius-sm);
      border: 1px solid var(--border-subtle);
      background: var(--bg-input);
      color: var(--text-secondary);
      font-size: 12px;
      cursor: pointer;
      transition: all var(--transition-fast);

      svg {
        display: block;
        flex-shrink: 0;
      }

      &:hover:not(:disabled) {
        background: rgba(var(--accent-rgb), 0.12);
        border-color: var(--accent-primary);
        color: var(--text-primary);
      }

      &:disabled {
        opacity: 0.45;
        cursor: not-allowed;
      }

      &.copied {
        background: rgba(16, 185, 129, 0.15);
        border-color: var(--success);
        color: var(--success);
      }
    }

  }

  .prompt-text-box {
    &.matrix {
      font-family: ui-monospace, Consolas, monospace;
      max-height: 220px;
    }

    padding: 10px 12px;
    background: var(--bg-inset-strong);
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-sm);
    font-size: 13px;
    line-height: 1.55;
    color: var(--text-secondary);
    max-height: 165px;
    overflow-y: auto;
    white-space: pre-wrap;
    user-select: text;
    word-break: break-word;
  }
}
</style>
