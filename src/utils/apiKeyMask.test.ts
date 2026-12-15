import { describe, expect, it } from "vitest";
import { splitApiKeyForMask } from "./apiKeyMask";

describe("splitApiKeyForMask", () => {
  it("空字符串与纯空白返回空结果", () => {
    expect(splitApiKeyForMask(undefined)).toEqual({ head: "", tail: "", hiddenCount: 0 });
    expect(splitApiKeyForMask("   ")).toEqual({ head: "", tail: "", hiddenCount: 0 });
  });

  it("长度充足时保留前 5 后 4 并隐藏其余字符", () => {
    expect(splitApiKeyForMask("sk-proj-1234567890abcdef")).toEqual({
      head: "sk-pr",
      tail: "cdef",
      hiddenCount: 15,
    });
  });

  it("长度不足时等比例缩减明文且隐藏数量不少于 3", () => {
    expect(splitApiKeyForMask("abc")).toEqual({ head: "", tail: "", hiddenCount: 3 });
    expect(splitApiKeyForMask("abcd")).toEqual({ head: "a", tail: "", hiddenCount: 3 });
    expect(splitApiKeyForMask("abcde")).toEqual({ head: "a", tail: "e", hiddenCount: 3 });
    expect(splitApiKeyForMask("abcdefghijkl")).toEqual({
      head: "abcde",
      tail: "ijkl",
      hiddenCount: 3,
    });
  });
});
