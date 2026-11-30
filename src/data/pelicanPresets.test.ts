import { describe, expect, it } from "vitest";
import {
  PELICAN_PRESETS,
  generateNextCustomPresetName,
  isBuiltInPelicanPresetId,
  isBuiltInPelicanPresetPrompt,
} from "./pelicanPresets";

describe("pelicanPresets 工具函数测试套件", () => {
  it("isBuiltInPelicanPresetPrompt 正确识别内置预设与自定义提示词", () => {
    for (const preset of PELICAN_PRESETS) {
      expect(isBuiltInPelicanPresetPrompt(preset.prompt)).toBe(true);
    }
    expect(isBuiltInPelicanPresetPrompt("自定义提示词")).toBe(false);
    expect(isBuiltInPelicanPresetPrompt("")).toBe(false);
  });

  it("isBuiltInPelicanPresetId 正确识别内置预设 ID", () => {
    for (const preset of PELICAN_PRESETS) {
      expect(isBuiltInPelicanPresetId(preset.id)).toBe(true);
    }
    expect(isBuiltInPelicanPresetId("custom_123")).toBe(false);
    expect(isBuiltInPelicanPresetId("")).toBe(false);
  });

  it("generateNextCustomPresetName 在列表为空时返回「自定义」，否则顺延并避开重名", () => {
    expect(generateNextCustomPresetName([])).toBe("自定义");

    expect(generateNextCustomPresetName([{ name: "自定义" }])).toBe("自定义2");

    expect(
      generateNextCustomPresetName([{ name: "自定义" }, { name: "自定义2" }])
    ).toBe("自定义3");

    // 若用户将第一项改名，当前列表非空时仍从 自定义2 起顺延
    expect(generateNextCustomPresetName([{ name: "我的模板" }])).toBe("自定义2");

    // 避开已占用的编号（即使中间编号被删除，优先取首个可用编号）
    expect(
      generateNextCustomPresetName([{ name: "自定义" }, { name: "自定义3" }])
    ).toBe("自定义2");

    // 跳过已存在的 自定义2
    expect(
      generateNextCustomPresetName([{ name: "自定义2" }, { name: " 自定义3 " }])
    ).toBe("自定义4");
  });
});
