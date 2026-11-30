import { describe, expect, it } from "vitest";
import type { ConfigGroup, ConfigItem } from "../types";
import {
  normalizeConfigRootOrder,
  parseStoredRootOrder,
  syncGroupsWithRootOrder,
  syncUngroupedItemsWithRootOrder,
} from "./configOrder";

function makeConfig(id: string, groupId?: string): ConfigItem {
  return {
    id,
    name: `配置 ${id}`,
    baseUrl: `https://api.${id}.com`,
    apiKey: `sk-${id}`,
    ...(groupId ? { groupId } : {}),
  };
}

function makeGroup(id: string): ConfigGroup {
  return {
    id,
    name: `分组 ${id}`,
    collapsed: true,
  };
}

describe("configOrder 根级混合排序工具测试", () => {
  it("parseStoredRootOrder 过滤非法项并保留合法结构", () => {
    expect(parseStoredRootOrder(null)).toEqual([]);
    expect(
      parseStoredRootOrder([
        { type: "item", id: "c1" },
        { type: "group", id: "g1" },
        { type: "unknown", id: "x" },
        { type: "item", id: "   " },
        null,
      ])
    ).toEqual([
      { type: "item", id: "c1" },
      { type: "group", id: "g1" },
    ]);
  });

  it("normalizeConfigRootOrder 在无历史顺序时兼容旧版先分组后未分组默认顺序", () => {
    const groups = [makeGroup("g1"), makeGroup("g2")];
    const configs = [
      makeConfig("c1", "g1"),
      makeConfig("c2"),
      makeConfig("c3", "missing"),
    ];

    expect(normalizeConfigRootOrder(configs, groups)).toEqual([
      { type: "group", id: "g1" },
      { type: "group", id: "g2" },
      { type: "item", id: "c2" },
      { type: "item", id: "c3" },
    ]);
  });

  it("normalizeConfigRootOrder 保留自定义混合顺序并清理已归组、已删除或重复项", () => {
    const groups = [makeGroup("g1"), makeGroup("g2")];
    const configs = [
      makeConfig("c1", "g1"),
      makeConfig("c2"),
      makeConfig("c3"),
    ];

    const normalized = normalizeConfigRootOrder(configs, groups, [
      { type: "item", id: "c2" },
      { type: "item", id: "c1" }, // 已归入 g1，应移除
      { type: "group", id: "g2" },
      { type: "group", id: "g_deleted" }, // 不存在的分组，应移除
      { type: "item", id: "c2" }, // 重复项，应去重
      { type: "group", id: "g1" },
    ]);

    expect(normalized).toEqual([
      { type: "item", id: "c2" },
      { type: "group", id: "g2" },
      { type: "group", id: "g1" },
      { type: "item", id: "c3" },
    ]);
  });

  it("syncGroupsWithRootOrder 与 syncUngroupedItemsWithRootOrder 按根级顺序回填并保留组内原位", () => {
    const groups = [makeGroup("g1"), makeGroup("g2")];
    const configs = [
      makeConfig("c1", "g1"),
      makeConfig("u1"),
      makeConfig("c2", "g2"),
      makeConfig("u2"),
    ];
    const rootOrder = [
      { type: "item" as const, id: "u2" },
      { type: "group" as const, id: "g2" },
      { type: "item" as const, id: "u1" },
      { type: "group" as const, id: "g1" },
    ];

    expect(syncGroupsWithRootOrder(groups, rootOrder).map((g) => g.id)).toEqual([
      "g2",
      "g1",
    ]);
    expect(
      syncUngroupedItemsWithRootOrder(configs, groups, rootOrder).map((c) => c.id)
    ).toEqual(["c1", "u2", "c2", "u1"]);
  });
});
