<script setup lang="ts">
import { computed } from "vue";
import { SlidersHorizontal, ChevronDown } from "@lucide/vue";
import { SegmentedControl, type SegmentedOption } from "./common";

const props = withDefaults(
  defineProps<{
    isOpen: boolean;
    summary?: string;
    apiFormat: string;
    stream?: boolean;
    disabled?: boolean;
  }>(),
  {
    summary: "",
    stream: true,
    disabled: false,
  }
);

const emit = defineEmits<{
  (e: "update:isOpen", value: boolean): void;
  (e: "update:apiFormat", value: string): void;
  (e: "update:stream", value: boolean): void;
}>();

const streamModeOptions: SegmentedOption[] = [
  {
    value: "stream",
    label: "流式请求",
    title: "流式请求（默认模式，首次响应限时 90 秒，完整生成后返回结果）",
  },
  {
    value: "sync",
    label: "同步请求",
    title: "同步请求（全量响应，超时锁定 240 秒）",
  },
];

const apiFormatOptions: SegmentedOption[] = [
  { value: "responses", label: "/v1/responses", title: "OpenAI Responses 格式" },
  {
    value: "chat_completions",
    label: "/v1/chat/completions",
    title: "OpenAI Chat Completions 格式",
  },
  { value: "anthropic", label: "/v1/messages", title: "Anthropic Messages 格式" },
];

const endpointSummary = computed(() => {
  if (props.apiFormat === "responses") return "/v1/responses";
  if (props.apiFormat === "anthropic") return "/v1/messages";
  return "/v1/chat/completions";
});

const formatHint = computed(() => {
  if (props.apiFormat === "responses") return "OpenAI Responses";
  if (props.apiFormat === "anthropic") return "Anthropic Messages";
  return "OpenAI Chat";
});

const isSyncMode = computed(() => props.stream === false);
const streamMode = computed(() => (props.stream !== false ? "stream" : "sync"));

function handleStreamModeChange(value: string): void {
  emit("update:stream", value === "stream");
}

function handleApiFormatChange(value: string): void {
  emit("update:apiFormat", value);
}
</script>

<template>
  <div class="advanced-settings" id="advanced-settings-accordion">
    <button
      type="button"
      class="advanced-trigger"
      :class="{ 'is-open': isOpen }"
      id="toggle-advanced"
      :aria-expanded="isOpen"
      aria-controls="advanced-panel"
      title="展开或收起请求接口与传输模式设置"
      @click="emit('update:isOpen', !isOpen)"
    >
      <span class="trigger-label-group">
        <SlidersHorizontal :size="13" class="trigger-icon" />
        <span class="trigger-text">更多设置</span>
        <ChevronDown :size="13" class="chevron-icon" />
      </span>

      <span class="trigger-divider" aria-hidden="true"></span>

      <span
        class="trigger-summary"
        :class="{ 'is-muted': isOpen }"
        id="settings-summary"
      >
        <span class="summary-chip summary-endpoint">{{ endpointSummary }}</span>
        <span class="summary-chip summary-mode" :class="{ 'is-accent': isSyncMode }">
          {{ isSyncMode ? "同步请求" : "流式请求" }}
        </span>
      </span>
    </button>

    <div
      class="advanced-drawer"
      :class="{ 'is-open': isOpen }"
      id="advanced-panel"
      :aria-hidden="!isOpen"
    >
      <div class="advanced-drawer-inner">
        <div class="advanced-panel">
          <div class="advanced-grid">
            <div class="advanced-field advanced-field-endpoint">
              <div class="advanced-field-header">
                <label title="选择调用的 API 规范与端点路径格式">请求接口</label>
                <span class="field-hint">{{ formatHint }}</span>
              </div>
              <SegmentedControl
                class="endpoint-segmented"
                :model-value="apiFormat"
                :options="apiFormatOptions"
                :disabled="disabled"
                show-dividers
                stack-on-mobile
                @change="handleApiFormatChange"
              />
            </div>

            <div class="advanced-field advanced-field-mode">
              <div class="advanced-field-header">
                <label title="配置请求方式：流式传输或全量同步传输">请求模式</label>
                <span class="field-hint">
                  {{ isSyncMode ? "全量超时 240s" : "首包超时 90s" }}
                </span>
              </div>
              <SegmentedControl
                :model-value="streamMode"
                :options="streamModeOptions"
                :disabled="disabled"
                @change="handleStreamModeChange"
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<style lang="scss" scoped>
.advanced-settings {
  margin: 2px 0;
}

.advanced-trigger {
  width: calc(100% + 12px);
  margin: 0 -6px;
  padding: 0 6px;
  height: 27px;
  border-radius: var(--radius-sm);
  border: none;
  background: transparent;
  display: flex;
  align-items: center;
  gap: 10px;
  line-height: 1;
  font-family: inherit;
  font-size: 12px;
  font-weight: 500;
  color: var(--text-secondary);
  cursor: pointer;
  transition: background-color var(--transition-fast), color var(--transition-fast);

  :deep(svg) {
    display: block;
    flex-shrink: 0;
  }

  .trigger-label-group {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    flex-shrink: 0;

    .trigger-icon {
      color: var(--text-muted);
      transition: color var(--transition-fast);
    }

    .trigger-text {
      display: block;
      line-height: 1;
    }

    .chevron-icon {
      color: var(--text-muted);
      transition: transform var(--transition-normal), color var(--transition-fast);
    }
  }

  .trigger-divider {
    flex: 1;
    min-width: 16px;
    height: 1px;
    background: var(--border-subtle);
    opacity: 0.75;
    transition: opacity var(--transition-fast);
  }

  .trigger-summary {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    flex-shrink: 0;
    transition: opacity var(--transition-fast);

    &.is-muted {
      opacity: 0.55;
    }
  }

  .summary-chip {
    display: inline-flex;
    align-items: center;
    height: 21px;
    padding: 0 7px;
    border-radius: var(--radius-sm);
    background: var(--bg-control);
    color: var(--text-secondary);
    font-size: 11px;
    line-height: 1;
    white-space: nowrap;

    &.summary-endpoint {
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      letter-spacing: -0.01em;
    }

    &.summary-mode {
      font-weight: 500;

      &.is-accent {
        background: rgba(var(--accent-rgb), 0.12);
        color: var(--accent-text);
      }
    }
  }

  &:hover {
    background: var(--overlay-weak);
    color: var(--text-primary);

    .trigger-icon,
    .chevron-icon {
      color: var(--accent-icon);
    }

    .trigger-divider {
      opacity: 1;
    }
  }

  &.is-open {
    color: var(--text-primary);

    .trigger-icon {
      color: var(--accent-icon);
    }

    .chevron-icon {
      color: var(--accent-icon);
      transform: rotate(180deg);
    }
  }
}

.advanced-drawer {
  display: grid;
  grid-template-rows: 0fr;
  opacity: 0;
  visibility: hidden;
  margin-top: 0;
  transition:
    grid-template-rows 0.22s cubic-bezier(0.4, 0, 0.2, 1),
    opacity 0.18s ease,
    margin-top 0.22s cubic-bezier(0.4, 0, 0.2, 1),
    visibility 0s linear 0.22s;

  &.is-open {
    grid-template-rows: 1fr;
    opacity: 1;
    visibility: visible;
    margin-top: 6px;
    transition:
      grid-template-rows 0.22s cubic-bezier(0.4, 0, 0.2, 1),
      opacity 0.18s ease 0.04s,
      margin-top 0.22s cubic-bezier(0.4, 0, 0.2, 1),
      visibility 0s linear 0s;
  }

  .advanced-drawer-inner {
    overflow: hidden;
    min-height: 0;
  }
}

.advanced-panel {
  padding: 10px 12px;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  background: var(--bg-panel-strong);
}

.advanced-grid {
  display: flex;
  align-items: flex-start;
  gap: 10px;

  @media (max-width: 640px) {
    flex-direction: column;
  }
}

.advanced-field {
  display: flex;
  flex-direction: column;
  gap: 4px;

  &.advanced-field-endpoint {
    flex: 1;
    min-width: 0;
  }

  &.advanced-field-mode {
    flex: 0 0 197px;
    width: 197px;

    @media (max-width: 640px) {
      flex: 1 1 auto;
      width: 100%;
    }
  }

  .advanced-field-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }

  .field-hint {
    font-size: 11px;
    color: var(--text-muted);
    white-space: nowrap;
  }
}

.endpoint-segmented :deep(.segment) {
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-size: 11.5px;
  letter-spacing: -0.01em;
  padding: 0 6px;
}
</style>
