import { computed, ref, type Ref } from "vue";
import type { ConfigGroup, ConfigItem, ConfigRootEntry } from "../../types";

export type DragPosition = "before" | "after";
export type GroupDropZone = "before" | "into" | "after";

export type DropTarget =
  | { type: "item"; id: string; position: DragPosition }
  | { type: "group"; groupId: string }
  | { type: "group-reorder"; groupId: string; position: DragPosition }
  | { type: "ungrouped" };

export interface UseConfigListDragOptions {
  configs: () => ConfigItem[];
  groups: () => ConfigGroup[];
  listBodyRef: Ref<HTMLElement | null>;
  onReorderItem: (payload: { sourceId: string; targetId: string; position: DragPosition }) => void;
  onSwapItem?: (payload: { sourceId: string; targetId: string }) => void;
  onMoveToGroup: (payload: { configId: string; groupId: string | null }) => void;
  onSetGroupCollapsed: (payload: { groupId: string; collapsed: boolean }) => void;
  onReorderRoot?: (payload: {
    source: ConfigRootEntry;
    target: ConfigRootEntry;
    position: DragPosition;
  }) => void;
  onReorderGroup?: (payload: { sourceId: string; targetId: string; position: DragPosition }) => void;
}

/**
 * 管理配置列表弹窗中的配置项拖拽排序、归组及分组排序状态机
 */
export function useConfigListDrag(options: UseConfigListDragOptions) {
  const draggedId = ref<string | null>(null);
  const draggedGroupId = ref<string | null>(null);
  const dropTarget = ref<DropTarget | null>(null);

  const draggedItem = computed(() => {
    if (!draggedId.value) return undefined;
    return options.configs().find((item) => item.id === draggedId.value);
  });

  const isDraggingGroupedConfig = computed(() => {
    return Boolean(draggedItem.value?.groupId);
  });

  function isRootConfigItem(id: string): boolean {
    const item = options.configs().find((c) => c.id === id);
    if (!item) return false;
    if (!item.groupId) return true;
    return !options.groups().some((g) => g.id === item.groupId);
  }

  function dispatchRootReorder(
    source: ConfigRootEntry,
    target: ConfigRootEntry,
    position: DragPosition
  ): void {
    if (options.onReorderRoot) {
      options.onReorderRoot({ source, target, position });
      return;
    }
    if (source.type === "group" && target.type === "group") {
      options.onReorderGroup?.({
        sourceId: source.id,
        targetId: target.id,
        position,
      });
    }
  }

  function cleanupDrag(): void {
    draggedId.value = null;
    draggedGroupId.value = null;
    dropTarget.value = null;
  }

  function handleDragStart(e: DragEvent, id: string): void {
    draggedGroupId.value = null;
    draggedId.value = id;
    if (e.dataTransfer) {
      e.dataTransfer.effectAllowed = "move";
      e.dataTransfer.setData("text/plain", id);
    }
  }

  function handleDragStartGroup(e: DragEvent, groupId: string): void {
    draggedId.value = null;
    draggedGroupId.value = groupId;
    if (e.dataTransfer) {
      e.dataTransfer.effectAllowed = "move";
      e.dataTransfer.setData("application/x-group-id", groupId);
    }
  }

  function handleDragOverItem(e: DragEvent, id: string, position: DragPosition): void {
    e.preventDefault();
    e.stopPropagation();
    if (draggedGroupId.value) {
      if (!isRootConfigItem(id)) {
        if (dropTarget.value?.type === "item" && dropTarget.value.id === id) {
          dropTarget.value = null;
        }
        return;
      }
      if (e.dataTransfer) {
        e.dataTransfer.dropEffect = "move";
      }
      dropTarget.value = { type: "item", id, position };
      return;
    }
    if (!draggedId.value || draggedId.value === id) {
      if (dropTarget.value?.type === "item" && dropTarget.value.id === id) {
        dropTarget.value = null;
      }
      return;
    }
    if (e.dataTransfer) {
      e.dataTransfer.dropEffect = "move";
    }
    dropTarget.value = { type: "item", id, position };
  }

  function handleDragEnterItem(e: DragEvent, id: string, position: DragPosition): void {
    e.preventDefault();
    e.stopPropagation();
    if (draggedGroupId.value) {
      if (!isRootConfigItem(id)) return;
      dropTarget.value = { type: "item", id, position };
      return;
    }
    if (!draggedId.value || draggedId.value === id) return;
    dropTarget.value = { type: "item", id, position };
  }

  function handleDragLeaveItem(e: DragEvent, id: string): void {
    const currentTarget = e.currentTarget as HTMLElement | null;
    const relatedTarget = e.relatedTarget as Node | null;
    if (currentTarget && relatedTarget && currentTarget.contains(relatedTarget)) {
      return;
    }
    if (dropTarget.value?.type === "item" && dropTarget.value.id === id) {
      dropTarget.value = null;
    }
  }

  function handleDropOnItem(e: DragEvent, targetId: string, position: DragPosition): void {
    e.preventDefault();
    e.stopPropagation();
    const targetPos =
      position ||
      (dropTarget.value?.type === "item" ? dropTarget.value.position : "before");
    if (draggedGroupId.value) {
      if (isRootConfigItem(targetId)) {
        dispatchRootReorder(
          { type: "group", id: draggedGroupId.value },
          { type: "item", id: targetId },
          targetPos
        );
      }
      cleanupDrag();
      return;
    }
    const sourceId = draggedId.value || e.dataTransfer?.getData("text/plain");
    if (sourceId && sourceId !== targetId) {
      options.onReorderItem({ sourceId, targetId, position: targetPos });
      options.onSwapItem?.({ sourceId, targetId });
    }
    cleanupDrag();
  }

  function resolveRootReorderTargetFromPoint(
    clientY: number
  ): { entry: ConfigRootEntry; position: DragPosition } | null {
    const container = options.listBodyRef.value;
    if (!container) return null;

    const entries: Array<{ el: HTMLElement; entry: ConfigRootEntry }> = [];
    const rootEls = Array.from(
      container.querySelectorAll<HTMLElement>("[data-root-type][data-root-id]")
    );
    for (const el of rootEls) {
      const type = el.dataset.rootType;
      const id = el.dataset.rootId;
      if ((type === "group" || type === "item") && id) {
        entries.push({ el, entry: { type, id } });
      }
    }

    if (entries.length === 0) {
      const groupEls = Array.from(container.querySelectorAll<HTMLElement>("[data-group-id]"));
      for (const el of groupEls) {
        const id = el.dataset.groupId;
        if (id) {
          entries.push({ el, entry: { type: "group", id } });
        }
      }
    }

    if (entries.length === 0) return null;

    for (const item of entries) {
      const rect = item.el.getBoundingClientRect();
      const midY = rect.top + rect.height / 2;
      if (clientY < midY) {
        return { entry: item.entry, position: "before" };
      }
    }

    const last = entries[entries.length - 1];
    return { entry: last.entry, position: "after" };
  }

  function handleDragOverGroup(e: DragEvent, groupId: string, zone: GroupDropZone): void {
    e.preventDefault();
    if (draggedGroupId.value) {
      e.stopPropagation();
      if (draggedGroupId.value === groupId) {
        if (dropTarget.value?.type === "group-reorder" && dropTarget.value.groupId === groupId) {
          dropTarget.value = null;
        }
        return;
      }
      if (e.dataTransfer) {
        e.dataTransfer.dropEffect = "move";
      }
      const pos: DragPosition = zone === "after" ? "after" : "before";
      dropTarget.value = { type: "group-reorder", groupId, position: pos };
      return;
    }
    if (!draggedId.value) return;
    e.stopPropagation();
    if (e.dataTransfer) {
      e.dataTransfer.dropEffect = "move";
    }
    if (zone === "before" || zone === "after") {
      dropTarget.value = { type: "group-reorder", groupId, position: zone };
      return;
    }
    if (draggedItem.value?.groupId === groupId) {
      if (
        (dropTarget.value?.type === "group" || dropTarget.value?.type === "group-reorder") &&
        dropTarget.value.groupId === groupId
      ) {
        dropTarget.value = null;
      }
      return;
    }
    dropTarget.value = { type: "group", groupId };
  }

  function handleDragEnterGroup(e: DragEvent, groupId: string, zone: GroupDropZone): void {
    e.preventDefault();
    if (draggedGroupId.value) {
      e.stopPropagation();
      if (draggedGroupId.value === groupId) return;
      const pos: DragPosition = zone === "after" ? "after" : "before";
      dropTarget.value = { type: "group-reorder", groupId, position: pos };
      return;
    }
    if (!draggedId.value) return;
    e.stopPropagation();
    if (zone === "before" || zone === "after") {
      dropTarget.value = { type: "group-reorder", groupId, position: zone };
      return;
    }
    if (draggedItem.value?.groupId === groupId) return;
    dropTarget.value = { type: "group", groupId };
  }

  function handleDragLeaveGroup(e: DragEvent, groupId: string): void {
    const currentTarget = e.currentTarget as HTMLElement | null;
    const relatedTarget = e.relatedTarget as Node | null;
    if (currentTarget && relatedTarget && currentTarget.contains(relatedTarget)) {
      return;
    }
    if (
      (draggedGroupId.value || draggedId.value) &&
      options.listBodyRef.value &&
      relatedTarget &&
      options.listBodyRef.value.contains(relatedTarget)
    ) {
      return;
    }
    if (
      (dropTarget.value?.type === "group" || dropTarget.value?.type === "group-reorder") &&
      dropTarget.value.groupId === groupId
    ) {
      dropTarget.value = null;
    }
  }

  function handleDropOnGroup(e: DragEvent, groupId: string, zone: GroupDropZone): void {
    e.preventDefault();
    if (draggedGroupId.value) {
      e.stopPropagation();
      if (draggedGroupId.value !== groupId) {
        const pos: DragPosition = zone === "after" ? "after" : "before";
        dispatchRootReorder(
          { type: "group", id: draggedGroupId.value },
          { type: "group", id: groupId },
          pos
        );
      }
      cleanupDrag();
      return;
    }
    const sourceId = draggedId.value || e.dataTransfer?.getData("text/plain");
    if (sourceId) {
      e.stopPropagation();
      if (zone === "before" || zone === "after") {
        dispatchRootReorder(
          { type: "item", id: sourceId },
          { type: "group", id: groupId },
          zone
        );
      } else if (draggedItem.value?.groupId !== groupId) {
        options.onMoveToGroup({ configId: sourceId, groupId });
        const targetGroup = options.groups().find((g) => g.id === groupId);
        if (targetGroup?.collapsed) {
          options.onSetGroupCollapsed({ groupId, collapsed: false });
        }
      }
    }
    cleanupDrag();
  }

  function handleDragOverListBody(e: DragEvent): void {
    const activeSource: ConfigRootEntry | null = draggedGroupId.value
      ? { type: "group", id: draggedGroupId.value }
      : draggedId.value
        ? { type: "item", id: draggedId.value }
        : null;
    if (!activeSource) return;

    e.preventDefault();
    if (e.dataTransfer) {
      e.dataTransfer.dropEffect = "move";
    }
    const target = resolveRootReorderTargetFromPoint(e.clientY);
    if (
      target &&
      !(target.entry.type === activeSource.type && target.entry.id === activeSource.id)
    ) {
      if (target.entry.type === "group") {
        dropTarget.value = {
          type: "group-reorder",
          groupId: target.entry.id,
          position: target.position,
        };
      } else {
        dropTarget.value = {
          type: "item",
          id: target.entry.id,
          position: target.position,
        };
      }
    } else if (
      dropTarget.value?.type === "group-reorder" ||
      dropTarget.value?.type === "item"
    ) {
      dropTarget.value = null;
    }
  }

  function handleDragLeaveListBody(e: DragEvent): void {
    if (!draggedGroupId.value && !draggedId.value) return;
    const currentTarget = e.currentTarget as HTMLElement | null;
    const relatedTarget = e.relatedTarget as Node | null;
    if (currentTarget && relatedTarget && currentTarget.contains(relatedTarget)) {
      return;
    }
    if (
      dropTarget.value?.type === "group-reorder" ||
      dropTarget.value?.type === "item" ||
      dropTarget.value?.type === "group"
    ) {
      dropTarget.value = null;
    }
  }

  function handleDropOnListBody(e: DragEvent): void {
    const activeSource: ConfigRootEntry | null = draggedGroupId.value
      ? { type: "group", id: draggedGroupId.value }
      : draggedId.value
        ? { type: "item", id: draggedId.value }
        : null;
    if (!activeSource) return;

    e.preventDefault();
    let target: { entry: ConfigRootEntry; position: DragPosition } | null = null;
    if (dropTarget.value?.type === "group-reorder") {
      target = {
        entry: { type: "group", id: dropTarget.value.groupId },
        position: dropTarget.value.position,
      };
    } else if (dropTarget.value?.type === "item" && isRootConfigItem(dropTarget.value.id)) {
      target = {
        entry: { type: "item", id: dropTarget.value.id },
        position: dropTarget.value.position,
      };
    } else {
      target = resolveRootReorderTargetFromPoint(e.clientY);
    }

    if (
      target &&
      !(target.entry.type === activeSource.type && target.entry.id === activeSource.id)
    ) {
      dispatchRootReorder(activeSource, target.entry, target.position);
    }
    cleanupDrag();
  }

  function handleDragOverUngrouped(e: DragEvent): void {
    e.preventDefault();
    if (!draggedId.value) return;
    if (e.dataTransfer) {
      e.dataTransfer.dropEffect = "move";
    }
    dropTarget.value = { type: "ungrouped" };
  }

  function handleDragEnterUngrouped(e: DragEvent): void {
    e.preventDefault();
    if (!draggedId.value) return;
    dropTarget.value = { type: "ungrouped" };
  }

  function handleDragLeaveUngrouped(e: DragEvent): void {
    const currentTarget = e.currentTarget as HTMLElement | null;
    const relatedTarget = e.relatedTarget as Node | null;
    if (currentTarget && relatedTarget && currentTarget.contains(relatedTarget)) {
      return;
    }
    if (dropTarget.value?.type === "ungrouped") {
      dropTarget.value = null;
    }
  }

  function handleDropOnUngrouped(e: DragEvent): void {
    e.preventDefault();
    if (draggedGroupId.value) {
      cleanupDrag();
      return;
    }
    const sourceId = draggedId.value || e.dataTransfer?.getData("text/plain");
    if (sourceId) {
      options.onMoveToGroup({ configId: sourceId, groupId: null });
    }
    cleanupDrag();
  }

  return {
    draggedId,
    draggedGroupId,
    dropTarget,
    isDraggingGroupedConfig,
    cleanupDrag,
    handleDragStart,
    handleDragStartGroup,
    handleDragOverItem,
    handleDragEnterItem,
    handleDragLeaveItem,
    handleDropOnItem,
    handleDragOverGroup,
    handleDragEnterGroup,
    handleDragLeaveGroup,
    handleDropOnGroup,
    handleDragOverListBody,
    handleDragLeaveListBody,
    handleDropOnListBody,
    handleDragOverUngrouped,
    handleDragEnterUngrouped,
    handleDragLeaveUngrouped,
    handleDropOnUngrouped,
  };
}
