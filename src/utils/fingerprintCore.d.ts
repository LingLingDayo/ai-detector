export const VALUE_MIN: number;
export const VALUE_MAX: number;
export const DIMENSION: number;
export const ALPHA: number;
export const ORDERED_BLOCK_WEIGHT: number;

export const ACCEPT_TAU_ABS: number;
export const ACCEPT_DOM_RIVAL: number;
export const ACCEPT_DOM_U: number;

export type OperatingPointId = "relaxed" | "default" | "strict";

export interface OperatingPointConfig {
  id: OperatingPointId;
  label: string;
  tau_abs: number;
  dom_rival: number;
  dom_u: number;
}

export const OPERATING_POINTS: Record<OperatingPointId, OperatingPointConfig>;

export interface SelectiveDecisionChecks {
  tau_abs: boolean;
  dom_rival: boolean;
  dom_u: boolean;
}

export interface SelectiveDecisionThresholds {
  tau_abs: number;
  dom_rival: number;
  dom_u: number;
}

export interface SelectiveDecisionOptions {
  operating_point?: OperatingPointId | string;
  tau_abs?: number;
  dom_rival?: number;
  dom_u?: number;
}

export interface AnalyzeOutputsOptions extends SelectiveDecisionOptions {
  pi_unknown?: number;
}

export interface SelectiveDecisionResult {
  decision: "accept" | "reject";
  predicted_source: string | null;
  reject_reason: string | null;
  reject_reason_zh: string | null;
  top_candidate: string;
  absolute_probability: number;
  runner_up_candidate: string | null;
  runner_up_probability: number;
  unknown_probability: number;
  rival_dominance_ratio: number;
  unknown_dominance_ratio: number;
  decision_checks: SelectiveDecisionChecks;
  operating_point: OperatingPointId;
  thresholds: SelectiveDecisionThresholds;
}

export interface CoreProbeOutputItem {
  text: string;
  expected_count?: number;
}

export interface CoreDiagnosticItem {
  index: number;
  parsed_numbers: number;
  minimum_numbers: number;
  accepted: boolean;
  raw_text?: string;
}

export interface CoreModelAttributionResult {
  model: string;
  display_name: string;
  probability: number;
  in_library_probability: number;
  profile_similarity: number;
  score: number;
  family: string;
  family_name: string;
  conditional_probability?: number;
}

export interface CoreFamilyProbabilityItem {
  family: string;
  display_name: string;
  probability: number;
}

export interface CoreCalibrationInfo {
  queries: string;
  beta: number;
  cv_accuracy: number | null;
}

export interface CoreGlobalAnalysisResult {
  prediction: string;
  prediction_name: string;
  probability: number;
  in_library_probability: number;
  decision: "accept" | "reject";
  accepted_model: string | null;
  accepted_model_name: string;
  reject_reason: string | null;
  reject_reason_zh: string | null;
  unknown_probability: number;
  known_total_probability: number;
  runner_up_candidate: string | null;
  runner_up_probability: number;
  rival_dominance_ratio: number;
  unknown_dominance_ratio: number;
  decision_checks: SelectiveDecisionChecks;
  operating_point: OperatingPointId;
  thresholds: SelectiveDecisionThresholds;
  operating_points: Record<OperatingPointId, OperatingPointConfig>;
  used_outputs: number;
  results: CoreModelAttributionResult[];
  diagnostics: CoreDiagnosticItem[];
  calibration: CoreCalibrationInfo;
  family_prediction: string;
  family_prediction_name: string;
  family_probability: number;
  family_probabilities: CoreFamilyProbabilityItem[];
  method: string;
}

export function parseNumbers(text: string): number[];
export function countNumbers(numbers: readonly number[]): number[];
export function extractTabooFast(arr: ArrayLike<number>): Float64Array;
export function extractSeqGrammar(arr: ArrayLike<number>): Float64Array;
export function extractSparseSeqEvents(arr: ArrayLike<number>): {
  idx: Int32Array;
  val: Float64Array;
};
export function evaluateSelectiveDecision(
  knownProbs: ArrayLike<number>,
  pU: number,
  presentSources: readonly string[],
  options?: SelectiveDecisionOptions
): SelectiveDecisionResult;
export function analyzeGlobalOutputs(
  outputs: readonly CoreProbeOutputItem[],
  bank: {
    models: ReadonlyArray<{
      id: string;
      display_name: string;
      family?: string;
      family_name?: string;
      counts: readonly number[];
    }>;
    calibration?: Record<
      string,
      { beta: number | string; cv_accuracy: number | null }
    >;
    v6_portable: unknown;
  },
  options?: AnalyzeOutputsOptions
): CoreGlobalAnalysisResult;
