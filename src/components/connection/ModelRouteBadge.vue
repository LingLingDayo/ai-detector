<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref } from "vue";
import { AlertTriangle, CheckCircle2, HelpCircle } from "@lucide/vue";
import { getModelRoutingStatus } from "../../utils/modelRouting";

const props = defineProps<{
  requestedModel?: string;
  actualModel?: string;
}>();

const status = computed(() =>
  getModelRoutingStatus(props.requestedModel, props.actualModel)
);

const triggerRef = ref<HTMLElement | null>(null);
const tooltipRef = ref<HTMLElement | null>(null);
const isOpen = ref(false);
const tooltipStyle = ref<Record<string, string>>({});

const TOOLTIP_CLOSE_DELAY = 180;
let closeTimer: ReturnType<typeof setTimeout> | null = null;
let isPointerOverTrigger = false;
let isPointerOverTooltip = false;

const statusLabel = computed(() => {
  if (status.value === "match") return "模型路由一致";
  if (status.value === "mismatch") return "检测到模型映射";
  return "未返回实际模型";
});

const statusDescription = computed(() => {
  if (status.value === "match") {
    return "请求模型与实际响应模型一致。";
  }
  if (status.value === "mismatch") {
    return "上游可能配置了模型映射，实际响应模型与请求模型不一致。";
  }
  return "上游响应中未包含 model 字段，暂时无法核对真实路由。";
});

function updatePosition(): void {
  const trigger = triggerRef.value;
  if (!trigger) return;
  const rect = trigger.getBoundingClientRect();
  const tooltipWidth = 270;
  const tooltipHeight = tooltipRef.value?.offsetHeight || 128;
  // position: fixed 相对布局视口（不含滚动条）计算，优先取 clientWidth/clientHeight 避免滚动条导致偏移
  const viewportWidth = document.documentElement?.clientWidth || window.innerWidth;
  const viewportHeight = document.documentElement?.clientHeight || window.innerHeight;
  const showBelow = viewportHeight - rect.bottom > tooltipHeight + 16;
  const left = Math.max(
    8,
    Math.min(rect.left, viewportWidth - tooltipWidth - 8)
  );
  tooltipStyle.value = {
    left: `${left}px`,
    ...(showBelow
      ? { top: `${rect.bottom + 7}px`, bottom: "auto" }
      : { bottom: `${viewportHeight - rect.top + 7}px`, top: "auto" }),
  };
}

function addGlobalListeners(): void {
  window.addEventListener("scroll", updatePosition, true);
  window.addEventListener("resize", updatePosition);
}

function removeGlobalListeners(): void {
  window.removeEventListener("scroll", updatePosition, true);
  window.removeEventListener("resize", updatePosition);
}

function clearCloseTimer(): void {
  if (closeTimer !== null) {
    clearTimeout(closeTimer);
    closeTimer = null;
  }
}

function scheduleClose(): void {
  clearCloseTimer();
  closeTimer = setTimeout(() => {
    closeTimer = null;
    if (isPointerOverTrigger || isPointerOverTooltip) return;
    closeTooltip();
  }, TOOLTIP_CLOSE_DELAY);
}

function openTooltip(): void {
  clearCloseTimer();
  if (isOpen.value) return;
  isOpen.value = true;
  addGlobalListeners();
  nextTick(updatePosition);
}

function closeTooltip(): void {
  clearCloseTimer();
  if (!isOpen.value) return;
  isOpen.value = false;
  removeGlobalListeners();
}

function handleTriggerEnter(): void {
  isPointerOverTrigger = true;
  openTooltip();
}

function handleTriggerLeave(): void {
  isPointerOverTrigger = false;
  scheduleClose();
}

function handleTooltipEnter(): void {
  isPointerOverTooltip = true;
  clearCloseTimer();
}

function handleTooltipLeave(): void {
  isPointerOverTooltip = false;
  scheduleClose();
}

onBeforeUnmount(() => {
  clearCloseTimer();
  removeGlobalListeners();
});
</script>

<template>
  <span
    ref="triggerRef"
    class="route-badge"
    :class="`is-${status}`"
    tabindex="0"
    :aria-label="statusLabel"
    @mouseenter="handleTriggerEnter"
    @mouseleave="handleTriggerLeave"
    @focus="openTooltip"
    @blur="scheduleClose"
  >
    <CheckCircle2 v-if="status === 'match'" :size="13" />
    <AlertTriangle v-else-if="status === 'mismatch'" :size="13" />
    <HelpCircle v-else :size="13" />

    <Teleport to="body">
      <Transition name="route-tooltip-fade">
        <div
          v-if="isOpen"
          ref="tooltipRef"
          class="route-tooltip"
          :style="tooltipStyle"
          role="tooltip"
          @mouseenter="handleTooltipEnter"
          @mouseleave="handleTooltipLeave"
        >
          <div class="route-tooltip-title" :class="`is-${status}`">
            {{ statusLabel }}
          </div>
          <div class="route-tooltip-row">
            <span>请求模型</span>
            <code>{{ requestedModel || "—" }}</code>
          </div>
          <div class="route-tooltip-row">
            <span>实际响应</span>
            <code>{{ actualModel || "上游未返回" }}</code>
          </div>
          <p class="route-tooltip-desc">{{ statusDescription }}</p>
        </div>
      </Transition>
    </Teleport>
  </span>
</template>

<style lang="scss" scoped>
.route-badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 18px;
  height: 18px;
  flex-shrink: 0;
  cursor: help;
  outline: none;
  transition: filter var(--transition-fast);

  &.is-match {
    color: var(--success-text);
  }

  &.is-mismatch {
    color: var(--warning-text);
  }

  &.is-unknown {
    color: var(--text-secondary);
  }

  &:hover,
  &:focus-visible {
    filter: brightness(1.2);
  }
}
</style>

<style lang="scss">
.route-tooltip {
  position: fixed;
  z-index: 10020;
  width: 270px;
  padding: 10px 12px;
  background: var(--bg-popover);
  border: 1px solid rgba(var(--accent-rgb), 0.32);
  border-radius: 8px;
  box-shadow: var(--shadow-popover);
  backdrop-filter: blur(12px);
  -webkit-backdrop-filter: blur(12px);
  pointer-events: auto;
  user-select: text;

  .route-tooltip-title {
    font-size: 12px;
    font-weight: 700;
    margin-bottom: 7px;

    &.is-match {
      color: var(--success-text);
    }

    &.is-mismatch {
      color: var(--warning-text);
    }

    &.is-unknown {
      color: var(--text-soft);
    }
  }

  .route-tooltip-row {
    display: flex;
    align-items: flex-start;
    gap: 8px;
    margin-top: 5px;
    font-size: 11px;

    span {
      flex: 0 0 54px;
      color: var(--text-muted);
    }

    code {
      flex: 1;
      color: var(--text-body);
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      font-size: 11px;
      line-height: 1.4;
      word-break: break-all;
      background: var(--overlay-weak);
      border: 1px solid var(--overlay-soft);
      border-radius: 4px;
      padding: 1px 5px;
    }
  }

  .route-tooltip-desc {
    margin-top: 8px;
    padding-top: 7px;
    border-top: 1px solid var(--overlay-medium);
    color: var(--text-secondary);
    font-size: 11px;
    line-height: 1.5;
  }
}

.route-tooltip-fade-enter-active,
.route-tooltip-fade-leave-active {
  transition: opacity 0.13s ease, transform 0.13s ease;
}

.route-tooltip-fade-enter-from,
.route-tooltip-fade-leave-to {
  opacity: 0;
  transform: translateY(-3px) scale(0.98);
}
</style>
