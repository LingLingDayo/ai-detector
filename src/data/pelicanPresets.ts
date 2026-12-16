export interface PelicanPreset {
  id: string;
  name: string;
  prompt: string;
}

export type PelicanCustomPreset = PelicanPreset;

export const PELICAN_PRESETS: PelicanPreset[] = [
  {
    id: "en-static",
    name: "静态 SVG (英文)",
    prompt: "Generate an SVG of a pelican riding a bicycle. Reply with the SVG code only.",
  },
  {
    id: "en-animated",
    name: "动态 SVG (英文)",
    prompt: "Generate an animated SVG of a pelican riding a bicycle. Reply with the SVG code only.",
  },
  {
    id: "zh-static",
    name: "静态 SVG (中文)",
    prompt: "生成一只骑自行车的鹈鹕的 SVG。仅回复 SVG 代码。",
  },
  {
    id: "zh-animated",
    name: "动态 SVG (中文)",
    prompt: "生成一只骑自行车的鹈鹕的动态 SVG。仅回复 SVG 代码。",
  },
  {
    id: "zh-crane-cart",
    name: "丹顶鹤 SVG",
    prompt: "生成一只推着小推车的丹顶鹤的矢量图。仅回复矢量图代码。",
  },
];

export function isBuiltInPelicanPresetPrompt(prompt: string): boolean {
  return PELICAN_PRESETS.some((preset) => preset.prompt === prompt);
}

export function isBuiltInPelicanPresetId(id: string): boolean {
  return PELICAN_PRESETS.some((preset) => preset.id === id);
}

/**
 * 为新保存的自定义预设生成默认名称：
 * 列表为空时命名为「自定义」，已有项时按「自定义2」「自定义3」顺延并避开重名。
 */
export function generateNextCustomPresetName(
  existingPresets: readonly Pick<PelicanCustomPreset, "name">[]
): string {
  if (existingPresets.length === 0) {
    return "自定义";
  }

  const usedNames = new Set(existingPresets.map((item) => item.name.trim()));
  let index = 2;
  while (usedNames.has(`自定义${index}`)) {
    index += 1;
  }
  return `自定义${index}`;
}
