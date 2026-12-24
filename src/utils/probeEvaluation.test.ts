import { describe, expect, it } from "vitest";
import {
  describeProbeDecision,
  formatBankBuiltDate,
  formatDominanceRatio,
  formatProbeCopySummary,
} from "./probeEvaluation";
import type { GlobalAnalysisResult } from "./fingerprint";

function createBaseAnalysis(): GlobalAnalysisResult {
  return {
    prediction: "gpt-6.3-astra",
    prediction_name: "GPT-6.3 Astra",
    probability: 0.62,
    used_outputs: 3,
    results: [
      {
        model: "gpt-6.3-astra",
        display_name: "GPT-6.3 Astra",
        probability: 0.62,
        profile_similarity: 0.84,
        score: 1.5,
        family: "gpt",
        family_name: "GPT",
      },
      {
        model: "gpt-6.2-astra",
        display_name: "GPT-6.2 Astra",
        probability: 0.18,
        profile_similarity: 0.78,
        score: 0.9,
        family: "gpt",
        family_name: "GPT",
      },
    ],
    diagnostics: [
      { index: 0, parsed_numbers: 320, minimum_numbers: 180, accepted: true },
      { index: 1, parsed_numbers: 315, minimum_numbers: 180, accepted: true },
      { index: 2, parsed_numbers: 310, minimum_numbers: 180, accepted: true },
    ],
    calibration: { queries: "3", beta: 1, cv_accuracy: null },
    family_prediction: "gpt",
    family_prediction_name: "GPT",
    family_probability: 0.8,
    family_probabilities: [{ family: "gpt", display_name: "GPT", probability: 0.8 }],
    method: "Absolute-Dominance v6",
  };
}

describe("probeEvaluation open-set view helpers", () => {
  it("preserves legacy closed-set behavior when decision is absent", () => {
    const legacy = createBaseAnalysis();
    const view = describeProbeDecision(legacy);

    expect(view.isV6).toBe(false);
    expect(view.accepted).toBe(true);
    expect(view.conclusionTitle).toBe("GPT-6.3 Astra");
    expect(view.candidateRows).toHaveLength(2);
    expect(view.candidateRows[0].isAcceptedWinner).toBe(true);
    expect(view.candidateRows.some((row) => row.isUnknown)).toBe(false);

    const summary = formatProbeCopySummary(legacy, null, "test-model");
    expect(summary).toContain("判定模型: GPT-6.3 Astra (62.0%)");
    expect(summary).not.toContain("未知来源");
  });

  it("renders v6 accepted decision with unknown row and passing gates", () => {
    const accepted = Object.assign(createBaseAnalysis(), {
      decision: "accept" as const,
      accepted_model: "gpt-6.3-astra",
      accepted_model_name: "GPT-6.3 Astra",
      unknown_probability: 0.2,
      known_total_probability: 0.8,
      runner_up_candidate: "gpt-6.2-astra",
      runner_up_probability: 0.18,
      rival_dominance_ratio: 3.444,
      unknown_dominance_ratio: 3.1,
      decision_checks: { tau_abs: true, dom_rival: true, dom_u: true },
      operating_point: "default",
      thresholds: { tau_abs: 0.46, dom_rival: 1.65, dom_u: 1.4 },
      operating_points: {
        default: { id: "default", label: "默认平衡档", tau_abs: 0.46, dom_rival: 1.65, dom_u: 1.4 },
      },
    });

    const view = describeProbeDecision(accepted);
    expect(view.isV6).toBe(true);
    expect(view.accepted).toBe(true);
    expect(view.conclusionTitle).toBe("GPT-6.3 Astra");
    expect(view.operatingPointLabel).toBe("默认平衡档");
    expect(view.runnerUpName).toBe("GPT-6.2 Astra");
    expect(view.failedGateNames).toEqual([]);
    expect(view.candidateRows.map((row) => row.displayName)).toEqual([
      "GPT-6.3 Astra",
      "未知来源",
      "GPT-6.2 Astra",
    ]);
    expect(view.candidateRows[0].isAcceptedWinner).toBe(true);
    expect(view.candidateRows[1].isUnknown).toBe(true);
    expect(view.candidateRows[2].isAcceptedWinner).toBe(false);

    const summary = formatProbeCopySummary(accepted, null, "test-model");
    expect(summary).toContain("归因结论: GPT-6.3 Astra (默认平衡档)");
    expect(summary).toContain("未知来源: 20.0%");
    expect(summary).toContain("首选概率: 62.0%");
  });

  it("renders v6 reject decision without crowning top candidate and avoids rounding false-pass", () => {
    const rejected = Object.assign(createBaseAnalysis(), {
      probability: 0.4596,
      results: [
        { ...createBaseAnalysis().results[0], probability: 0.4596 },
        { ...createBaseAnalysis().results[1], probability: 0.24 },
      ],
      decision: "reject" as const,
      accepted_model: null,
      accepted_model_name: "拒绝归因（未达显著优势阈值）",
      reject_reason: "below_absolute_probability_floor",
      reject_reason_zh: "首选概率约为 45.96%，未达到 46%",
      unknown_probability: 0.3004,
      known_total_probability: 0.6996,
      runner_up_candidate: { model: "gpt-6.2-astra", model_name: "GPT-6.2 Astra", probability: 0.24 },
      runner_up_probability: 0.24,
      rival_dominance_ratio: 1.915,
      unknown_dominance_ratio: 1.53,
      decision_checks: { tau_abs: false, dom_rival: true, dom_u: true },
      operating_point: "default",
      thresholds: { tau_abs: 0.46, dom_rival: 1.65, dom_u: 1.4 },
    });

    const view = describeProbeDecision(rejected);
    expect(view.isV6).toBe(true);
    expect(view.accepted).toBe(false);
    expect(view.conclusionTitle).toBe("暂不归因");
    expect(view.rejectReason).toContain("45.96%");
    expect(view.failedGateNames).toEqual(["首选概率"]);
    expect(view.gates[0].actualText).toBe("略低于 46.0%");
    expect(view.candidateRows.every((row) => !row.isAcceptedWinner)).toBe(true);

    const summary = formatProbeCopySummary(rejected, null, "test-model");
    expect(summary).toContain("归因结论: 暂不归因 (默认平衡档)");
    expect(summary).toContain("略低于 46.0%");
    expect(summary).toContain("拒判原因:");
  });

  it("formats large dominance ratios and ISO built_at dates safely", () => {
    expect(formatDominanceRatio(1250)).toBe("≥ 1000×");
    expect(formatDominanceRatio(1.6542)).toBe("1.654×");
    expect(formatBankBuiltDate("2026-12-23T06:52:19.315977+00:00")).toBe("2026.12.23");
    expect(formatBankBuiltDate("")).toBe("");
  });
});
