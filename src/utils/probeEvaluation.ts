import type { Challenge } from "./challenge";
import type {
  ProbeStepItem,
  StatusAlertInfo,
  ProbeHistoryItem,
} from "../types";
import {
  analyzeGlobalOutputs,
  type UnifiedBank,
  type ProbeOutputItem,
  type GlobalAnalysisResult,
} from "./fingerprint";
import type { SingleProbeResult } from "../services/probeRunner";
import { formatHistoryTime, maskApiKey } from "./pelicanFormatters";

export interface ProbeDecisionGate {
  key: "tau_abs" | "dom_rival" | "dom_u";
  name: string;
  actualText: string;
  minimumText: string;
  passed: boolean;
}

export interface ProbeCandidateRow {
  key: string;
  model: string | null;
  displayName: string;
  familyName: string;
  probability: number;
  profileSimilarity: number | null;
  isUnknown: boolean;
  isAcceptedWinner: boolean;
}

export interface ProbeDecisionView {
  isV6: boolean;
  accepted: boolean;
  conclusionTitle: string;
  operatingPointLabel: string;
  topModelName: string;
  topProbability: number;
  runnerUpName: string;
  runnerUpProbability: number | null;
  unknownProbability: number | null;
  knownTotalProbability: number | null;
  rivalDominanceRatio: number | null;
  unknownDominanceRatio: number | null;
  rejectReason: string | null;
  gates: ProbeDecisionGate[];
  failedGateNames: string[];
  candidateRows: ProbeCandidateRow[];
}

const OPERATING_POINT_LABELS: Record<string, string> = {
  relaxed: "宽松召回档",
  default: "默认平衡档",
  strict: "严格高精档",
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readFiniteNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  return null;
}

export function formatProbePercent(val: number): string {
  return `${(val * 100).toFixed(1)}%`;
}

export function formatDominanceRatio(val: number): string {
  return val >= 1000 ? "≥ 1000×" : `${val.toFixed(3)}×`;
}

export function formatBankBuiltDate(builtAt?: string): string {
  if (!builtAt) return "";
  const match = builtAt.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (match) {
    return `${match[1]}.${match[2]}.${match[3]}`;
  }
  const timestamp = Date.parse(builtAt);
  if (!Number.isFinite(timestamp)) return builtAt;
  const date = new Date(timestamp);
  const pad = (n: number) => (n < 10 ? `0${n}` : `${n}`);
  return `${date.getFullYear()}.${pad(date.getMonth() + 1)}.${pad(date.getDate())}`;
}

function resolveOperatingPointLabel(analysis: GlobalAnalysisResult): string {
  const opKey = analysis.operating_point;
  if (!opKey) return "";
  const opPoints: unknown = analysis.operating_points;
  if (isRecord(opPoints) && Object.prototype.hasOwnProperty.call(opPoints, opKey)) {
    const entry = opPoints[opKey];
    if (isRecord(entry) && typeof entry.label === "string" && entry.label.trim()) {
      return entry.label.trim();
    }
  }
  return Object.prototype.hasOwnProperty.call(OPERATING_POINT_LABELS, opKey)
    ? OPERATING_POINT_LABELS[opKey]
    : opKey;
}

function resolveRunnerUp(analysis: GlobalAnalysisResult): {
  name: string;
  probability: number | null;
} {
  const results = analysis.results || [];
  const raw = analysis.runner_up_candidate;
  const explicitProb = readFiniteNumber(analysis.runner_up_probability);

  if (isRecord(raw)) {
    const modelId = typeof raw.model === "string" ? raw.model : null;
    const matched = modelId ? results.find((r) => r.model === modelId) : undefined;
    const name =
      (typeof raw.model_name === "string" && raw.model_name.trim()) ||
      matched?.display_name ||
      modelId ||
      "—";
    const probability = explicitProb ?? readFiniteNumber(raw.probability);
    return { name, probability };
  }

  if (typeof raw === "string" && raw.trim()) {
    const matched = results.find((r) => r.model === raw);
    return {
      name: matched?.display_name || raw,
      probability: explicitProb ?? results[1]?.probability ?? null,
    };
  }

  const fallback = results[1];
  return {
    name: fallback?.display_name || "—",
    probability: explicitProb ?? fallback?.probability ?? null,
  };
}

function resolveDecisionGates(analysis: GlobalAnalysisResult): ProbeDecisionGate[] {
  const thresholds = isRecord(analysis.thresholds) ? analysis.thresholds : null;
  if (!thresholds) return [];

  const checks = isRecord(analysis.decision_checks) ? analysis.decision_checks : null;
  const specs: Array<{
    key: "tau_abs" | "dom_rival" | "dom_u";
    name: string;
    value: number | null;
    format: (v: number) => string;
  }> = [
    {
      key: "tau_abs",
      name: "首选概率",
      value: readFiniteNumber(analysis.probability),
      format: formatProbePercent,
    },
    {
      key: "dom_rival",
      name: "首选 / 次选",
      value: readFiniteNumber(analysis.rival_dominance_ratio),
      format: formatDominanceRatio,
    },
    {
      key: "dom_u",
      name: "首选 / 未知",
      value: readFiniteNumber(analysis.unknown_dominance_ratio),
      format: formatDominanceRatio,
    },
  ];

  const gates: ProbeDecisionGate[] = [];
  for (const spec of specs) {
    const threshold = readFiniteNumber(thresholds[spec.key]);
    if (threshold === null || spec.value === null) continue;
    const explicitPass = checks ? checks[spec.key] : undefined;
    const passed =
      typeof explicitPass === "boolean" ? explicitPass : spec.value >= threshold;
    const minimumText = spec.format(threshold);
    const display = spec.format(spec.value);
    const actualText =
      !passed && display === minimumText ? `略低于 ${minimumText}` : display;
    gates.push({
      key: spec.key,
      name: spec.name,
      actualText,
      minimumText,
      passed,
    });
  }
  return gates;
}

export function describeProbeDecision(
  analysis: GlobalAnalysisResult
): ProbeDecisionView {
  const results = analysis.results || [];
  const topModelName = analysis.prediction_name || analysis.prediction;
  const isV6 = analysis.decision === "accept" || analysis.decision === "reject";

  if (!isV6) {
    return {
      isV6: false,
      accepted: true,
      conclusionTitle: topModelName,
      operatingPointLabel: "",
      topModelName,
      topProbability: analysis.probability,
      runnerUpName: results[1]?.display_name || "—",
      runnerUpProbability: results[1]?.probability ?? null,
      unknownProbability: null,
      knownTotalProbability: null,
      rivalDominanceRatio: null,
      unknownDominanceRatio: null,
      rejectReason: null,
      gates: [],
      failedGateNames: [],
      candidateRows: results.map((item, idx) => ({
        key: item.model,
        model: item.model,
        displayName: item.display_name,
        familyName: item.family_name,
        probability: item.probability,
        profileSimilarity: item.profile_similarity,
        isUnknown: false,
        isAcceptedWinner: idx === 0,
      })),
    };
  }

  const accepted =
    analysis.decision === "accept" && Boolean(analysis.accepted_model);
  const conclusionTitle = accepted
    ? analysis.accepted_model_name || topModelName
    : "暂不归因";
  const unknownProbability = readFiniteNumber(analysis.unknown_probability);
  const knownTotalProbability =
    readFiniteNumber(analysis.known_total_probability) ??
    (unknownProbability !== null ? Math.max(0, 1 - unknownProbability) : null);
  const runnerUp = resolveRunnerUp(analysis);
  const gates = resolveDecisionGates(analysis);
  const failedGateNames = gates.filter((g) => !g.passed).map((g) => g.name);

  const candidateRows: ProbeCandidateRow[] = results.map((item) => ({
    key: item.model,
    model: item.model,
    displayName: item.display_name,
    familyName: item.family_name,
    probability: item.probability,
    profileSimilarity: item.profile_similarity,
    isUnknown: false,
    isAcceptedWinner: accepted && item.model === analysis.accepted_model,
  }));

  if (unknownProbability !== null) {
    candidateRows.push({
      key: "__unknown__",
      model: null,
      displayName: "未知来源",
      familyName: "—",
      probability: unknownProbability,
      profileSimilarity: null,
      isUnknown: true,
      isAcceptedWinner: false,
    });
    candidateRows.sort((a, b) => b.probability - a.probability);
  }

  return {
    isV6: true,
    accepted,
    conclusionTitle,
    operatingPointLabel: resolveOperatingPointLabel(analysis),
    topModelName,
    topProbability: analysis.probability,
    runnerUpName: runnerUp.name,
    runnerUpProbability: runnerUp.probability,
    unknownProbability,
    knownTotalProbability,
    rivalDominanceRatio: readFiniteNumber(analysis.rival_dominance_ratio),
    unknownDominanceRatio: readFiniteNumber(analysis.unknown_dominance_ratio),
    rejectReason: !accepted ? analysis.reject_reason_zh || null : null,
    gates,
    failedGateNames,
    candidateRows,
  };
}

export function formatProbeCopySummary(
  analysis: GlobalAnalysisResult,
  historyItem?: ProbeHistoryItem | null,
  fallbackModelName?: string
): string {
  const view = describeProbeDecision(analysis);
  const modelName = historyItem?.modelName || fallbackModelName || "未知模型";
  const familyName =
    historyItem?.familyPredictionName ||
    analysis.family_prediction_name ||
    analysis.family_prediction ||
    "通用系列";
  const used = historyItem?.usedOutputs ?? analysis.used_outputs;
  const timeStr = formatHistoryTime(historyItem?.createdAt || Date.now());

  if (!view.isV6) {
    const predName =
      historyItem?.predictionName ||
      analysis.prediction_name ||
      analysis.prediction;
    const prob = (analysis.probability * 100).toFixed(1);
    return `【模型测试诊断结果】\n调用模型: ${modelName}\n判定模型: ${predName} (${prob}%)\n模型家族: ${familyName}\n有效样本: ${used}/3\n测试时间: ${timeStr}`;
  }

  const lines = [
    "【模型测试诊断结果】",
    `调用模型: ${modelName}`,
    view.operatingPointLabel
      ? `归因结论: ${view.conclusionTitle} (${view.operatingPointLabel})`
      : `归因结论: ${view.conclusionTitle}`,
    `库内首选: ${view.topModelName} (${formatProbePercent(view.topProbability)})`,
    `库内次选: ${view.runnerUpName}${view.runnerUpProbability !== null ? ` (${formatProbePercent(view.runnerUpProbability)})` : ""}`,
  ];

  if (view.unknownProbability !== null) {
    lines.push(`未知来源: ${formatProbePercent(view.unknownProbability)}`);
  }
  if (view.accepted) {
    lines.push(`模型家族: ${familyName}`);
  }
  if (view.rejectReason) {
    lines.push(`拒判原因: ${view.rejectReason}`);
  }
  for (const gate of view.gates) {
    lines.push(
      `${gate.name}: ${gate.actualText}（阈值 ≥ ${gate.minimumText}，${gate.passed ? "通过" : "未通过"}）`
    );
  }
  lines.push(`有效样本: ${used}/3`);
  lines.push(`测试时间: ${timeStr}`);
  return lines.join("\n");
}

export function createInitialSteps(challenges: Challenge[]): ProbeStepItem[] {
  return challenges.map((ch, idx) => ({
    id: idx,
    state: "pending",
    stateText: "待测试",
    statText: `${ch.expected_count} 个数字`,
    prompt: ch.prompt,
    expectedCount: ch.expected_count,
  }));
}

export function formatProbeStepResult(
  index: number,
  challenge: Challenge,
  res: SingleProbeResult
): ProbeStepItem {
  if (res.accepted) {
    return {
      id: index,
      state: "done",
      stateText: "已采纳",
      statText: `${res.parsedNumbers.length} 个数字`,
      prompt: challenge.prompt,
      expectedCount: challenge.expected_count,
      answer: res.finalResponseText,
      parsedNumbers: res.parsedNumbers,
    };
  }
  if (res.parsedNumbers.length > 0) {
    return {
      id: index,
      state: "error",
      stateText: "数字不足",
      statText: `${res.parsedNumbers.length}/${res.minimum}`,
      prompt: challenge.prompt,
      expectedCount: challenge.expected_count,
      answer: res.finalResponseText,
      parsedNumbers: res.parsedNumbers,
      error: res.lastErrMsg,
    };
  }
  return {
    id: index,
    state: "error",
    stateText: "失败",
    statText: "错误",
    prompt: challenge.prompt,
    expectedCount: challenge.expected_count,
    answer: res.finalResponseText || undefined,
    error: res.lastErrMsg,
  };
}

export function createFailedStep(
  index: number,
  challenge: Challenge,
  error = "请求中断或未获取到结果",
  stateText = "失败"
): ProbeStepItem {
  return {
    id: index,
    state: "error",
    stateText,
    statText: "未完成",
    prompt: challenge.prompt,
    expectedCount: challenge.expected_count,
    error,
  };
}

export function createCancelledSteps(steps: ProbeStepItem[]): ProbeStepItem[] {
  return steps.map((s) => {
    if (s.state === "working" || s.state === "pending") {
      return {
        ...s,
        state: "cancelled",
        stateText: "已取消",
        statText: "已中断",
      };
    }
    return s;
  });
}

export function computeProgress(
  steps: ProbeStepItem[],
  totalCount: number
): { completedCount: number; progressPercent: number } {
  const completed = steps.filter(
    (s) => s.state === "done" || s.state === "error"
  ).length;
  return {
    completedCount: completed,
    progressPercent: Math.round((completed / totalCount) * 100),
  };
}

export function computeRunningStatusDesc(
  steps: ProbeStepItem[],
  totalCount: number
): string | null {
  const workingIndices = steps
    .map((s, i) => (s.state === "working" ? i + 1 : null))
    .filter((n): n is number => n !== null);

  if (workingIndices.length === 0) return null;
  if (totalCount > 1 && workingIndices.length === totalCount) {
    return `已同时发起 ${totalCount} 题并发测试请求...`;
  }
  if (workingIndices.length === 1) {
    return `正在测试第 ${workingIndices[0]} 题，请稍候...`;
  }
  return `正在同时测试第 ${workingIndices.join("、")} 题，请稍候...`;
}

export function collectStepErrors(steps: ProbeStepItem[]): string[] {
  return steps
    .map((s, i) => (s.state === "error" && s.error ? `第 ${i + 1} 题: ${s.error}` : null))
    .filter((v): v is string => Boolean(v));
}

export function extractValidOutputs(steps: ProbeStepItem[]): ProbeOutputItem[] {
  const validOutputs: ProbeOutputItem[] = [];
  for (const s of steps) {
    if (s.state === "done" && s.answer) {
      validOutputs.push({
        text: s.answer,
        expected_count: s.expectedCount,
      });
    }
  }
  return validOutputs;
}

export interface FinalEvaluationParams {
  steps: ProbeStepItem[];
  unifiedBank: UnifiedBank;
  totalCount: number;
  baseUrl: string;
  apiKey: string;
  model: string;
  reasoningEffort?: string;
  configName?: string;
}

export interface FinalEvaluationResult {
  statusTitle: string;
  statusDesc: string;
  statusAlert: StatusAlertInfo | null;
  analysisResult: GlobalAnalysisResult | null;
  historyItemPayload: Omit<ProbeHistoryItem, "id" | "createdAt"> | null;
}

export function performFinalEvaluation(
  params: FinalEvaluationParams
): FinalEvaluationResult {
  const {
    steps,
    unifiedBank,
    totalCount,
    baseUrl,
    apiKey,
    model,
    reasoningEffort,
    configName,
  } = params;

  const validOutputs = extractValidOutputs(steps);
  const allErrors = collectStepErrors(steps);

  if (validOutputs.length === 0) {
    return {
      statusTitle: "未获得有效样本",
      statusDesc: "3 题测试均未能获取合规输出，请检查错误原因。",
      statusAlert: {
        message: allErrors.join("\n") || "未获得任何可分析输出。",
        type: "error",
      },
      analysisResult: null,
      historyItemPayload: null,
    };
  }

  const statusTitle = "测试完成";
  const statusDesc =
    validOutputs.length === totalCount
      ? "3 题测试均已完成并成功采纳！"
      : `成功采纳 ${validOutputs.length}/${totalCount} 份有效输出样本`;

  let statusAlert: StatusAlertInfo | null =
    allErrors.length > 0
      ? { message: allErrors.join("\n"), type: "error" }
      : null;

  let analysisResult: GlobalAnalysisResult | null = null;
  let historyItemPayload: Omit<ProbeHistoryItem, "id" | "createdAt"> | null = null;

  try {
    analysisResult = analyzeGlobalOutputs(validOutputs, unifiedBank);
    if (analysisResult) {
      const candidates = (analysisResult.results || []).slice(0, 3).map((r) => ({
        model: r.model,
        displayName: r.display_name,
        probability: r.probability,
        familyName: r.family_name,
      }));

      historyItemPayload = {
        configName: configName?.trim() || undefined,
        baseUrl,
        apiKey: maskApiKey(apiKey),
        modelName: model,
        reasoningEffort: reasoningEffort || "high",
        prediction: analysisResult.prediction,
        predictionName: analysisResult.prediction_name || analysisResult.prediction,
        probability: analysisResult.probability,
        familyPredictionName:
          analysisResult.family_prediction_name || analysisResult.family_prediction,
        familyProbability: analysisResult.family_probability,
        usedOutputs: analysisResult.used_outputs,
        candidates,
        fullAnalysis: analysisResult,
      };
    }
  } catch (analysisErr: unknown) {
    const errMsg =
      analysisErr instanceof Error ? analysisErr.message : String(analysisErr);
    statusAlert = {
      message: `归因计算异常: ${errMsg}`,
      type: "error",
    };
  }

  return {
    statusTitle,
    statusDesc,
    statusAlert,
    analysisResult,
    historyItemPayload,
  };
}
