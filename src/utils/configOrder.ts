import type { ConfigGroup, ConfigItem, ConfigRootEntry } from "../types";

/**
 * 安全解析本地存储或导入数据中的根级排序列表
 */
export function parseStoredRootOrder(raw: unknown): ConfigRootEntry[] {
  if (!Array.isArray(raw)) return [];
  const result: ConfigRootEntry[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== "object") continue;
    const candidate = entry as Partial<ConfigRootEntry>;
    if (
      (candidate.type === "group" || candidate.type === "item") &&
      typeof candidate.id === "string" &&
      candidate.id.trim()
    ) {
      result.push({ type: candidate.type, id: candidate.id });
    }
  }
  return result;
}

/**
 * 规范化根级混合排序列表：
 * 1. 保留现有有效且不重复的分组与未分组配置项顺序；
 * 2. 缺失的分组按原 groups 顺序追加，缺失的未分组项按原 configs 顺序追加；
 * 3. 无历史 rootOrder 时默认退化为「先分组、后未分组」，兼容旧版数据。
 */
export function normalizeConfigRootOrder(
  configs: ConfigItem[],
  groups: ConfigGroup[],
  rootOrder?: ConfigRootEntry[]
): ConfigRootEntry[] {
  const validGroupIds = new Set(groups.map((g) => g.id));
  const ungroupedItemIds = new Set(
    configs
      .filter((item) => !item.groupId || !validGroupIds.has(item.groupId))
      .map((item) => item.id)
  );

  const normalized: ConfigRootEntry[] = [];
  const seenKeys = new Set<string>();

  if (Array.isArray(rootOrder)) {
    for (const entry of rootOrder) {
      if (!entry || typeof entry.id !== "string") continue;
      if (entry.type === "group" && !validGroupIds.has(entry.id)) continue;
      if (entry.type === "item" && !ungroupedItemIds.has(entry.id)) continue;

      const key = `${entry.type}:${entry.id}`;
      if (seenKeys.has(key)) continue;
      seenKeys.add(key);
      normalized.push({ type: entry.type, id: entry.id });
    }
  }

  for (const group of groups) {
    const key = `group:${group.id}`;
    if (!seenKeys.has(key)) {
      seenKeys.add(key);
      normalized.push({ type: "group", id: group.id });
    }
  }

  for (const item of configs) {
    if (!ungroupedItemIds.has(item.id)) continue;
    const key = `item:${item.id}`;
    if (!seenKeys.has(key)) {
      seenKeys.add(key);
      normalized.push({ type: "item", id: item.id });
    }
  }

  return normalized;
}

/**
 * 按根级顺序中分组的相对顺序重排 groups
 */
export function syncGroupsWithRootOrder(
  groups: ConfigGroup[],
  rootOrder: ConfigRootEntry[]
): ConfigGroup[] {
  const groupById = new Map(groups.map((g) => [g.id, g]));
  const ordered: ConfigGroup[] = [];
  const usedIds = new Set<string>();

  for (const entry of rootOrder) {
    if (entry.type !== "group") continue;
    const group = groupById.get(entry.id);
    if (group && !usedIds.has(group.id)) {
      usedIds.add(group.id);
      ordered.push(group);
    }
  }

  for (const group of groups) {
    if (!usedIds.has(group.id)) {
      usedIds.add(group.id);
      ordered.push(group);
    }
  }

  return ordered;
}

/**
 * 保持组内配置项的原位与相对顺序不变，仅将未分组槽位按 rootOrder 中 item 的相对顺序回填
 */
export function syncUngroupedItemsWithRootOrder(
  configs: ConfigItem[],
  groups: ConfigGroup[],
  rootOrder: ConfigRootEntry[]
): ConfigItem[] {
  const validGroupIds = new Set(groups.map((g) => g.id));
  const isUngrouped = (item: ConfigItem) => !item.groupId || !validGroupIds.has(item.groupId);

  const ungroupedById = new Map<string, ConfigItem>();
  for (const item of configs) {
    if (isUngrouped(item)) {
      ungroupedById.set(item.id, item);
    }
  }

  const orderedUngrouped: ConfigItem[] = [];
  const usedIds = new Set<string>();

  for (const entry of rootOrder) {
    if (entry.type !== "item") continue;
    const item = ungroupedById.get(entry.id);
    if (item && !usedIds.has(item.id)) {
      usedIds.add(item.id);
      orderedUngrouped.push(item);
    }
  }

  for (const item of configs) {
    if (isUngrouped(item) && !usedIds.has(item.id)) {
      usedIds.add(item.id);
      orderedUngrouped.push(item);
    }
  }

  let ungroupedCursor = 0;
  return configs.map((item) => {
    if (!isUngrouped(item)) return item;
    const nextItem = orderedUngrouped[ungroupedCursor];
    ungroupedCursor += 1;
    return nextItem ?? item;
  });
}
