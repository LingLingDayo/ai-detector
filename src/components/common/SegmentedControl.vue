<script setup lang="ts">
import type { Component } from "vue";

export interface SegmentedOption {
  value: string;
  label: string;
  icon?: Component;
  title?: string;
  disabled?: boolean;
  indicator?: boolean;
  indicatorTitle?: string;
}

const props = withDefaults(
  defineProps<{
    modelValue: string;
    options: SegmentedOption[];
    disabled?: boolean;
    showDividers?: boolean;
    size?: "sm" | "md";
    inline?: boolean;
    stackOnMobile?: boolean;
    role?: "group" | "tablist";
  }>(),
  {
    disabled: false,
    showDividers: false,
    size: "md",
    inline: false,
    stackOnMobile: false,
    role: "group",
  }
);

const emit = defineEmits<{
  (e: "update:modelValue", value: string): void;
  (e: "change", value: string): void;
}>();

function isDividerHidden(index: number): boolean {
  const prev = props.options[index - 1];
  const curr = props.options[index];
  return prev?.value === props.modelValue || curr?.value === props.modelValue;
}

function handleSelect(option: SegmentedOption): void {
  if (props.disabled || option.disabled || option.value === props.modelValue) return;
  emit("update:modelValue", option.value);
  emit("change", option.value);
}
</script>

<template>
  <div
    class="segmented-control"
    :class="[
      `size-${size}`,
      {
        'is-inline': inline,
        'show-dividers': showDividers,
        'stack-on-mobile': stackOnMobile,
      },
    ]"
    :role="role"
  >
    <template
      v-for="(option, index) in options"
      :key="option.value"
    >
      <span
        v-if="showDividers && index > 0"
        class="segment-divider"
        :class="{ 'is-hidden': isDividerHidden(index) }"
        aria-hidden="true"
      ></span>
      <button
        type="button"
        class="segment"
        :class="{ active: option.value === modelValue }"
        :disabled="disabled || option.disabled"
        :role="role === 'tablist' ? 'tab' : undefined"
        :aria-selected="role === 'tablist' ? option.value === modelValue : undefined"
        :aria-pressed="role === 'group' ? option.value === modelValue : undefined"
        :title="option.title"
        @click="handleSelect(option)"
      >
        <component
          :is="option.icon"
          v-if="option.icon"
          class="segment-icon"
          :size="size === 'sm' ? 12 : 13"
        />
        <span class="segment-label">{{ option.label }}</span>
        <span
          v-if="option.indicator"
          class="segment-indicator"
          :title="option.indicatorTitle"
        ></span>
      </button>
    </template>
  </div>
</template>

<style lang="scss" scoped>
.segmented-control {
  display: flex;
  align-items: stretch;
  width: 100%;
  height: 32px;
  gap: 2px;
  padding: 2px;
  background: var(--bg-segmented);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  box-shadow: var(--shadow-segmented);

  &.is-inline {
    width: auto;
    flex-shrink: 0;
  }

  .segment {
    flex: 1;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 5px;
    padding: 0 8px;
    border: 1px solid transparent;
    border-radius: calc(var(--radius-sm) - 2px);
    background: transparent;
    color: var(--text-secondary);
    font-family: inherit;
    font-size: 12px;
    font-weight: 500;
    line-height: 1.25;
    white-space: nowrap;
    cursor: pointer;
    transition: all var(--transition-fast);

    .segment-icon {
      display: block;
      flex-shrink: 0;
    }

    .segment-label {
      display: inline-flex;
      align-items: center;
    }

    .segment-indicator {
      width: 6px;
      height: 6px;
      border-radius: 50%;
      background-color: var(--accent-primary, #6366f1);
      box-shadow: 0 0 8px rgba(var(--accent-rgb), 0.85);
      animation: segment-pulse 1.4s infinite ease-in-out;
      flex-shrink: 0;
    }

    &:hover:not(:disabled):not(.active) {
      color: var(--text-primary);
      background: var(--bg-segment-hover);
    }

    &.active {
      background: var(--bg-segment-active);
      border-color: var(--border-segment-active);
      color: var(--text-segment-active);
      font-weight: 600;
      box-shadow: var(--shadow-segment-active);
    }

    &:disabled {
      opacity: 0.45;
      cursor: not-allowed;
    }
  }

  .segment-divider {
    flex: 0 0 1px;
    width: 1px;
    height: 12px;
    align-self: center;
    border-radius: 1px;
    background: var(--segmented-divider);
    pointer-events: none;
    transition: opacity var(--transition-fast);

    &.is-hidden {
      opacity: 0;
    }
  }

  .segment:hover:not(:disabled) + .segment-divider,
  .segment-divider:has(+ .segment:hover:not(:disabled)) {
    opacity: 0;
  }

  &.size-sm {
    .segment {
      gap: 4px;
      font-size: 11px;
      line-height: 1;
    }
  }

  &.stack-on-mobile {
    @media (max-width: 640px) {
      flex-direction: column;
      align-items: stretch;
      height: auto;

      .segment {
        flex: 0 0 auto;
        width: 100%;
        min-height: 26px;
      }

      .segment-divider {
        display: none;
      }
    }
  }
}

@keyframes segment-pulse {
  0%,
  100% {
    transform: scale(0.9);
    opacity: 0.7;
    box-shadow: 0 0 4px rgba(var(--accent-rgb), 0.6);
  }
  50% {
    transform: scale(1.35);
    opacity: 1;
    box-shadow: 0 0 10px rgba(var(--accent-rgb), 1);
  }
}
</style>
