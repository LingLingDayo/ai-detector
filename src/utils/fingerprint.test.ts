import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  UNIFIED_BANK_SCHEMA,
  V6_PORTABLE_SCHEMA,
  OPERATING_POINTS,
  validateV6Bank,
  parseNumbers,
  countNumbers,
  evaluateSelectiveDecision,
  analyzeGlobalOutputs,
  type UnifiedBank,
} from "./fingerprint";
import { generateChallenges, generateSingleChallenge } from "./challenge";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dataDir = path.resolve(__dirname, "../data");

function loadJsonBank(fileName: string): UnifiedBank {
  return JSON.parse(fs.readFileSync(path.resolve(dataDir, fileName), "utf-8")) as UnifiedBank;
}

function makeDeterministicSequence(length: number, seed: number): string {
  const values: number[] = [];
  let state = seed >>> 0;
  for (let i = 0; i < length; i += 1) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    values.push((state % 355) + 1);
  }
  return values.join(", ");
}

describe("fingerprint v6", () => {
  it("真实 unified_bank / claude_bank / gpt_bank 均通过 validateV6Bank 校验", () => {
    const unified = loadJsonBank("unified_bank.json");
    const claude = loadJsonBank("claude_bank.json");
    const gpt = loadJsonBank("gpt_bank.json");

    expect(validateV6Bank(unified)).toEqual({ ok: true });
    expect(unified.schema).toBe(UNIFIED_BANK_SCHEMA);
    expect(unified.v6_portable.schema).toBe(V6_PORTABLE_SCHEMA);
    expect(unified.models).toHaveLength(23);
    expect(unified.models.some((m) => m.id === "gpt-6.3-astra")).toBe(true);

    // claude_bank.json has M=10 while psi_splines has key "9" referenced by all vmfs
    expect(validateV6Bank(claude)).toEqual({ ok: true });
    expect(claude.models).toHaveLength(10);
    expect(Object.keys(claude.v6_portable.psi_splines)).toEqual(["9"]);

    expect(validateV6Bank(gpt)).toEqual({ ok: true });
    expect(gpt.models).toHaveLength(13);
    expect(gpt.models.some((m) => m.id === "gpt-6.3-astra")).toBe(true);
  });

  it("validateV6Bank 拒绝 v5 robust-only 与损坏的 v6_portable 数据", () => {
    const v5Bank = {
      schema: "robust-number-fingerprint-bank",
      built_at: "2026-10-09T00:00:00Z",
      models: [{ id: "gpt-5.4", counts: [] }],
      calibration: { "1": { beta: 1, cv_accuracy: 0.8 } },
      robust: { hellinger: {} },
    };
    const v5Res = validateV6Bank(v5Bank);
    expect(v5Res.ok).toBe(false);

    const unified = loadJsonBank("unified_bank.json");

    const badSchema = structuredClone(unified);
    badSchema.v6_portable.schema = "broken";
    expect(validateV6Bank(badSchema).ok).toBe(false);

    const badM = structuredClone(unified);
    badM.v6_portable.M = 999;
    expect(validateV6Bank(badM).ok).toBe(false);

    const missingSource = structuredClone(unified);
    missingSource.v6_portable.present_sources[0] = "unknown-model";
    expect(validateV6Bank(missingSource).ok).toBe(false);

    const missingTensor = structuredClone(unified) as unknown as Record<string, Record<string, unknown>>;
    delete missingTensor.v6_portable.hazard;
    expect(validateV6Bank(missingTensor).ok).toBe(false);

    const badSplineRef = structuredClone(unified);
    badSplineRef.v6_portable.vmfs[0].r = 999;
    expect(validateV6Bank(badSplineRef).ok).toBe(false);

    const dupModel = structuredClone(unified);
    dupModel.models[1].id = dupModel.models[0].id;
    expect(validateV6Bank(dupModel).ok).toBe(false);

    const badCal = structuredClone(unified);
    badCal.calibration["2"].beta = -1;
    expect(validateV6Bank(badCal).ok).toBe(false);

    const badCv = structuredClone(unified);
    (badCv.calibration["1"] as unknown as Record<string, unknown>).cv_accuracy = "high";
    expect(validateV6Bank(badCv).ok).toBe(false);
  });

  it("analyzeGlobalOutputs 能解码真实 unified_bank 并返回完整 v6 开放集结构", () => {
    const unified = loadJsonBank("unified_bank.json");
    const outputs = [
      { text: makeDeterministicSequence(320, 101), expected_count: 320 },
      { text: makeDeterministicSequence(315, 202), expected_count: 315 },
      { text: makeDeterministicSequence(330, 303), expected_count: 330 },
    ];

    const res = analyzeGlobalOutputs(outputs, unified);
    expect(res.used_outputs).toBe(3);
    expect(res.results).toHaveLength(23);
    expect(res.decision === "accept" || res.decision === "reject").toBe(true);
    expect(res.operating_point).toBe("default");
    expect(res.operating_points).toEqual(OPERATING_POINTS);
    expect(res.decision_checks).toEqual({
      tau_abs: expect.any(Boolean),
      dom_rival: expect.any(Boolean),
      dom_u: expect.any(Boolean),
    });
    expect(typeof res.unknown_probability).toBe("number");
    expect(typeof res.known_total_probability).toBe("number");
    expect((res.unknown_probability ?? 0) + (res.known_total_probability ?? 0)).toBeCloseTo(1, 10);
    expect(typeof res.rival_dominance_ratio).toBe("number");
    expect(typeof res.unknown_dominance_ratio).toBe("number");
    expect(typeof res.in_library_probability).toBe("number");
    expect(typeof res.results[0].in_library_probability).toBe("number");
    expect(res.diagnostics).toHaveLength(3);
    expect(res.diagnostics[0].accepted).toBe(true);
    if (res.decision === "reject") {
      expect(typeof res.reject_reason).toBe("string");
      expect(typeof res.reject_reason_zh).toBe("string");
      expect(res.accepted_model).toBeNull();
    } else {
      expect(res.accepted_model).toBe(res.prediction);
    }

    const strictRes = analyzeGlobalOutputs(outputs, unified, { operating_point: "strict" });
    expect(strictRes.operating_point).toBe("strict");
    expect(strictRes.thresholds).toEqual({
      tau_abs: OPERATING_POINTS.strict.tau_abs,
      dom_rival: OPERATING_POINTS.strict.dom_rival,
      dom_u: OPERATING_POINTS.strict.dom_u,
    });
  });

  it("analyzeGlobalOutputs 拒绝非法银行与无效输出", () => {
    const unified = loadJsonBank("unified_bank.json");
    expect(() =>
      analyzeGlobalOutputs([{ text: "1 2 3", expected_count: 320 }], unified)
    ).toThrow(/没有可用回答/);

    const legacyBank = {
      models: [{ id: "m1", display_name: "M1", counts: [] }],
      calibration: {},
      robust: {},
    } as unknown as UnifiedBank;
    expect(() =>
      analyzeGlobalOutputs([{ text: makeDeterministicSequence(320, 1), expected_count: 320 }], legacyBank)
    ).toThrow(/指纹库无效/);
  });

  it("parseNumbers / countNumbers / evaluateSelectiveDecision 行为符合预期", () => {
    const parsed = parseNumbers("说明文本 1 2 3 继续输出: 10, 20, 355, 400, 0, 12 结束");
    expect(parsed).toEqual([10, 20, 355, 12]);

    const counts = countNumbers([1, 1, 355]);
    expect(counts).toHaveLength(355);
    expect(counts[0]).toBe(2);
    expect(counts[354]).toBe(1);

    const accepted = evaluateSelectiveDecision([0.75, 0.15], 0.1, ["m1", "m2"]);
    expect(accepted.decision).toBe("accept");
    expect(accepted.predicted_source).toBe("m1");
    expect(accepted.reject_reason_zh).toBeNull();
    expect(accepted.decision_checks).toEqual({ tau_abs: true, dom_rival: true, dom_u: true });

    const rejected = evaluateSelectiveDecision([0.3, 0.25], 0.45, ["m1", "m2"]);
    expect(rejected.decision).toBe("reject");
    expect(rejected.predicted_source).toBeNull();
    expect(rejected.reject_reason).toBe("outside_library_or_incompatible");
    expect(typeof rejected.reject_reason_zh).toBe("string");
    expect(rejected.decision_checks.dom_u).toBe(false);
  });
});

describe("challenge", () => {
  it("generateChallenges 使用 308..342 范围且同批不重复文案与长度", () => {
    const batch = generateChallenges(3);
    expect(batch).toHaveLength(3);

    const lengths = batch.map((c) => c.expected_count);
    expect(new Set(lengths).size).toBe(3);
    for (const len of lengths) {
      expect(len).toBeGreaterThanOrEqual(308);
      expect(len).toBeLessThanOrEqual(342);
    }

    const openings = batch.map((c) => c.prompt.split("。")[0]);
    const secondSentences = batch.map((c) => c.prompt.split("。")[1]);
    expect(new Set(openings).size).toBe(3);
    expect(new Set(secondSentences).size).toBe(3);

    for (const ch of batch) {
      expect(ch.id.startsWith("probe-")).toBe(true);
      expect(ch.prompt).toContain(String(ch.expected_count));
    }
  });

  it("generateSingleChallenge 保持 308..342 范围并避开 excludeLengths", () => {
    const excluded = Array.from({ length: 34 }, (_, i) => 308 + i);
    const ch = generateSingleChallenge(1, excluded);
    expect(ch.expected_count).toBe(342);
    expect(ch.id.startsWith("probe-2-")).toBe(true);
    expect(ch.prompt).toContain("342");
  });
});
