import {
  VALUE_MIN,
  VALUE_MAX,
  DIMENSION,
  ALPHA,
  ORDERED_BLOCK_WEIGHT,
  ACCEPT_TAU_ABS,
  ACCEPT_DOM_RIVAL,
  ACCEPT_DOM_U,
  OPERATING_POINTS,
  parseNumbers,
  countNumbers,
  evaluateSelectiveDecision,
  extractTabooFast,
  extractSeqGrammar,
  extractSparseSeqEvents,
  analyzeGlobalOutputs as coreAnalyzeGlobalOutputs,
  type OperatingPointId,
  type OperatingPointConfig,
  type SelectiveDecisionChecks,
  type SelectiveDecisionThresholds,
  type SelectiveDecisionOptions,
  type AnalyzeOutputsOptions,
  type SelectiveDecisionResult,
} from "./fingerprintCore.js";

export {
  VALUE_MIN,
  VALUE_MAX,
  DIMENSION,
  ALPHA,
  ORDERED_BLOCK_WEIGHT,
  ACCEPT_TAU_ABS,
  ACCEPT_DOM_RIVAL,
  ACCEPT_DOM_U,
  OPERATING_POINTS,
  parseNumbers,
  countNumbers,
  evaluateSelectiveDecision,
  extractTabooFast,
  extractSeqGrammar,
  extractSparseSeqEvents,
};

export type {
  OperatingPointId,
  OperatingPointConfig,
  SelectiveDecisionChecks,
  SelectiveDecisionThresholds,
  SelectiveDecisionOptions,
  AnalyzeOutputsOptions,
  SelectiveDecisionResult,
};

export const UNIFIED_BANK_SCHEMA = "absolute-dominance-v6-bank";
export const V6_PORTABLE_SCHEMA = "absolute_dominance_v6.portable.1";

export type BankValidationResult =
  | { ok: true }
  | { ok: false; reason: string };

export interface BankModel {
  id: string;
  display_name: string;
  family?: string;
  family_name?: string;
  counts: number[];
  response_count?: number;
  valid_number_count?: number;
  conditions?: Record<string, unknown>;
}

export interface CalibrationData {
  beta: number | string;
  cv_accuracy: number | null;
  cv_correct?: number;
  cv_samples?: number;
  cv_nll?: number;
  fallback?: boolean;
}

export interface CalibrationInfo {
  queries: string;
  beta: number;
  cv_accuracy: number | null;
}

export type V6PortableTensor = string | { f32: string };

export interface V6PortableMatrix {
  shape: [number, number] | number[];
  scales: string;
  data: string;
  bits?: number;
}

export interface V6PortableSpline {
  x_max: number;
  y: V6PortableTensor;
  dy: V6PortableTensor;
}

export interface V6PortablePv {
  mu0: V6PortableTensor;
  sc: V6PortableTensor;
  u_cot: V6PortableTensor;
  damp_c: number;
  Q?: V6PortableMatrix;
  Q1?: V6PortableMatrix;
  Q3?: V6PortableMatrix;
  W1: V6PortableMatrix;
  b1: V6PortableTensor;
  r1: number;
  W3: V6PortableMatrix;
  b3: V6PortableTensor;
  r3: number;
}

export interface V6PortableVmf {
  r: number;
  mu0: V6PortableTensor;
  sc: V6PortableTensor;
  P_proj: V6PortableMatrix;
  offset_sub: V6PortableTensor;
  M_unit_base: V6PortableTensor;
  kappa_c: V6PortableTensor;
  rho_c: V6PortableTensor;
  rho_sib: V6PortableTensor;
  eff_n: V6PortableTensor;
  open_est: Record<string, V6PortableTensor>;
}

export interface V6PortableKrMm {
  n_lm: number;
  bw: number;
  mu: V6PortableTensor;
  sd: V6PortableTensor;
  P_krr: V6PortableMatrix;
  Z_lm: V6PortableMatrix;
  alpha_rbf: V6PortableTensor;
  alpha_lap: V6PortableTensor;
  H_rbf: V6PortableMatrix;
  H_lap: V6PortableMatrix;
}

export interface V6PortableRefEt {
  mu_c: V6PortableTensor;
  sc_c: V6PortableTensor;
  mu_g: V6PortableTensor;
  sc_g: V6PortableTensor;
  pairs: Record<string, unknown>[];
}

export interface V6PortableSrefB4 {
  scalers: Record<string, unknown>[];
  pairs: Record<string, unknown>[];
}

export interface V6PortableArtifact {
  schema: typeof V6_PORTABLE_SCHEMA | string;
  M: number;
  present_sources: string[];
  hazard: V6PortableTensor;
  ar_b0: V6PortableTensor;
  ar_a0: V6PortableTensor;
  rv_coefs: V6PortableTensor;
  rv_shared: V6PortableTensor;
  psi_splines: Record<string, V6PortableSpline>;
  pvs: V6PortablePv[];
  vmfs: V6PortableVmf[];
  kr_mm: V6PortableKrMm;
  ref_et: V6PortableRefEt;
  sref_b4: V6PortableSrefB4;
  theta_1: V6PortableTensor;
  theta_3: V6PortableTensor;
  tau_1: number;
  tau_2?: number;
  tau_3: number;
}

export interface UnifiedBank {
  schema: typeof UNIFIED_BANK_SCHEMA | string;
  built_at: string;
  method?: string;
  recommended_queries?: number;
  minimum_valid_numbers?: number;
  source_scope?: string;
  providers?: string[];
  models: BankModel[];
  calibration: Record<string, CalibrationData>;
  v6_portable: V6PortableArtifact;
}

export interface DiagnosticItem {
  index: number;
  parsed_numbers: number;
  minimum_numbers: number;
  accepted: boolean;
  raw_text?: string;
}

export interface ModelAttributionResult {
  model: string;
  display_name: string;
  probability: number;
  in_library_probability?: number;
  profile_similarity: number;
  score: number;
  family: string;
  family_name: string;
  conditional_probability?: number;
}

export interface FamilyProbabilityItem {
  family: string;
  display_name: string;
  probability: number;
}

export interface GlobalAnalysisResult {
  prediction: string;
  prediction_name: string;
  probability: number;
  in_library_probability?: number;
  decision?: "accept" | "reject";
  accepted_model?: string | null;
  accepted_model_name?: string | null;
  reject_reason?: string | null;
  reject_reason_zh?: string | null;
  unknown_probability?: number;
  known_total_probability?: number;
  runner_up_candidate?: string | null;
  runner_up_probability?: number;
  rival_dominance_ratio?: number;
  unknown_dominance_ratio?: number;
  decision_checks?: SelectiveDecisionChecks;
  operating_point?: OperatingPointId | string;
  thresholds?: SelectiveDecisionThresholds;
  operating_points?: Record<OperatingPointId, OperatingPointConfig>;
  used_outputs: number;
  results: ModelAttributionResult[];
  diagnostics: DiagnosticItem[];
  calibration: CalibrationInfo;
  family_prediction: string;
  family_prediction_name: string;
  family_probability: number;
  family_probabilities: FamilyProbabilityItem[];
  method: string;
}

export interface ProbeOutputItem {
  text: string;
  expected_count?: number;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function isPositiveFiniteNumberLike(value: unknown): boolean {
  if (typeof value === "number") {
    return Number.isFinite(value) && value > 0;
  }
  if (typeof value === "string" && value.trim().length > 0) {
    const num = Number(value);
    return Number.isFinite(num) && num > 0;
  }
  return false;
}

function isTensorField(value: unknown, allowEmpty = false): boolean {
  if (typeof value === "string") {
    return allowEmpty ? true : value.length > 0;
  }
  if (isPlainObject(value) && typeof value.f32 === "string") {
    return allowEmpty ? true : value.f32.length > 0;
  }
  return false;
}

function isQuantizedMatrix(value: unknown): boolean {
  if (!isPlainObject(value)) return false;
  if (!Array.isArray(value.shape) || value.shape.length !== 2) return false;
  if (!isFiniteNumber(value.shape[0]) || !isFiniteNumber(value.shape[1])) return false;
  if (typeof value.scales !== "string" || typeof value.data !== "string") return false;
  return true;
}

function fail(reason: string): BankValidationResult {
  return { ok: false, reason };
}

export function validateV6Bank(input: unknown): BankValidationResult {
  if (!isPlainObject(input)) {
    return fail("指纹库内容不是有效的 JSON 对象");
  }
  if (input.schema !== UNIFIED_BANK_SCHEMA) {
    return fail(`指纹库 schema 不兼容，期望 ${UNIFIED_BANK_SCHEMA}`);
  }
  if (!isNonEmptyString(input.built_at)) {
    return fail("指纹库缺少有效的 built_at 构建时间");
  }
  if (!Array.isArray(input.models) || input.models.length === 0) {
    return fail("指纹库中未找到有效的 models 列表");
  }

  const modelIds = new Set<string>();
  for (let i = 0; i < input.models.length; i += 1) {
    const model = input.models[i];
    if (!isPlainObject(model)) {
      return fail(`models[${i}] 不是有效的对象`);
    }
    if (!isNonEmptyString(model.id)) {
      return fail(`models[${i}] 缺少有效的 id`);
    }
    if (modelIds.has(model.id)) {
      return fail(`models 中存在重复的模型 id: ${model.id}`);
    }
    modelIds.add(model.id);
    if (!Array.isArray(model.counts)) {
      return fail(`models[${i}] (${model.id}) 缺少有效的 counts 数组`);
    }
  }

  if (!isPlainObject(input.calibration)) {
    return fail("指纹库缺少 calibration 校准数据");
  }
  for (const key of ["1", "2", "3"]) {
    const entry = input.calibration[key];
    if (!isPlainObject(entry)) {
      return fail(`calibration 缺少 "${key}" 校准配置`);
    }
    if (!isPositiveFiniteNumberLike(entry.beta)) {
      return fail(`calibration["${key}"].beta 不是有效的正数`);
    }
    if (
      entry.cv_accuracy !== undefined &&
      entry.cv_accuracy !== null &&
      !isFiniteNumber(entry.cv_accuracy)
    ) {
      return fail(`calibration["${key}"].cv_accuracy 必须为数字或 null`);
    }
  }

  const portable = input.v6_portable;
  if (!isPlainObject(portable)) {
    return fail("指纹库缺少 v6_portable 推理参数");
  }
  if (portable.schema !== V6_PORTABLE_SCHEMA) {
    return fail(`v6_portable.schema 不兼容，期望 ${V6_PORTABLE_SCHEMA}`);
  }
  if (
    typeof portable.M !== "number" ||
    !Number.isInteger(portable.M) ||
    portable.M !== input.models.length
  ) {
    return fail("v6_portable.M 必须与 models.length 一致");
  }

  if (
    !Array.isArray(portable.present_sources) ||
    portable.present_sources.length !== portable.M
  ) {
    return fail("v6_portable.present_sources 长度必须与 M 一致");
  }
  const sourceSet = new Set<string>();
  for (let i = 0; i < portable.present_sources.length; i += 1) {
    const src = portable.present_sources[i];
    if (!isNonEmptyString(src) || sourceSet.has(src)) {
      return fail(`v6_portable.present_sources[${i}] 无效或重复`);
    }
    sourceSet.add(src);
  }
  for (const id of modelIds) {
    if (!sourceSet.has(id)) {
      return fail(`v6_portable.present_sources 缺少模型 id: ${id}`);
    }
  }

  for (const key of [
    "hazard",
    "ar_b0",
    "ar_a0",
    "rv_coefs",
    "rv_shared",
    "theta_1",
    "theta_3",
  ]) {
    if (!isTensorField(portable[key])) {
      return fail(`v6_portable 缺少有效张量字段 ${key}`);
    }
  }

  if (!isFiniteNumber(portable.tau_1) || !isFiniteNumber(portable.tau_3)) {
    return fail("v6_portable 缺少有效的 tau_1 或 tau_3");
  }
  if (portable.tau_2 !== undefined && !isFiniteNumber(portable.tau_2)) {
    return fail("v6_portable.tau_2 不是有效数字");
  }

  if (!isPlainObject(portable.psi_splines)) {
    return fail("v6_portable 缺少 psi_splines");
  }
  const splineKeys = Object.keys(portable.psi_splines);
  if (splineKeys.length === 0) {
    return fail("v6_portable.psi_splines 不能为空");
  }
  for (const key of splineKeys) {
    const sp = portable.psi_splines[key];
    if (
      !isPlainObject(sp) ||
      !isFiniteNumber(sp.x_max) ||
      !isTensorField(sp.y) ||
      !isTensorField(sp.dy)
    ) {
      return fail(`v6_portable.psi_splines["${key}"] 结构无效`);
    }
  }

  if (!Array.isArray(portable.pvs) || portable.pvs.length !== 5) {
    return fail("v6_portable.pvs 必须为长度为 5 的数组");
  }
  for (let i = 0; i < portable.pvs.length; i += 1) {
    const pv = portable.pvs[i];
    if (!isPlainObject(pv)) {
      return fail(`v6_portable.pvs[${i}] 不是有效对象`);
    }
    const hasQ = isQuantizedMatrix(pv.Q) || (isQuantizedMatrix(pv.Q1) && isQuantizedMatrix(pv.Q3));
    if (
      !hasQ ||
      !isTensorField(pv.mu0) ||
      !isTensorField(pv.sc) ||
      !isTensorField(pv.u_cot) ||
      !isFiniteNumber(pv.damp_c) ||
      !isQuantizedMatrix(pv.W1) ||
      !isTensorField(pv.b1) ||
      !isFiniteNumber(pv.r1) ||
      !isQuantizedMatrix(pv.W3) ||
      !isTensorField(pv.b3) ||
      !isFiniteNumber(pv.r3)
    ) {
      return fail(`v6_portable.pvs[${i}] 缺少必需字段`);
    }
  }

  if (!Array.isArray(portable.vmfs) || portable.vmfs.length !== 6) {
    return fail("v6_portable.vmfs 必须为长度为 6 的数组");
  }
  for (let i = 0; i < portable.vmfs.length; i += 1) {
    const vm = portable.vmfs[i];
    if (!isPlainObject(vm)) {
      return fail(`v6_portable.vmfs[${i}] 不是有效对象`);
    }
    if (!isFiniteNumber(vm.r) || !Object.prototype.hasOwnProperty.call(portable.psi_splines, String(vm.r))) {
      return fail(`v6_portable.vmfs[${i}].r (${String(vm.r)}) 缺少对应 psi_splines`);
    }
    if (
      !isTensorField(vm.mu0) ||
      !isTensorField(vm.sc) ||
      !isQuantizedMatrix(vm.P_proj) ||
      !isTensorField(vm.offset_sub) ||
      !isTensorField(vm.M_unit_base) ||
      !isTensorField(vm.kappa_c) ||
      !isTensorField(vm.rho_c) ||
      !isTensorField(vm.rho_sib) ||
      !isTensorField(vm.eff_n) ||
      !isPlainObject(vm.open_est)
    ) {
      return fail(`v6_portable.vmfs[${i}] 缺少必需字段`);
    }
  }

  const kr = portable.kr_mm;
  if (
    !isPlainObject(kr) ||
    !isFiniteNumber(kr.n_lm) ||
    !isFiniteNumber(kr.bw) ||
    !isTensorField(kr.mu) ||
    !isTensorField(kr.sd) ||
    !isQuantizedMatrix(kr.P_krr) ||
    !isQuantizedMatrix(kr.Z_lm) ||
    !isTensorField(kr.alpha_rbf) ||
    !isTensorField(kr.alpha_lap) ||
    !isQuantizedMatrix(kr.H_rbf) ||
    !isQuantizedMatrix(kr.H_lap)
  ) {
    return fail("v6_portable.kr_mm 缺少必需字段");
  }

  const ref = portable.ref_et;
  if (
    !isPlainObject(ref) ||
    !isTensorField(ref.mu_c) ||
    !isTensorField(ref.sc_c) ||
    !isTensorField(ref.mu_g) ||
    !isTensorField(ref.sc_g) ||
    !Array.isArray(ref.pairs)
  ) {
    return fail("v6_portable.ref_et 缺少必需字段");
  }

  const sb4 = portable.sref_b4;
  if (!isPlainObject(sb4) || !Array.isArray(sb4.scalers) || !Array.isArray(sb4.pairs)) {
    return fail("v6_portable.sref_b4 缺少必需字段");
  }

  return { ok: true };
}

export function analyzeGlobalOutputs(
  outputs: readonly ProbeOutputItem[],
  bank: UnifiedBank,
  options: AnalyzeOutputsOptions = {}
): GlobalAnalysisResult {
  const validation = validateV6Bank(bank);
  if (!validation.ok) {
    throw new Error(`指纹库无效: ${validation.reason}`);
  }
  return coreAnalyzeGlobalOutputs(outputs, bank, options);
}
