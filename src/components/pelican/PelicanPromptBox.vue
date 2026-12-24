<script setup lang="ts">
import { ref, computed, nextTick, watch, onMounted, onUnmounted, type ComponentPublicInstance } from "vue";
import { Terminal, RotateCcw, Check, SquarePen, Copy, Sparkles, Pencil, Trash2 } from "@lucide/vue";
import { useClipboard } from "../../composables/useClipboard";
import { useConfirm } from "../../composables/useConfirm";
import { DEFAULT_PELICAN_PROMPT } from "../../stores/pelicanTest";
import {
  PELICAN_PRESETS,
  type PelicanPreset,
  type PelicanCustomPreset,
} from "../../data/pelicanPresets";

const props = withDefaults(
  defineProps<{
    prompt?: string;
    customPresets?: PelicanCustomPreset[];
    isRunning?: boolean;
  }>(),
  {
    prompt: DEFAULT_PELICAN_PROMPT,
    customPresets: () => [],
    isRunning: false,
  }
);

const emit = defineEmits<{
  (e: "update:prompt", value: string): void;
  (e: "rename-custom-preset", id: string, name: string): void;
  (e: "delete-custom-preset", id: string): void;
}>();

const { copied: promptCopied, copy: copyPrompt } = useClipboard();
const { confirm } = useConfirm();

const isEditingPrompt = ref(false);
const editingPrompt = ref("");
const promptTextareaRef = ref<HTMLTextAreaElement | null>(null);
const promptActionsRef = ref<HTMLDivElement | null>(null);

const presetWrapperRef = ref<HTMLDivElement | null>(null);
const presetDropdownRef = ref<HTMLDivElement | null>(null);
const isPresetDropdownOpen = ref(false);
const isPresetDropdownDropUp = ref(false);
const presetDropdownStyle = ref<Record<string, string>>({});

const renamingPresetId = ref<string | null>(null);
const renamingPresetName = ref("");
const renameInputRef = ref<HTMLInputElement | null>(null);
const isConfirmingDelete = ref(false);

const PRESET_DROPDOWN_ESTIMATED_HEIGHT = 172;

const currentPrompt = computed(() => props.prompt || DEFAULT_PELICAN_PROMPT);

function setRenameInputRef(el: Element | ComponentPublicInstance | null): void {
  renameInputRef.value = el instanceof HTMLInputElement ? el : null;
}

function handleCopyPrompt(): void {
  copyPrompt(currentPrompt.value);
}

function startEditing(): void {
  if (props.isRunning) return;
  editingPrompt.value = currentPrompt.value;
  isEditingPrompt.value = true;
  nextTick(() => {
    promptTextareaRef.value?.focus();
    promptTextareaRef.value?.select();
  });
}

function cancelEditing(): void {
  isEditingPrompt.value = false;
}

function savePrompt(): void {
  const trimmed = editingPrompt.value.trim();
  const nextVal = trimmed || DEFAULT_PELICAN_PROMPT;
  emit("update:prompt", nextVal);
  isEditingPrompt.value = false;
}

function handleTextareaKeydown(e: KeyboardEvent): void {
  if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
    e.preventDefault();
    e.stopPropagation();
    savePrompt();
  }
}

function handleResetToDefault(): void {
  editingPrompt.value = DEFAULT_PELICAN_PROMPT;
}

function updatePresetDropdownPosition(): void {
  const anchor = presetWrapperRef.value;
  if (!anchor) return;
  const rect = anchor.getBoundingClientRect();
  // position: fixed 的 right/bottom 相对布局视口（不含滚动条）计算，优先取 clientWidth/clientHeight 避免滚动条导致偏移
  const viewportWidth = document.documentElement?.clientWidth || window.innerWidth;
  const viewportHeight = document.documentElement?.clientHeight || window.innerHeight;
  const menuHeight = presetDropdownRef.value?.offsetHeight || PRESET_DROPDOWN_ESTIMATED_HEIGHT;
  const spaceBelow = viewportHeight - rect.bottom;
  const spaceAbove = rect.top;
  const dropUp = spaceBelow < menuHeight + 8 && spaceAbove > spaceBelow;

  isPresetDropdownDropUp.value = dropUp;
  presetDropdownStyle.value = {
    right: `${Math.max(8, viewportWidth - rect.right)}px`,
    ...(dropUp
      ? { bottom: `${viewportHeight - rect.top + 4}px`, top: "auto" }
      : { top: `${rect.bottom + 4}px`, bottom: "auto" }),
  };
}

function handleViewportChange(e?: Event): void {
  if (!isPresetDropdownOpen.value) return;
  if (e?.target instanceof Node && presetDropdownRef.value?.contains(e.target)) {
    return;
  }
  updatePresetDropdownPosition();
}

function togglePresetDropdown(): void {
  if (props.isRunning) return;
  if (isPresetDropdownOpen.value) {
    closePresetDropdown();
    return;
  }
  updatePresetDropdownPosition();
  isPresetDropdownOpen.value = true;
  nextTick(() => {
    if (isPresetDropdownOpen.value) {
      updatePresetDropdownPosition();
    }
  });
}

function closePresetDropdown(): void {
  if (renamingPresetId.value) {
    confirmRenameCustomPreset();
  }
  isPresetDropdownOpen.value = false;
}

function handleSelectPreset(preset: PelicanPreset): void {
  if (props.isRunning) return;
  if (renamingPresetId.value) {
    confirmRenameCustomPreset();
  }
  if (isEditingPrompt.value) {
    editingPrompt.value = preset.prompt;
  }
  emit("update:prompt", preset.prompt);
  closePresetDropdown();
}

function handleSelectCustomPreset(preset: PelicanCustomPreset): void {
  if (props.isRunning || renamingPresetId.value === preset.id) return;
  if (renamingPresetId.value) {
    confirmRenameCustomPreset();
  }
  if (isEditingPrompt.value) {
    editingPrompt.value = preset.prompt;
  }
  emit("update:prompt", preset.prompt);
  closePresetDropdown();
}

function startRenameCustomPreset(preset: PelicanCustomPreset): void {
  if (props.isRunning) return;
  renamingPresetId.value = preset.id;
  renamingPresetName.value = preset.name;
  nextTick(() => {
    renameInputRef.value?.focus();
    renameInputRef.value?.select();
  });
}

function confirmRenameCustomPreset(): void {
  const targetId = renamingPresetId.value;
  if (!targetId) return;
  const target = props.customPresets.find((item) => item.id === targetId);
  const trimmed = renamingPresetName.value.trim();
  if (target && trimmed && trimmed !== target.name) {
    emit("rename-custom-preset", targetId, trimmed);
  }
  renamingPresetId.value = null;
  renamingPresetName.value = "";
}

function cancelRenameCustomPreset(): void {
  renamingPresetId.value = null;
  renamingPresetName.value = "";
}

function handleRenameEnter(e: KeyboardEvent): void {
  if (e.isComposing) return;
  e.preventDefault();
  e.stopPropagation();
  confirmRenameCustomPreset();
}

function handleRenameBlur(): void {
  if (!renamingPresetId.value) return;
  confirmRenameCustomPreset();
}

async function handleDeleteCustomPreset(preset: PelicanCustomPreset): Promise<void> {
  if (props.isRunning) return;
  if (renamingPresetId.value) {
    confirmRenameCustomPreset();
  }
  isConfirmingDelete.value = true;
  try {
    const confirmed = await confirm({
      type: "danger",
      styleVariant: "spotlight",
      title: "确认删除自定义预设？",
      highlightTag: preset.name,
      message: "删除后该自定义提示词将从预设列表中移除，无法恢复。",
      confirmText: "确认删除",
      cancelText: "取消",
    });
    if (confirmed) {
      emit("delete-custom-preset", preset.id);
      nextTick(() => {
        if (isPresetDropdownOpen.value) {
          updatePresetDropdownPosition();
        }
      });
    }
  } finally {
    isConfirmingDelete.value = false;
  }
}

function handleDocumentClick(e: MouseEvent): void {
  if (!isPresetDropdownOpen.value || isConfirmingDelete.value) return;
  const target = e.target as Node | null;
  if (!target) return;
  if (presetWrapperRef.value?.contains(target)) return;
  if (presetDropdownRef.value?.contains(target)) return;
  closePresetDropdown();
}

function handleDocumentPointerDown(e: PointerEvent): void {
  if (!isEditingPrompt.value) return;
  const target = e.target as Node | null;
  if (!target) return;
  if (promptTextareaRef.value?.contains(target)) return;
  if (promptActionsRef.value?.contains(target)) return;
  savePrompt();
}

function handleDocumentKeydown(e: KeyboardEvent): void {
  if (isConfirmingDelete.value) return;
  if (e.key === "Escape" && isPresetDropdownOpen.value) {
    if (renamingPresetId.value) {
      cancelRenameCustomPreset();
      return;
    }
    closePresetDropdown();
    return;
  }
  if (isEditingPrompt.value && e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
    e.preventDefault();
    savePrompt();
  }
}

onMounted(() => {
  document.addEventListener("click", handleDocumentClick);
  document.addEventListener("pointerdown", handleDocumentPointerDown, true);
  document.addEventListener("keydown", handleDocumentKeydown);
  window.addEventListener("resize", handleViewportChange);
  window.addEventListener("scroll", handleViewportChange, true);
});

onUnmounted(() => {
  document.removeEventListener("click", handleDocumentClick);
  document.removeEventListener("pointerdown", handleDocumentPointerDown, true);
  document.removeEventListener("keydown", handleDocumentKeydown);
  window.removeEventListener("resize", handleViewportChange);
  window.removeEventListener("scroll", handleViewportChange, true);
});

watch(
  () => props.isRunning,
  (running) => {
    if (running) {
      if (isEditingPrompt.value) {
        isEditingPrompt.value = false;
      }
      if (isPresetDropdownOpen.value) {
        isPresetDropdownOpen.value = false;
      }
      if (renamingPresetId.value) {
        renamingPresetId.value = null;
        renamingPresetName.value = "";
      }
    }
  }
);
</script>

<template>
  <div class="prompt-box" :class="{ 'is-editing': isEditingPrompt }">
    <div class="prompt-header">
      <span class="prompt-label">
        <Terminal :size="13" />
        <span>测试提示词</span>
      </span>

      <div ref="promptActionsRef" class="prompt-actions">
        <template v-if="isEditingPrompt">
          <button
            v-if="editingPrompt !== DEFAULT_PELICAN_PROMPT"
            type="button"
            class="btn-prompt-action reset"
            title="恢复为默认提示词"
            @click="handleResetToDefault"
          >
            <RotateCcw :size="12" />
            <span>恢复默认</span>
          </button>
          <button
            type="button"
            class="btn-prompt-action cancel"
            title="取消编辑"
            @click="cancelEditing"
          >
            <span>取消</span>
          </button>
          <button
            type="button"
            class="btn-prompt-action save"
            title="保存提示词 (Ctrl+Enter)"
            @click="savePrompt"
          >
            <Check :size="12" :stroke-width="2.5" />
            <span>保存</span>
          </button>
        </template>

        <template v-else>
          <!-- 预设选择下拉按钮 -->
          <div ref="presetWrapperRef" class="preset-wrapper">
            <button
              type="button"
              class="btn-prompt-action preset"
              :class="{ active: isPresetDropdownOpen }"
              :disabled="isRunning"
              title="选择测试提示词预设"
              @click.stop="togglePresetDropdown"
            >
              <Sparkles :size="12" />
              <span>预设</span>
            </button>

            <!-- 预设下拉浮层：Teleport 至 body，避免被卡片层叠上下文裁剪 -->
            <Teleport to="body">
              <Transition name="preset-dropdown-fade">
                <div
                  v-if="isPresetDropdownOpen"
                  ref="presetDropdownRef"
                  class="preset-dropdown-menu"
                  :class="{ 'is-drop-up': isPresetDropdownDropUp }"
                  :style="presetDropdownStyle"
                  role="menu"
                  @click.stop
                >
                  <button
                    v-for="preset in PELICAN_PRESETS"
                    :key="preset.id"
                    type="button"
                    class="preset-dropdown-item"
                    :class="{ 'is-selected': preset.prompt === currentPrompt }"
                    :title="preset.prompt"
                    role="menuitem"
                    @click="handleSelectPreset(preset)"
                  >
                    <span class="preset-name">{{ preset.name }}</span>
                    <Check
                      v-if="preset.prompt === currentPrompt"
                      :size="13"
                      class="preset-check-icon"
                      :stroke-width="2.5"
                    />
                  </button>

                  <div
                    v-for="preset in customPresets"
                    :key="preset.id"
                    class="preset-dropdown-item is-custom"
                    :class="{
                      'is-selected': preset.prompt === currentPrompt,
                      'is-renaming': renamingPresetId === preset.id,
                    }"
                    :title="renamingPresetId === preset.id ? undefined : preset.prompt"
                    role="menuitem"
                    @click="handleSelectCustomPreset(preset)"
                  >
                    <input
                      v-if="renamingPresetId === preset.id"
                      :ref="setRenameInputRef"
                      v-model="renamingPresetName"
                      type="text"
                      class="preset-rename-input"
                      maxlength="32"
                      placeholder="输入预设名称"
                      @click.stop
                      @blur="handleRenameBlur"
                      @keydown.enter="handleRenameEnter"
                      @keydown.esc.stop.prevent="cancelRenameCustomPreset"
                    />
                    <template v-else>
                      <span class="preset-name">{{ preset.name }}</span>
                      <span class="preset-item-trailing">
                        <Check
                          v-if="preset.prompt === currentPrompt"
                          :size="13"
                          class="preset-check-icon"
                          :stroke-width="2.5"
                        />
                        <span class="preset-item-actions" @click.stop>
                          <button
                            type="button"
                            class="preset-item-action-btn"
                            title="重命名"
                            @click.stop="startRenameCustomPreset(preset)"
                          >
                            <Pencil :size="11" />
                          </button>
                          <button
                            type="button"
                            class="preset-item-action-btn is-danger"
                            title="删除"
                            @click.stop="handleDeleteCustomPreset(preset)"
                          >
                            <Trash2 :size="11" />
                          </button>
                        </span>
                      </span>
                    </template>
                  </div>
                </div>
              </Transition>
            </Teleport>
          </div>

          <button
            type="button"
            class="btn-prompt-action copy"
            title="复制测试提示词到剪贴板"
            @click="handleCopyPrompt"
          >
            <Copy v-if="!promptCopied" :size="12" />
            <Check
              v-else
              :size="12"
              stroke="#10b981"
              :stroke-width="2.5"
            />
            <span>{{ promptCopied ? "已复制" : "复制" }}</span>
          </button>
          <button
            type="button"
            class="btn-prompt-action edit"
            :disabled="isRunning"
            title="编辑测试提示词"
            @click="startEditing"
          >
            <SquarePen :size="12" />
            <span>编辑</span>
          </button>
        </template>
      </div>
    </div>

    <div v-if="!isEditingPrompt" class="prompt-content">
      <code>{{ currentPrompt }}</code>
    </div>
    <div v-else class="prompt-edit-container">
      <textarea
        ref="promptTextareaRef"
        v-model="editingPrompt"
        class="prompt-textarea"
        rows="3"
        placeholder="输入自定义测试提示词..."
        @keydown="handleTextareaKeydown"
      />
      <div class="prompt-edit-footer">
        <span class="prompt-hint">按 Ctrl+Enter 保存</span>
        <span class="prompt-char-count">{{ editingPrompt.length }} 字符</span>
      </div>
    </div>
  </div>
</template>

<style lang="scss" scoped>
.prompt-box {
  background: var(--bg-elevated);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  padding: 8px 10px;
  display: flex;
  flex-direction: column;
  gap: 5px;
  transition: border-color var(--transition-fast), background-color var(--transition-fast);

  &.is-editing {
    border-color: rgba(var(--accent-rgb), 0.45);
    background: var(--bg-elevated);
  }
}

.prompt-header {
  display: flex;
  justify-content: space-between;
  align-items: center;

  .prompt-label {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    font-size: 12px;
    font-weight: 600;
    color: var(--text-secondary);
    letter-spacing: 0.5px;
  }

  .prompt-actions {
    display: inline-flex;
    align-items: center;
    gap: 6px;
  }

  .preset-wrapper {
    position: relative;
    display: inline-flex;
    align-items: center;
  }

  .btn-prompt-action {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 4px;
    height: 22px;
    padding: 0 7px;
    background: var(--bg-surface-control);
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-sm);
    color: var(--text-secondary);
    font-size: 11px;
    line-height: 22px;
    cursor: pointer;
    transition: all var(--transition-fast);
    font-family: inherit;

    svg {
      display: block;
      flex-shrink: 0;
    }

    &:hover:not(:disabled) {
      background: var(--bg-surface-control-hover);
      color: var(--accent-text);
      border-color: var(--border-surface-control-hover);
    }

    &:active:not(:disabled) {
      background: var(--bg-surface-control-active);
    }

    &.active {
      background: rgba(var(--accent-rgb), 0.16);
      border-color: var(--accent-primary);
      color: var(--accent-text);

      &:hover:not(:disabled) {
        background: var(--bg-surface-control-active);
        border-color: var(--accent-primary);
        color: var(--accent-text);
      }
    }

    &:disabled {
      opacity: 0.45;
      cursor: not-allowed;
    }

    &.save {
      background: rgba(var(--accent-rgb), 0.16);
      border-color: var(--accent-primary);
      color: var(--accent-text);

      &:hover:not(:disabled) {
        background: rgba(var(--accent-rgb), 0.28);
        color: var(--accent-text-contrast);
        border-color: var(--accent-icon);
      }
    }

    &.reset {
      &:hover:not(:disabled) {
        background: var(--warning-bg);
        color: var(--warning-text);
        border-color: rgba(245, 158, 11, 0.42);
      }
    }
  }
}

.preset-dropdown-menu {
  position: fixed;
  top: 0;
  right: 0;
  width: 132px;
  max-height: 172px;
  overflow-y: auto;
  overflow-x: hidden;
  background: var(--bg-popover);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm, 6px);
  box-shadow: var(--shadow-popover);
  backdrop-filter: blur(12px);
  -webkit-backdrop-filter: blur(12px);
  z-index: 1000;
  padding: 3px;
  display: flex;
  flex-direction: column;
  gap: 1px;
  box-sizing: border-box;
  scrollbar-width: thin;
  scrollbar-color: var(--scrollbar-thumb) transparent;

  &::-webkit-scrollbar {
    width: 4px;
  }

  &::-webkit-scrollbar-thumb {
    background: var(--scrollbar-thumb);
    border-radius: 4px;

    &:hover {
      background: var(--scrollbar-thumb-hover);
    }
  }
}

.preset-dropdown-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-shrink: 0;
  gap: 6px;
  height: 25px;
  padding: 0 7px;
  background: transparent;
  border: none;
  border-radius: var(--radius-xs, 4px);
  color: var(--text-secondary);
  font-size: 11px;
  line-height: 1;
  cursor: pointer;
  text-align: left;
  white-space: nowrap;
  transition: all var(--transition-fast);
  font-family: inherit;
  box-sizing: border-box;

  .preset-name {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    line-height: 1;
  }

  .preset-item-trailing {
    display: inline-flex;
    align-items: center;
    justify-content: flex-end;
    flex-shrink: 0;
  }

  .preset-check-icon {
    color: var(--success);
    display: block;
    flex-shrink: 0;
  }

  .preset-item-actions {
    display: none;
    align-items: center;
    gap: 2px;
  }

  .preset-item-action-btn {
    width: 19px;
    height: 19px;
    padding: 0;
    line-height: 0;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border: none;
    border-radius: 3px;
    background: transparent;
    color: var(--text-muted);
    cursor: pointer;
    transition: background var(--transition-fast), color var(--transition-fast);

    :deep(svg) {
      display: block;
      flex-shrink: 0;
    }

    &:hover {
      background: var(--overlay-strong);
      color: var(--text-primary);
    }

    &.is-danger:hover {
      background: var(--danger-bg);
      color: var(--danger);
    }
  }

  &.is-custom:hover,
  &.is-custom:focus-within {
    .preset-check-icon {
      display: none;
    }

    .preset-item-actions {
      display: inline-flex;
    }
  }

  &.is-renaming {
    padding: 0 4px;
    background: rgba(var(--accent-rgb), 0.1);
    cursor: default;

    &:hover {
      background: rgba(var(--accent-rgb), 0.1);
    }
  }

  .preset-rename-input {
    width: 100%;
    height: 21px;
    padding: 0 5px;
    box-sizing: border-box;
    background: var(--bg-elevated-strong);
    border: 1px solid var(--accent-primary);
    border-radius: 3px;
    color: var(--text-primary);
    font-size: 11px;
    line-height: 19px;
    font-family: inherit;
    outline: none;
    box-shadow: 0 0 0 2px rgba(var(--accent-rgb), 0.16);
  }

  &:hover {
    background: var(--overlay-medium);
    color: var(--text-primary);
  }

  &.is-selected {
    background: rgba(var(--accent-rgb), 0.16);
    color: var(--accent-text);
    font-weight: 500;

    &:hover {
      background: rgba(var(--accent-rgb), 0.22);
      color: var(--accent-text-soft);
    }
  }
}

.preset-dropdown-fade-enter-active,
.preset-dropdown-fade-leave-active {
  transition: opacity 0.15s ease, transform 0.15s ease;
}

.preset-dropdown-fade-enter-from,
.preset-dropdown-fade-leave-to {
  opacity: 0;
  transform: translateY(-4px) scale(0.98);
}

.preset-dropdown-menu.is-drop-up.preset-dropdown-fade-enter-from,
.preset-dropdown-menu.is-drop-up.preset-dropdown-fade-leave-to {
  transform: translateY(4px) scale(0.98);
}

.prompt-content {
  code {
    display: block;
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    font-size: 12px;
    color: var(--accent-sky);
    line-height: 1.45;
    word-break: break-all;
    user-select: text;
  }
}

.prompt-edit-container {
  display: flex;
  flex-direction: column;
  gap: 5px;
  margin-top: 2px;
}

.prompt-textarea {
  width: 100%;
  box-sizing: border-box;
  background: var(--bg-elevated-strong);
  border: 1px solid rgba(var(--accent-rgb), 0.4);
  border-radius: var(--radius-xs, 4px);
  padding: 6px 8px;
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-size: 12px;
  color: var(--text-body);
  line-height: 1.45;
  resize: vertical;
  min-height: 56px;
  max-height: 160px;
  outline: none;
  transition: border-color var(--transition-fast), box-shadow var(--transition-fast);

  &:focus {
    border-color: var(--accent-primary);
    box-shadow: 0 0 0 2px rgba(var(--accent-rgb), 0.2);
  }
}

.prompt-edit-footer {
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-size: 11px;
  color: var(--text-muted);
  padding: 0 2px;

  .prompt-hint {
    color: var(--text-muted);
    opacity: 0.8;
  }

  .prompt-char-count {
    color: var(--text-muted);
    font-feature-settings: "tnum";
  }
}
</style>
