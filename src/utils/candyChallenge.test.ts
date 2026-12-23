import { describe, expect, it } from "vitest";
import { BADGE_CHALLENGE, DOT_MATRIX_CHALLENGE } from "../data/candyTemplates";
import { evaluateCandyChallenge, solveCandyCounts } from "./candyChallenge";

describe("徽章模板", () => {
  it("题面数量与最优分配对应", () => {
    expect(BADGE_CHALLENGE.prompt).toContain("| 波纹边 | 8 | 10 | 7 |");
    expect(BADGE_CHALLENGE.prompt).toContain("| 锯齿边 | 6 | 9 | 3 |");
    expect(BADGE_CHALLENGE).toMatchObject(solveCandyCounts(8, 10, 7, 6, 9, 3));
  });

  it.each(["21", "最终结果：21", "21 枚", "21枚徽章。", "结果为 21 个徽章",
    "先取 8 枚，再取 13 枚。\n最终结果：21 枚", "**最终结果**：**21**", "最终结果：**21** 枚", "\\boxed{21}"])(
    "识别明确答案 %s", async (answer) => {
      expect(await evaluateCandyChallenge(BADGE_CHALLENGE, answer))
        .toMatchObject({ extractedAnswer: 21, isCorrect: true });
    }
  );

  it.each(["最终结果：20枚", "最终结果：21枚或22枚", "最终结果：21.5 枚", "取21枚徽章试试", "最终结果：21\n22", "2**1"])(
    "不接受错误答案或模糊数字 %s", async (answer) => {
      expect((await evaluateCandyChallenge(BADGE_CHALLENGE, answer)).isCorrect).toBe(false);
    }
  );
});

describe("点阵模板", () => {
  it("保留七行三十五列的点阵", () => {
    const rows = DOT_MATRIX_CHALLENGE.prompt.split("\n").slice(1);
    expect(rows).toHaveLength(7);
    rows.forEach(row => expect(row).toMatch(/^[01]{35}$/));
  });

  it.each([
    ["21", 0, true], [" 21\n", 210, true], ["21", 211, false],
    ["最终答案：21", 210, false], ["**21**", 0, false], ["21。", 0, false],
    ["21\n21", 0, false], ["021", 120, false], ["22", 10, false],
  ] as const)("回答 %s、推理用量 %i", async (answer, tokens, expected) => {
    const result = await evaluateCandyChallenge(DOT_MATRIX_CHALLENGE, answer, tokens);
    expect(result).toMatchObject({ isCorrect: expected, reasoningTokens: tokens });
    if (!expected) expect(result.error).toBeTruthy();
  });

  it.each([undefined, -1, 1.2, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1])(
    "推理用量 %s 无效时任何回答都无法判定", async (tokens) => {
      for (const answer of ["21", "22", "最终答案：21"]) {
        const result = await evaluateCandyChallenge(DOT_MATRIX_CHALLENGE, answer, tokens);
        expect(result.isCorrect).toBeNull();
        expect(result.reasoningTokens).toBeUndefined();
      }
    }
  );
});
