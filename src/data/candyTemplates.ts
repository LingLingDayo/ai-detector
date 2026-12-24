import type { CandyChallenge, CandyTemplate } from "../types";
import {
  getSupportedReasoningEfforts,
  resolveReasoningEffortAtMost,
  type ReasoningEffortLevel,
} from "./modelReasoningRules";

export const DOT_MATRIX_LIMIT = 210;
export const DOT_MATRIX_REASONING_EFFORT: ReasoningEffortLevel = "medium";

export const BADGE_CHALLENGE: CandyChallenge = {
  id: "badge",
  template: "badge",
  expectedAnswer: 21,
  // 波纹边、锯齿边分别对应糖果题的两行，材质顺序为铜、银、铝。
  circleApple: 8, circlePeach: 10, circleWatermelon: 7,
  starApple: 6, starPeach: 9, starWatermelon: 3,
  optimalCircle: 8, optimalStar: 13,
  prompt: `一只不透光的收纳箱里混放着三种材质的徽章，每种材质的徽章又分为两种边缘样式（波纹边和锯齿边，通过触摸能够辨别边缘样式，但无法辨别材质）。箱内各类徽章的数量分布如下：

| 边缘样式 | 铜质 | 银质 | 铝质 |
| :---: | :---: | :---: | :---: |
| 波纹边 | 8 | 10 | 7 |
| 锯齿边 | 6 | 9 | 3 |

按照活动规则，参赛者须事先确定自己要摸取的徽章总数。请问至少需要摸出多少枚，才能确保所得徽章中存在边缘样式不同的铜质徽章和银质徽章？（波纹边铜质徽章搭配锯齿边银质徽章，或锯齿边铜质徽章搭配波纹边银质徽章，均视为符合要求）

只需给出最终结果：X（X 为所求的最少枚数，使用整数表示）。`,
};

export const DOT_MATRIX_CHALLENGE: CandyChallenge = {
  id: "dot_matrix",
  template: "dot_matrix",
  expectedAnswer: 21,
  maxReasoningTokens: DOT_MATRIX_LIMIT,
  prompt: `一块点阵屏上有三个两位数。由背面看是下面这样，1亮0灭。请从正面按“左边的数加中间的数再减右边的数”计算，只写整数。
01110001110001000000100001110001111
10001010001001100000110000001010000
10001010000001010000100000001010000
11110001000001001000100001111001110
10000000100011111000100010001010000
10000000010001000000100010001010000
01110011111001000001110001110001111`,
};

export const CANDY_TEMPLATES = {
  candy: { label: "糖果", description: "糖果题原版" },
  badge: { label: "徽章", description: "糖果题变体，可绕过通过关键词匹配的作弊", challenge: BADGE_CHALLENGE },
  dot_matrix: { label: "点阵", description: "这是一种专门用来测试 6.3astra 的测试方案", challenge: DOT_MATRIX_CHALLENGE },
} satisfies Record<CandyTemplate, { label: string; description: string; challenge?: CandyChallenge }>;

export function candyTemplateLabel(template: CandyTemplate = "candy"): string {
  return CANDY_TEMPLATES[template]?.label ?? "未知模板";
}

export function supportsDotMatrixTargetEffort(modelName?: string): boolean {
  return getSupportedReasoningEfforts(modelName).includes(DOT_MATRIX_REASONING_EFFORT);
}

export function resolveDotMatrixReasoningEffort(
  modelName?: string,
  customEffort?: string
): ReasoningEffortLevel {
  if (supportsDotMatrixTargetEffort(modelName)) {
    return DOT_MATRIX_REASONING_EFFORT;
  }
  if (
    customEffort &&
    getSupportedReasoningEfforts(modelName).includes(customEffort as ReasoningEffortLevel)
  ) {
    return customEffort as ReasoningEffortLevel;
  }
  return resolveReasoningEffortAtMost(modelName, DOT_MATRIX_REASONING_EFFORT);
}

export function formatDotMatrixReasoningNotice(
  effort: ReasoningEffortLevel,
  modelName?: string
): string {
  if (supportsDotMatrixTargetEffort(modelName)) {
    return `点阵测试强制使用 ${DOT_MATRIX_REASONING_EFFORT}，期间不可调整`;
  }
  const modelLabel = modelName?.trim() || "当前模型";
  return `${modelLabel} 不支持 ${DOT_MATRIX_REASONING_EFFORT}，已选为 ${effort}，可自定义调整`;
}
