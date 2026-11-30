import type { ConfigGroup, ConfigItem, ConfigRootEntry } from "../types";
import { normalizeConfigRootOrder } from "./configOrder";

export interface ConfigFilterCriteria {
  query: string;
  /** undefined = 全部, "" = 未分组, 其他 = 指定分组 ID */
  groupId?: string | null;
}

export interface ConfigGroupSectionData {
  group: ConfigGroup;
  items: ConfigItem[];
  totalCount: number;
  hasActiveConfig: boolean;
  effectiveCollapsed: boolean;
}

export type ConfigListRootNode =
  | { type: "group"; key: string; section: ConfigGroupSectionData }
  | { type: "item"; key: string; item: ConfigItem };

export interface ConfigListViewModel {
  rootNodes: ConfigListRootNode[];
  groupSections: ConfigGroupSectionData[];
  ungroupedItems: ConfigItem[];
  totalMatchedConfigs: number;
  isFiltering: boolean;
}

/**
 * 判断单个配置项是否匹配给定的筛选条件
 */
export function matchesConfigFilter(
  item: ConfigItem,
  criteria: ConfigFilterCriteria
): boolean {
  if (criteria.groupId !== undefined) {
    if (criteria.groupId === "" || criteria.groupId === null) {
      if (item.groupId) return false;
    } else if (item.groupId !== criteria.groupId) {
      return false;
    }
  }

  const query = criteria.query.trim().toLowerCase();
  if (!query) return true;

  return (
    item.name.toLowerCase().includes(query) ||
    item.baseUrl.toLowerCase().includes(query) ||
    Boolean(item.modelName && item.modelName.toLowerCase().includes(query))
  );
}

/**
 * 构建配置列表分组视图模型，兼容常规展示、混合根级排序与关键词/条件筛选
 */
export function buildConfigListViewModel(
  configs: ConfigItem[],
  groups: ConfigGroup[],
  activeConfigId: string | null,
  criteria: ConfigFilterCriteria,
  rootOrder?: ConfigRootEntry[]
): ConfigListViewModel {
  const query = criteria.query.trim().toLowerCase();
  const hasGroupFilter = criteria.groupId !== undefined;
  const isFiltering = Boolean(query) || hasGroupFilter;

  const validGroupIds = new Set(groups.map((g) => g.id));
  const itemsByGroupId = new Map<string, ConfigItem[]>();
  for (const group of groups) {
    itemsByGroupId.set(group.id, []);
  }
  const allUngrouped: ConfigItem[] = [];

  for (const item of configs) {
    if (item.groupId && validGroupIds.has(item.groupId)) {
      itemsByGroupId.get(item.groupId)!.push(item);
    } else {
      allUngrouped.push(item);
    }
  }

  const groupSectionById = new Map<string, ConfigGroupSectionData>();
  const groupSections: ConfigGroupSectionData[] = [];
  let totalMatchedConfigs = 0;

  for (const group of groups) {
    const groupItems = itemsByGroupId.get(group.id) || [];
    const hasActiveConfig = Boolean(
      activeConfigId && groupItems.some((item) => item.id === activeConfigId)
    );

    // 若指定了按分组筛选，先过滤不匹配的分组
    if (hasGroupFilter) {
      if (criteria.groupId === "" || criteria.groupId === null) {
        continue;
      }
      if (criteria.groupId !== group.id) {
        continue;
      }
    }

    const groupNameMatches = Boolean(query) && group.name.toLowerCase().includes(query);
    const matchedItems = groupNameMatches
      ? groupItems
      : groupItems.filter((item) => matchesConfigFilter(item, { query }));

    if (isFiltering && !groupNameMatches && matchedItems.length === 0) {
      continue;
    }

    totalMatchedConfigs += matchedItems.length;
    const section: ConfigGroupSectionData = {
      group,
      items: matchedItems,
      totalCount: groupItems.length,
      hasActiveConfig,
      effectiveCollapsed: isFiltering ? false : Boolean(group.collapsed),
    };
    groupSections.push(section);
    groupSectionById.set(group.id, section);
  }

  let ungroupedItems: ConfigItem[] = [];
  const ungroupedItemById = new Map<string, ConfigItem>();
  if (!hasGroupFilter || criteria.groupId === "" || criteria.groupId === null) {
    ungroupedItems = allUngrouped.filter((item) =>
      matchesConfigFilter(item, { query })
    );
    totalMatchedConfigs += ungroupedItems.length;
    for (const item of ungroupedItems) {
      ungroupedItemById.set(item.id, item);
    }
  }

  const normalizedOrder = normalizeConfigRootOrder(configs, groups, rootOrder);
  const rootNodes: ConfigListRootNode[] = [];
  for (const entry of normalizedOrder) {
    if (entry.type === "group") {
      const section = groupSectionById.get(entry.id);
      if (section) {
        rootNodes.push({
          type: "group",
          key: `group:${entry.id}`,
          section,
        });
      }
    } else {
      const item = ungroupedItemById.get(entry.id);
      if (item) {
        rootNodes.push({
          type: "item",
          key: `item:${entry.id}`,
          item,
        });
      }
    }
  }

  return {
    rootNodes,
    groupSections,
    ungroupedItems,
    totalMatchedConfigs,
    isFiltering,
  };
}
