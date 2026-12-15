import { describe, expect, it } from "vitest";
import { formatThinkingDuration, maskApiKey } from "./pelicanFormatters";

describe("maskApiKey", () => {
  it("空值返回占位符，长度不足 4 位时全部隐藏", () => {
    expect(maskApiKey(undefined)).toBe("-");
    expect(maskApiKey("")).toBe("-");
    expect(maskApiKey("   ")).toBe("****");
    expect(maskApiKey("abc")).toBe("****");
  });

  it("长度不足 12 位时等比例缩减首尾明文并保证至少隐藏 3 位", () => {
    const cases: Array<[string, string]> = [
      ["abcd", "a****"],
      ["abcde", "a****e"],
      ["abcdef", "ab****f"],
      ["abcdefg", "ab****fg"],
      ["abcdefgh", "abc****fg"],
      ["abcdefghi", "abc****ghi"],
      ["abcdefghij", "abcd****ghi"],
      ["abcdefghijk", "abcd****hijk"],
      ["abcdefghijkl", "abcde****ijkl"],
    ];

    for (const [apiKey, expected] of cases) {
      expect(maskApiKey(apiKey)).toBe(expected);
    }
  });

  it("长度充足时显示前 5 位与后 4 位", () => {
    expect(maskApiKey("sk-proj-1234567890abcdef")).toBe("sk-pr****cdef");
  });
});

describe("formatThinkingDuration", () => {
  it("当耗时为 0、负数或非有效数值时返回空字符串", () => {
    expect(formatThinkingDuration(undefined)).toBe("");
    expect(formatThinkingDuration(Number.NaN)).toBe("");
    expect(formatThinkingDuration(-10)).toBe("");
    expect(formatThinkingDuration(0)).toBe("");
    expect(formatThinkingDuration(0.4)).toBe("");
  });

  it("当耗时大于 0 且小于 1000ms 时显示毫秒", () => {
    expect(formatThinkingDuration(1)).toBe("1ms");
    expect(formatThinkingDuration(50)).toBe("50ms");
    expect(formatThinkingDuration(999)).toBe("999ms");
    expect(formatThinkingDuration(999.9)).toBe("999ms");
  });

  it("当耗时大于等于 1000ms 时显示整秒", () => {
    expect(formatThinkingDuration(1000)).toBe("1s");
    expect(formatThinkingDuration(1999)).toBe("1s");
    expect(formatThinkingDuration(12500)).toBe("12s");
  });
});
