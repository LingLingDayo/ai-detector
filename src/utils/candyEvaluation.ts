import type {
  CandyChallenge,
  CandyAnalysisResult,
  CandyHistoryItem,
  CandyStepDiagnostic,
  ProbeStepItem,
  StatusAlertInfo,
} from "../types";
import type { SingleCandyRunResult } from "../services/candyRunner";
import { maskApiKey } from "./pelicanFormatters";

export const CANDY_PASS_THRESHOLD = 2;

export function candyPassRule(count: number): string {
  return count === 1 ? "单题达标即通过" : `${count} 题中至少 ${CANDY_PASS_THRESHOLD} 题达标即通过`;
}

export function candyVerdict(passed: boolean | null): string {
  return passed === null ? "无法判定" : passed ? "测试通过" : "测试未通过";
}

export function candyStepVerdict(d: CandyStepDiagnostic): string {
  if (!d.answer) return "请求失败";
  if (d.isCorrect === null) return "无法判定";
  if (d.template !== "dot_matrix") return d.isCorrect ? "回答正确" : "回答错误";
  if (d.isCorrect) return "通过";
  if (d.modelAnswer === null || d.answer.trim() !== String(d.modelAnswer)) return "格式错误";
  return d.modelAnswer === d.expectedAnswer ? "用量超限" : "回答错误";
}

export function createInitialCandySteps(challenges: CandyChallenge[]): ProbeStepItem[] {
  return challenges.map((ch, id) => ({
    id,
    state: "pending",
    stateText: "待测试",
    statText: `答案: ${ch.expectedAnswer}`,
    template: ch.template ?? "candy",
    prompt: ch.prompt,
    expectedAnswer: ch.expectedAnswer,
    optimalCircle: ch.optimalCircle,
    optimalStar: ch.optimalStar,
    maxReasoningTokens: ch.maxReasoningTokens,
  }));
}

export function candyStepFromDiagnostic(d: CandyStepDiagnostic): ProbeStepItem {
  const modelAnswer = d.modelAnswer !== null ? `答 ${d.modelAnswer}` : "未识别";
  const usage = d.reasoningTokens === undefined ? "用量未知" : `${d.reasoningTokens} token`;
  return {
    ...d,
    id: d.index,
    template: d.template ?? "candy",
    state: d.isCorrect ? "done" : "error",
    stateText: candyStepVerdict(d),
    statText: !d.answer ? `答案: ${d.expectedAnswer}`
      : d.template === "dot_matrix" ? `${modelAnswer} · ${usage}`
      : d.isCorrect ? `${modelAnswer} · 正确` : `${modelAnswer} (正确 ${d.expectedAnswer})`,
  };
}

export function formatCandyStepResult(
  index: number,
  challenge: CandyChallenge,
  res: SingleCandyRunResult
): ProbeStepItem {
  return candyStepFromDiagnostic({
    ...challenge,
    index,
    modelAnswer: res.extractedAnswer,
    isCorrect: res.isCorrect,
    reasoningTokens: res.reasoningTokens,
    answer: res.finalResponseText || undefined,
    durationMs: res.durationMs,
    error: res.error,
  });
}

export function createFailedCandyStep(
  index: number,
  challenge: CandyChallenge,
  error = "请求中断或未获取到结果",
  stateText = "请求失败"
): ProbeStepItem {
  return {
    ...candyStepFromDiagnostic({ ...challenge, index, modelAnswer: null, isCorrect: null, error }),
    stateText,
  };
}

export function createCancelledCandySteps(steps: ProbeStepItem[]): ProbeStepItem[] {
  return steps.map((s) => {
    if (s.state === "working" || s.state === "pending") {
      return {
        ...s,
        state: "cancelled",
        stateText: "已取消",
        statText: s.expectedAnswer !== undefined ? `答案: ${s.expectedAnswer}` : "已中断",
      };
    }
    return s;
  });
}

export function candyStatusAlert(steps: ProbeStepItem[]): StatusAlertInfo | null {
  const errors = steps.filter(s => s.state === "error" && s.error && (!s.answer || s.isCorrect === null));
  if (!errors.length) return null;
  return {
    message: errors.map(s => `第 ${s.id + 1} 题: ${s.error}`).join("\n"),
    type: errors.some(s => !s.answer) ? "error" : "warning",
  };
}

export function candyStatusDesc(result: CandyAnalysisResult): string {
  const unknown = result.diagnostics.filter(d => d.isCorrect === null).length;
  return [`${result.correctCount}/${result.totalCount} 题达标`, unknown ? `${unknown} 题无法判定` : "", candyPassRule(result.totalCount)]
    .filter(Boolean).join(" · ");
}

export interface CandyFinalEvaluationParams {
  steps: ProbeStepItem[];
  challenges: CandyChallenge[];
  totalCount: number;
  baseUrl: string;
  apiKey: string;
  model: string;
  reasoningEffort?: string;
  configName?: string;
}

export interface CandyFinalEvaluationResult {
  statusTitle: string;
  statusDesc: string;
  statusAlert: StatusAlertInfo | null;
  analysisResult: CandyAnalysisResult;
  historyItemPayload: Omit<CandyHistoryItem, "id" | "createdAt">;
}

export function performCandyFinalEvaluation(
  params: CandyFinalEvaluationParams
): CandyFinalEvaluationResult {
  const {
    steps,
    challenges,
    totalCount,
    baseUrl,
    apiKey,
    model,
    reasoningEffort,
    configName,
  } = params;

  const diagnostics: CandyStepDiagnostic[] = steps.map((s, index) => {
    const { id, ...question } = challenges[index];
    return {
      ...question,
      template: question.template ?? "candy",
      index,
      modelAnswer: s.modelAnswer ?? null,
      isCorrect: s.isCorrect ?? null,
      reasoningTokens: s.reasoningTokens,
      answer: s.answer,
      error: s.error,
      durationMs: s.durationMs,
    };
  });

  const correctCount = diagnostics.filter(d => d.isCorrect).length;
  const scoredCount = diagnostics.filter(d => d.isCorrect !== null).length;
  const threshold = totalCount === 1 ? 1 : CANDY_PASS_THRESHOLD;
  // 只有未判定的题可能改变最终结论时，整组才无法判定。
  const passed = correctCount >= threshold ? true
    : correctCount + (totalCount - scoredCount) < threshold ? false : null;
  const accuracy = scoredCount ? correctCount / scoredCount : null;

  const validDurations = diagnostics
    .map((d) => d.durationMs || 0)
    .filter((ms) => ms > 0);
  const totalDurationMs = validDurations.reduce((sum, v) => sum + v, 0);
  const avgDurationMs =
    validDurations.length > 0 ? Math.round(totalDurationMs / validDurations.length) : 0;

  const analysisResult: CandyAnalysisResult = {
    template: diagnostics[0].template,
    passed,
    correctCount,
    totalCount,
    accuracy,
    avgDurationMs,
    totalDurationMs,
    diagnostics,
  };

  const historyItemPayload: Omit<CandyHistoryItem, "id" | "createdAt"> = {
    configName: configName?.trim() || undefined,
    baseUrl,
    apiKey: maskApiKey(apiKey),
    modelName: model,
    reasoningEffort: reasoningEffort || "high",
    ...analysisResult,
  };

  return {
    statusTitle: `${model.trim()} ${candyVerdict(passed)}`.trim(),
    statusDesc: candyStatusDesc(analysisResult),
    statusAlert: candyStatusAlert(steps),
    analysisResult,
    historyItemPayload,
  };
}
