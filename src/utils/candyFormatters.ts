import type { CandyAnalysisResult, CandyStepDiagnostic } from "../types";
import { candyTemplateLabel } from "../data/candyTemplates";
import { candyStepVerdict, candyVerdict } from "./candyEvaluation";
import { formatDurationMs } from "./connectionMetrics";
import { formatHistoryTime } from "./pelicanFormatters";

export function candyAccuracy(accuracy: number | null, decimals = 1): string {
  return accuracy === null ? "—" : `${(accuracy * 100).toFixed(decimals)}%`;
}

export function candyUsage(d: CandyStepDiagnostic): string {
  return `推理 ${d.reasoningTokens ?? "未知"} / ${d.maxReasoningTokens} token`;
}

export function candyDetail(d: CandyStepDiagnostic): string {
  const label = candyTemplateLabel(d.template);
  const answer = d.template === "dot_matrix" ? d.answer?.trim() : d.modelAnswer;
  return [
    `第 ${d.index + 1} 题（${label}）`,
    `答案 ${d.expectedAnswer} / 回答 ${answer ?? "未识别"}`,
    d.template === "dot_matrix" ? candyUsage(d) : "",
    candyStepVerdict(d),
    d.error,
  ].filter(Boolean).join(" · ");
}

export function candySummary(result: CandyAnalysisResult, modelName: string, createdAt?: number): string {
  return [
    "【糖果测试诊断结果】",
    `调用模型  ${modelName}`,
    `测试结论  ${candyVerdict(result.passed)}（${result.correctCount}/${result.totalCount} 题达标，已判定题目达标率 ${candyAccuracy(result.accuracy)}）`,
    `平均耗时  ${formatDurationMs(result.avgDurationMs)}`,
    ...result.diagnostics.map(candyDetail),
    `测试时间  ${formatHistoryTime(createdAt)}`,
  ].join("\n");
}
