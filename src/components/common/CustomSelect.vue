<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted, nextTick } from "vue";
import { ChevronDown, Check } from "@lucide/vue";

export interface SelectOption {
  value: string;
  label: string;
  description?: string;
  badge?: string;
  icon?: string;
}

const props = withDefaults(
  defineProps<{
    modelValue: string;
    options: SelectOption[];
    placeholder?: string;
    disabled?: boolean;
    id?: string;
    name?: string;
    descriptionMode?: "inline" | "tooltip";
  }>(),
  {
    placeholder: "请选择...",
    disabled: false,
    id: undefined,
    name: undefined,
    descriptionMode: "inline",
  }
);

const emit = defineEmits<{
  (e: "update:modelValue", value: string): void;
  (e: "change", value: string): void;
}>();

const selectWrapperRef = ref<HTMLDivElement | null>(null);
const dropdownListRef = ref<HTMLUListElement | null>(null);
const tooltipRef = ref<HTMLDivElement | null>(null);
const isOpen = ref(false);
const placement = ref<"bottom" | "top">("bottom");
const highlightedIndex = ref(-1);
const tooltipIndex = ref(-1);
const tooltipSide = ref<"left" | "right">("left");
const tooltipStyle = ref<Record<string, string>>({});

const TOOLTIP_GAP = 8;
const TOOLTIP_MARGIN = 8;
const TOOLTIP_MAX_WIDTH = 280;
let tooltipAnchorEl: HTMLElement | null = null;
let hasTooltipListeners = false;

const selectedOption = computed(() => {
  return props.options.find((opt) => opt.value === props.modelValue);
});

const triggerTitle = computed(() => {
  if (!selectedOption.value) return props.placeholder;
  if (!selectedOption.value.description) return selectedOption.value.label;
  return props.descriptionMode === "tooltip"
    ? `${selectedOption.value.label}：${selectedOption.value.description}`
    : `${selectedOption.value.label} - ${selectedOption.value.description}`;
});

const activeTooltipOption = computed(() => {
  if (props.descriptionMode !== "tooltip" || !isOpen.value || tooltipIndex.value < 0) {
    return null;
  }
  const option = props.options[tooltipIndex.value];
  return option?.description ? option : null;
});

function updateTooltipPosition(): void {
  if (!tooltipAnchorEl || !isOpen.value || !activeTooltipOption.value) return;
  const optionRect = tooltipAnchorEl.getBoundingClientRect();
  const dropdownEl = dropdownListRef.value?.parentElement;
  const horizontalRect = dropdownEl ? dropdownEl.getBoundingClientRect() : optionRect;
  // position: fixed 的 right 相对布局视口（不含滚动条）计算，需优先取 clientWidth 避免滚动条出现后间距被拉大
  const viewportWidth = document.documentElement?.clientWidth || window.innerWidth;
  const viewportHeight = document.documentElement?.clientHeight || window.innerHeight;
  const spaceLeft = horizontalRect.left - TOOLTIP_MARGIN - TOOLTIP_GAP;
  const spaceRight = viewportWidth - horizontalRect.right - TOOLTIP_MARGIN - TOOLTIP_GAP;
  const placeLeft = spaceLeft >= spaceRight;
  const availableWidth = Math.max(120, Math.min(TOOLTIP_MAX_WIDTH, placeLeft ? spaceLeft : spaceRight));
  const tooltipHeight = tooltipRef.value?.offsetHeight || 30;
  const top = Math.max(
    TOOLTIP_MARGIN,
    Math.min(
      optionRect.top + (optionRect.height - tooltipHeight) / 2,
      viewportHeight - tooltipHeight - TOOLTIP_MARGIN
    )
  );

  tooltipSide.value = placeLeft ? "left" : "right";
  tooltipStyle.value = {
    top: `${top}px`,
    maxWidth: `${availableWidth}px`,
    ...(placeLeft
      ? { right: `${viewportWidth - horizontalRect.left + TOOLTIP_GAP}px`, left: "auto" }
      : { left: `${horizontalRect.right + TOOLTIP_GAP}px`, right: "auto" }),
  };
}

function addTooltipListeners(): void {
  if (hasTooltipListeners) return;
  hasTooltipListeners = true;
  window.addEventListener("scroll", updateTooltipPosition, true);
  window.addEventListener("resize", updateTooltipPosition);
}

function removeTooltipListeners(): void {
  if (!hasTooltipListeners) return;
  hasTooltipListeners = false;
  window.removeEventListener("scroll", updateTooltipPosition, true);
  window.removeEventListener("resize", updateTooltipPosition);
}

function showOptionTooltip(index: number, el: HTMLElement | null): void {
  if (props.descriptionMode !== "tooltip" || !isOpen.value) return;
  const option = props.options[index];
  if (!option?.description || !el) {
    hideOptionTooltip();
    return;
  }
  tooltipAnchorEl = el;
  tooltipIndex.value = index;
  addTooltipListeners();
  updateTooltipPosition();
  nextTick(updateTooltipPosition);
}

function hideOptionTooltip(): void {
  tooltipIndex.value = -1;
  tooltipAnchorEl = null;
  removeTooltipListeners();
}

function handleOptionMouseEnter(index: number, event: MouseEvent): void {
  highlightedIndex.value = index;
  showOptionTooltip(index, event.currentTarget as HTMLElement | null);
}

function handleOptionMouseLeave(index: number): void {
  if (tooltipIndex.value === index) {
    hideOptionTooltip();
  }
}

function calculatePlacement(): void {
  if (!selectWrapperRef.value) return;
  const rect = selectWrapperRef.value.getBoundingClientRect();
  const viewportHeight = document.documentElement?.clientHeight || window.innerHeight;
  const spaceBelow = viewportHeight - rect.bottom;
  const spaceAbove = rect.top;

  // 如果下方空间不足 230px 且上方空间更大，则向上弹出
  if (spaceBelow < 230 && spaceAbove > spaceBelow) {
    placement.value = "top";
  } else {
    placement.value = "bottom";
  }
}

function toggleDropdown(): void {
  if (props.disabled) return;
  if (isOpen.value) {
    closeDropdown();
  } else {
    openDropdown();
  }
}

function openDropdown(): void {
  if (props.disabled) return;
  calculatePlacement();
  isOpen.value = true;
  const currentIdx = props.options.findIndex((opt) => opt.value === props.modelValue);
  highlightedIndex.value = currentIdx >= 0 ? currentIdx : 0;
  nextTick(() => {
    scrollToHighlighted();
  });
}

function closeDropdown(): void {
  isOpen.value = false;
  highlightedIndex.value = -1;
  hideOptionTooltip();
}

function selectOption(option: SelectOption): void {
  emit("update:modelValue", option.value);
  emit("change", option.value);
  closeDropdown();
}

function scrollToHighlighted(): void {
  if (!dropdownListRef.value) return;
  const items = dropdownListRef.value.querySelectorAll<HTMLElement>(".custom-select-option");
  if (items[highlightedIndex.value]) {
    items[highlightedIndex.value].scrollIntoView({ block: "nearest" });
  }
}

function handleKeydown(e: KeyboardEvent): void {
  if (props.disabled) return;

  if (!isOpen.value) {
    if (e.key === "Enter" || e.key === " " || e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      openDropdown();
    }
    return;
  }

  if (e.key === "Escape") {
    e.preventDefault();
    closeDropdown();
  } else if (e.key === "ArrowDown") {
    e.preventDefault();
    if (highlightedIndex.value < props.options.length - 1) {
      highlightedIndex.value++;
      scrollToHighlighted();
      if (props.descriptionMode === "tooltip") {
        const items = dropdownListRef.value?.querySelectorAll<HTMLElement>(".custom-select-option");
        showOptionTooltip(highlightedIndex.value, items?.[highlightedIndex.value] ?? null);
      }
    }
  } else if (e.key === "ArrowUp") {
    e.preventDefault();
    if (highlightedIndex.value > 0) {
      highlightedIndex.value--;
      scrollToHighlighted();
      if (props.descriptionMode === "tooltip") {
        const items = dropdownListRef.value?.querySelectorAll<HTMLElement>(".custom-select-option");
        showOptionTooltip(highlightedIndex.value, items?.[highlightedIndex.value] ?? null);
      }
    }
  } else if (e.key === "Enter" || e.key === " ") {
    e.preventDefault();
    if (highlightedIndex.value >= 0 && highlightedIndex.value < props.options.length) {
      selectOption(props.options[highlightedIndex.value]);
    }
  } else if (e.key === "Tab") {
    closeDropdown();
  }
}

function handleDocumentClick(e: MouseEvent): void {
  if (selectWrapperRef.value && !selectWrapperRef.value.contains(e.target as Node)) {
    closeDropdown();
  }
}

onMounted(() => {
  document.addEventListener("click", handleDocumentClick);
});

onUnmounted(() => {
  document.removeEventListener("click", handleDocumentClick);
  hideOptionTooltip();
});
</script>

<template>
  <div
    ref="selectWrapperRef"
    class="custom-select-wrapper"
    :class="{
      'is-open': isOpen,
      'is-disabled': disabled,
      'placement-top': placement === 'top',
      'placement-bottom': placement === 'bottom',
    }"
    :id="id"
    tabindex="0"
    role="combobox"
    :aria-expanded="isOpen"
    aria-haspopup="listbox"
    @keydown="handleKeydown"
  >
    <!-- 下拉选择触发区域 -->
    <div
      class="custom-select-trigger"
      :class="{ 'has-value': !!selectedOption }"
      :title="triggerTitle"
      @click="toggleDropdown"
    >
      <div class="trigger-content">
        <template v-if="selectedOption">
          <span class="option-label">{{ selectedOption.label }}</span>
          <span
            v-if="descriptionMode === 'inline' && selectedOption.description"
            class="option-desc"
          >
            - {{ selectedOption.description }}
          </span>
          <span v-if="selectedOption.badge" class="option-badge">
            {{ selectedOption.badge }}
          </span>
        </template>
        <span v-else class="placeholder-text">{{ placeholder }}</span>
      </div>

      <ChevronDown
        class="chevron-arrow"
        :size="14"
      />
    </div>

    <!-- 下拉选项菜单 -->
    <Transition name="dropdown-fade">
      <div
        v-if="isOpen"
        class="custom-select-dropdown"
        :class="`is-${placement}`"
      >
        <ul
          ref="dropdownListRef"
          class="custom-select-options-list"
          role="listbox"
        >
          <li
            v-for="(option, index) in options"
            :key="option.value"
            class="custom-select-option"
            :class="{
              'is-selected': option.value === modelValue,
              'is-highlighted': index === highlightedIndex,
            }"
            role="option"
            :aria-selected="option.value === modelValue"
            @click.stop="selectOption(option)"
            @mouseenter="handleOptionMouseEnter(index, $event)"
            @mouseleave="handleOptionMouseLeave(index)"
          >
            <div class="option-main-group">
              <span class="option-text-label">{{ option.label }}</span>
              <span
                v-if="descriptionMode === 'inline' && option.description"
                class="option-text-desc"
              >
                - {{ option.description }}
              </span>
              <span v-if="option.badge" class="option-badge-tag">
                {{ option.badge }}
              </span>
            </div>

            <!-- 选中对勾标记 -->
            <Check
              v-if="option.value === modelValue"
              class="check-icon"
              :size="14"
              :stroke-width="2.5"
            />
          </li>
        </ul>
      </div>
    </Transition>

    <Teleport to="body">
      <Transition name="option-tooltip-fade">
        <div
          v-if="activeTooltipOption"
          ref="tooltipRef"
          class="custom-select-option-tooltip"
          :class="`is-${tooltipSide}`"
          :style="tooltipStyle"
          role="tooltip"
        >
          {{ activeTooltipOption.description }}
        </div>
      </Transition>
    </Teleport>
  </div>
</template>

<style lang="scss" scoped>
.custom-select-wrapper {
  position: relative;
  width: 100%;
  user-select: none;
  outline: none;

  &.is-open {
    z-index: 100;
  }

  &.is-disabled {
    opacity: 0.5;
    cursor: not-allowed;
    pointer-events: none;
  }
}

.custom-select-trigger {
  width: 100%;
  height: 32px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 0 10px;
  background: var(--bg-input);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  color: var(--text-primary);
  font-size: 13px;
  font-family: inherit;
  cursor: pointer;
  transition: all var(--transition-fast);

  &:hover {
    border-color: rgba(var(--accent-rgb), 0.4);
    background: var(--bg-input);
  }

  .is-open &,
  .custom-select-wrapper:focus & {
    border-color: var(--accent-primary);
    box-shadow: 0 0 0 2px var(--border-glow);
    background: var(--bg-input);
  }
}

.trigger-content {
  display: flex;
  align-items: center;
  gap: 6px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  flex: 1;

  .option-label {
    font-weight: 500;
    color: var(--text-primary);
  }

  .option-desc {
    font-size: 12px;
    color: var(--text-muted);
    font-weight: 400;
  }

  .option-badge {
    display: inline-flex;
    align-items: center;
    padding: 0 6px;
    height: 16px;
    font-size: 11px;
    font-weight: 500;
    border-radius: 4px;
    background: rgba(var(--accent-rgb), 0.15);
    color: var(--accent-icon);
    border: 1px solid rgba(var(--accent-rgb), 0.25);
    margin-left: 2px;
  }

  .placeholder-text {
    color: var(--text-placeholder);
  }
}

.chevron-arrow {
  color: var(--text-muted);
  flex-shrink: 0;
  transition: transform var(--transition-fast), color var(--transition-fast);

  .is-open & {
    transform: rotate(180deg);
    color: var(--accent-primary);
  }
}

/* 浮动下拉菜单面板 */
.custom-select-dropdown {
  position: absolute;
  left: 0;
  right: 0;
  background: var(--bg-popover);
  border: 1px solid rgba(var(--accent-rgb), 0.35);
  border-radius: var(--radius-sm);
  box-shadow: var(--shadow-popover);
  backdrop-filter: blur(16px);
  -webkit-backdrop-filter: blur(16px);
  z-index: 1050;
  overflow: hidden;

  &.is-bottom {
    top: calc(100% + 4px);
  }

  &.is-top {
    bottom: calc(100% + 4px);
  }
}

.custom-select-options-list {
  list-style: none;
  margin: 0;
  padding: 4px;
  max-height: 220px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 2px;

  &::-webkit-scrollbar {
    width: 4px;
  }
  &::-webkit-scrollbar-thumb {
    background: var(--scrollbar-thumb);
    border-radius: 4px;
  }
}

.custom-select-option {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 6px 9px;
  border-radius: var(--radius-sm);
  font-size: 13px;
  color: var(--text-secondary);
  cursor: pointer;
  transition: background var(--transition-fast), color var(--transition-fast);

  &.is-highlighted {
    background: rgba(var(--accent-rgb), 0.1);
    color: var(--text-primary);
  }

  &.is-selected {
    background: rgba(var(--accent-rgb), 0.16);
    color: var(--accent-text);
    font-weight: 500;

    .option-text-label {
      color: var(--accent-text);
    }
  }

  .option-main-group {
    display: flex;
    align-items: center;
    gap: 6px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    flex: 1;
  }

  .option-text-label {
    font-weight: 500;
    color: var(--text-primary);
  }

  .option-text-desc {
    font-size: 12px;
    color: var(--text-muted);
  }

  .option-badge-tag {
    display: inline-flex;
    align-items: center;
    padding: 0 5px;
    height: 15px;
    font-size: 10px;
    font-weight: 500;
    border-radius: 3px;
    background: rgba(var(--accent-rgb), 0.12);
    color: var(--accent-icon);
    border: 1px solid rgba(var(--accent-rgb), 0.2);
  }

  .check-icon {
    color: var(--accent-icon);
    flex-shrink: 0;
  }
}

/* 动效 */
.dropdown-fade-enter-active,
.dropdown-fade-leave-active {
  transition: opacity 0.15s cubic-bezier(0.16, 1, 0.3, 1), transform 0.15s cubic-bezier(0.16, 1, 0.3, 1);
}

.dropdown-fade-enter-from,
.dropdown-fade-leave-to {
  opacity: 0;
  transform: translateY(-4px) scale(0.98);
}
</style>

<style lang="scss">
.custom-select-option-tooltip {
  position: fixed;
  z-index: 10020;
  width: max-content;
  padding: 6px 10px;
  background: var(--bg-popover);
  border: 1px solid rgba(var(--accent-rgb), 0.32);
  border-radius: var(--radius-sm);
  box-shadow: var(--shadow-popover);
  backdrop-filter: blur(12px);
  -webkit-backdrop-filter: blur(12px);
  color: var(--text-body);
  font-size: 12px;
  line-height: 1.45;
  white-space: normal;
  word-break: break-word;
  pointer-events: none;
}

.option-tooltip-fade-enter-active,
.option-tooltip-fade-leave-active {
  transition: opacity 0.13s ease, transform 0.13s ease;
}

.option-tooltip-fade-enter-from,
.option-tooltip-fade-leave-to {
  opacity: 0;

  &.is-left {
    transform: translateX(4px);
  }

  &.is-right {
    transform: translateX(-4px);
  }
}
</style>
