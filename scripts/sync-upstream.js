import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const storeProbeTestFile = path.resolve(rootDir, "src/stores/probeTest.ts");

// 默认配置
export const DEFAULT_REPO = "xqy2006/ModelTrace";
export const DEFAULT_BRANCH = "main";
export const UNIFIED_BANK_SCHEMA = "absolute-dominance-v6-bank";
export const V6_PORTABLE_SCHEMA = "absolute_dominance_v6.portable.1";
export const REQUIRED_SCORER_EXPORTS = [
  "export const OPERATING_POINTS",
  "export function parseNumbers",
  "export function countNumbers",
  "export function evaluateSelectiveDecision",
  "export function analyzeGlobalOutputs",
];

export const FILES_TO_SYNC = [
  {
    remote: "data/unified_bank.json",
    local: "unified_bank.json",
    destDir: "src/data",
    required: true,
    kind: "unified_bank",
  },
  {
    remote: "data/claude_bank.json",
    local: "claude_bank.json",
    destDir: "src/data",
    required: false,
    kind: "bank",
  },
  {
    remote: "data/gpt_bank.json",
    local: "gpt_bank.json",
    destDir: "src/data",
    required: false,
    kind: "bank",
  },
  {
    remote: "static/fingerprint-core.js",
    local: "fingerprintCore.js",
    destDir: "src/utils",
    required: true,
    kind: "scorer",
  },
];

// 终端颜色配置
export const colors = {
  reset: "\x1b[0m",
  bold: "\x1b[1m",
  dim: "\x1b[2m",
  green: "\x1b[32m",
  yellow: "\x1b[33m",
  cyan: "\x1b[36m",
  red: "\x1b[31m",
  magenta: "\x1b[35m",
};

export function log(msg = "") {
  console.log(msg);
}

export function logInfo(msg) {
  console.log(`${colors.cyan}ℹ${colors.reset} ${msg}`);
}

export function logSuccess(msg) {
  console.log(`${colors.green}✔${colors.reset} ${msg}`);
}

export function logWarn(msg) {
  console.log(`${colors.yellow}⚠${colors.reset} ${msg}`);
}

export function logError(msg) {
  console.log(`${colors.red}✖${colors.reset} ${msg}`);
}

/**
 * 规范化文本以进行无损比较（消除 Windows CRLF / LF 及首尾空白差异）
 */
export function normalizeText(text) {
  if (typeof text !== "string") return "";
  return text.replace(/\r\n/g, "\n").trim();
}

/**
 * 对比两组模型的 ID 差异
 */
export function compareBankModels(oldModels = [], newModels = []) {
  const oldIds = new Set((oldModels || []).map((m) => (typeof m === "string" ? m : m?.id)).filter(Boolean));
  const newIds = (newModels || []).map((m) => (typeof m === "string" ? m : m?.id)).filter(Boolean);
  const newIdSet = new Set(newIds);

  const added = newIds.filter((id) => !oldIds.has(id));
  const removed = [...oldIds].filter((id) => !newIdSet.has(id));

  return {
    added,
    removed,
    isModelListEqual: added.length === 0 && removed.length === 0,
  };
}

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isNonEmptyString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function isFiniteNumber(value) {
  return typeof value === "number" && Number.isFinite(value);
}

function isPositiveFiniteNumberLike(value) {
  if (typeof value === "number") {
    return Number.isFinite(value) && value > 0;
  }
  if (typeof value === "string" && value.trim().length > 0) {
    const num = Number(value);
    return Number.isFinite(num) && num > 0;
  }
  return false;
}

function isTensorField(value) {
  if (typeof value === "string") return value.length > 0;
  if (isPlainObject(value) && typeof value.f32 === "string") return value.f32.length > 0;
  return false;
}

function isQuantizedMatrix(value) {
  if (!isPlainObject(value)) return false;
  if (!Array.isArray(value.shape) || value.shape.length !== 2) return false;
  if (!isFiniteNumber(value.shape[0]) || !isFiniteNumber(value.shape[1])) return false;
  if (typeof value.scales !== "string" || typeof value.data !== "string") return false;
  return true;
}

/**
 * 校验 v6 指纹库 JSON 结构合法性
 */
export function validateBank(bankObj) {
  if (!isPlainObject(bankObj)) {
    throw new Error("指纹库内容不是有效的 JSON 对象");
  }
  if (bankObj.schema !== UNIFIED_BANK_SCHEMA) {
    throw new Error(`指纹库 schema 不兼容，期望 ${UNIFIED_BANK_SCHEMA}`);
  }
  if (!isNonEmptyString(bankObj.built_at)) {
    throw new Error("指纹库缺少有效的 built_at 构建时间");
  }
  if (!Array.isArray(bankObj.models) || bankObj.models.length === 0) {
    throw new Error("指纹库中未找到有效的 models 列表");
  }

  const modelIds = new Set();
  for (let i = 0; i < bankObj.models.length; i += 1) {
    const model = bankObj.models[i];
    if (!isPlainObject(model) || !isNonEmptyString(model.id)) {
      throw new Error(`models[${i}] 缺少有效的 id`);
    }
    if (modelIds.has(model.id)) {
      throw new Error(`models 中存在重复的模型 id: ${model.id}`);
    }
    modelIds.add(model.id);
    if (!Array.isArray(model.counts)) {
      throw new Error(`models[${i}] (${model.id}) 缺少有效的 counts 数组`);
    }
  }

  if (!isPlainObject(bankObj.calibration)) {
    throw new Error("指纹库缺少 calibration 校准数据");
  }
  for (const key of ["1", "2", "3"]) {
    const entry = bankObj.calibration[key];
    if (!isPlainObject(entry)) {
      throw new Error(`calibration 缺少 "${key}" 校准配置`);
    }
    if (!isPositiveFiniteNumberLike(entry.beta)) {
      throw new Error(`calibration["${key}"].beta 不是有效的正数`);
    }
    if (
      entry.cv_accuracy !== undefined &&
      entry.cv_accuracy !== null &&
      !isFiniteNumber(entry.cv_accuracy)
    ) {
      throw new Error(`calibration["${key}"].cv_accuracy 必须为数字或 null`);
    }
  }

  const portable = bankObj.v6_portable;
  if (!isPlainObject(portable)) {
    throw new Error("指纹库缺少 v6_portable 推理参数");
  }
  if (portable.schema !== V6_PORTABLE_SCHEMA) {
    throw new Error(`v6_portable.schema 不兼容，期望 ${V6_PORTABLE_SCHEMA}`);
  }
  if (
    typeof portable.M !== "number" ||
    !Number.isInteger(portable.M) ||
    portable.M !== bankObj.models.length
  ) {
    throw new Error("v6_portable.M 必须与 models.length 一致");
  }

  if (
    !Array.isArray(portable.present_sources) ||
    portable.present_sources.length !== portable.M
  ) {
    throw new Error("v6_portable.present_sources 长度必须与 M 一致");
  }
  const sourceSet = new Set();
  for (let i = 0; i < portable.present_sources.length; i += 1) {
    const src = portable.present_sources[i];
    if (!isNonEmptyString(src) || sourceSet.has(src)) {
      throw new Error(`v6_portable.present_sources[${i}] 无效或重复`);
    }
    sourceSet.add(src);
  }
  for (const id of modelIds) {
    if (!sourceSet.has(id)) {
      throw new Error(`v6_portable.present_sources 缺少模型 id: ${id}`);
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
      throw new Error(`v6_portable 缺少有效张量字段 ${key}`);
    }
  }

  if (!isFiniteNumber(portable.tau_1) || !isFiniteNumber(portable.tau_3)) {
    throw new Error("v6_portable 缺少有效的 tau_1 或 tau_3");
  }
  if (portable.tau_2 !== undefined && !isFiniteNumber(portable.tau_2)) {
    throw new Error("v6_portable.tau_2 不是有效数字");
  }

  if (!isPlainObject(portable.psi_splines) || Object.keys(portable.psi_splines).length === 0) {
    throw new Error("v6_portable.psi_splines 不能为空");
  }
  for (const [key, sp] of Object.entries(portable.psi_splines)) {
    if (
      !isPlainObject(sp) ||
      !isFiniteNumber(sp.x_max) ||
      !isTensorField(sp.y) ||
      !isTensorField(sp.dy)
    ) {
      throw new Error(`v6_portable.psi_splines["${key}"] 结构无效`);
    }
  }

  if (!Array.isArray(portable.pvs) || portable.pvs.length !== 5) {
    throw new Error("v6_portable.pvs 必须为长度为 5 的数组");
  }
  for (let i = 0; i < portable.pvs.length; i += 1) {
    const pv = portable.pvs[i];
    if (!isPlainObject(pv)) {
      throw new Error(`v6_portable.pvs[${i}] 不是有效对象`);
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
      throw new Error(`v6_portable.pvs[${i}] 缺少必需字段`);
    }
  }

  if (!Array.isArray(portable.vmfs) || portable.vmfs.length !== 6) {
    throw new Error("v6_portable.vmfs 必须为长度为 6 的数组");
  }
  for (let i = 0; i < portable.vmfs.length; i += 1) {
    const vm = portable.vmfs[i];
    if (!isPlainObject(vm)) {
      throw new Error(`v6_portable.vmfs[${i}] 不是有效对象`);
    }
    if (!isFiniteNumber(vm.r) || !Object.prototype.hasOwnProperty.call(portable.psi_splines, String(vm.r))) {
      throw new Error(`v6_portable.vmfs[${i}].r (${String(vm.r)}) 缺少对应 psi_splines`);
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
      throw new Error(`v6_portable.vmfs[${i}] 缺少必需字段`);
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
    throw new Error("v6_portable.kr_mm 缺少必需字段");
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
    throw new Error("v6_portable.ref_et 缺少必需字段");
  }

  const sb4 = portable.sref_b4;
  if (!isPlainObject(sb4) || !Array.isArray(sb4.scalers) || !Array.isArray(sb4.pairs)) {
    throw new Error("v6_portable.sref_b4 缺少必需字段");
  }
}

/**
 * 校验上游评分器脚本包含必需的 ESM 导出
 */
export function validateScorer(sourceText) {
  if (typeof sourceText !== "string" || sourceText.trim().length === 0) {
    throw new Error("评分器脚本内容为空");
  }
  const missing = REQUIRED_SCORER_EXPORTS.filter((token) => !sourceText.includes(token));
  if (missing.length > 0) {
    throw new Error(`评分器脚本缺少必需导出: ${missing.join(", ")}`);
  }
}

/**
 * 详细对比本地文件与远程文件内容差异
 */
export function compareBankFile(localRaw, remoteRaw, isUnifiedBank = false) {
  const remoteNorm = normalizeText(remoteRaw);
  const remoteSizeKb = (remoteRaw.length / 1024).toFixed(1);

  if (localRaw === null || localRaw === undefined) {
    return {
      status: "added",
      summary: "本地缺失该文件 (上游新增)",
      details: [`文件大小: ${remoteSizeKb} KB`],
      fileSizeKb: remoteSizeKb,
      modelsDiff: null,
    };
  }

  const localNorm = normalizeText(localRaw);
  const localSizeKb = (localRaw.length / 1024).toFixed(1);

  if (localNorm === remoteNorm) {
    return {
      status: "unchanged",
      summary: "与本地完全一致 (无需更新)",
      details: [`文件内容与大小无变化 (${remoteSizeKb} KB)`],
      fileSizeKb: remoteSizeKb,
      modelsDiff: null,
    };
  }

  // 内容有差异
  if (isUnifiedBank) {
    try {
      const localParsed = JSON.parse(localRaw);
      const remoteParsed = JSON.parse(remoteRaw);
      const modelsDiff = compareBankModels(localParsed?.models, remoteParsed?.models);
      const details = [];

      if (localParsed?.schema !== remoteParsed?.schema) {
        details.push(`schema: ${localParsed?.schema || "legacy"} -> ${remoteParsed?.schema || "unknown"}`);
      }
      if (modelsDiff.added.length > 0) {
        details.push(`+ 新增模型 (${modelsDiff.added.length}): ${modelsDiff.added.join(", ")}`);
      }
      if (modelsDiff.removed.length > 0) {
        details.push(`- 移除模型 (${modelsDiff.removed.length}): ${modelsDiff.removed.join(", ")}`);
      }
      if (modelsDiff.isModelListEqual) {
        details.push(`模型清单保持一致 (共 ${remoteParsed?.models?.length || 0} 个)，指纹特征或校准参数已调整`);
      }
      details.push(`文件大小: 本地 ${localSizeKb} KB -> 上游 ${remoteSizeKb} KB`);

      return {
        status: "modified",
        summary: modelsDiff.isModelListEqual ? "检测到特征参数更新" : "检测到模型清单变动",
        details,
        fileSizeKb: remoteSizeKb,
        modelsDiff,
      };
    } catch {
      // JSON 解析失败则降级为普通文件差异展示
    }
  }

  return {
    status: "modified",
    summary: "检测到内容更新",
    details: [`文件大小: 本地 ${localSizeKb} KB -> 上游 ${remoteSizeKb} KB`],
    fileSizeKb: remoteSizeKb,
    modelsDiff: null,
  };
}

const FALLBACK_COUNT_REGEX = /(const\s+totalBankModelsCount\s*=\s*unifiedBank\?\.models\?\.length\s*\|\|\s*)(\d+);/;

/**
 * 检查代码中的回退默认模型数量是否与目标数量一致
 */
export function checkFallbackDiff(targetModelCount, files = [storeProbeTestFile]) {
  const diffs = [];

  for (const file of files) {
    if (!fs.existsSync(file)) continue;
    const content = fs.readFileSync(file, "utf-8");
    const match = content.match(FALLBACK_COUNT_REGEX);
    if (!match) continue;
    if (Number(match[2]) !== targetModelCount) {
      diffs.push({
        file,
        fileName: path.basename(file),
        current: Number(match[2]),
        target: targetModelCount,
      });
    }
  }
  return diffs;
}

/**
 * 更新 fallback 默认模型数量；若文件已改为动态计算则安全跳过
 */
export function updateProbeTestFallback(modelCount, files = [storeProbeTestFile]) {
  const updatedFiles = [];
  const skippedFiles = [];

  for (const file of files) {
    if (!fs.existsSync(file)) continue;
    const content = fs.readFileSync(file, "utf-8");
    if (!FALLBACK_COUNT_REGEX.test(content)) {
      logInfo(`跳过 ${colors.cyan}${path.basename(file)}${colors.reset}: totalBankModelsCount 已动态计算，无需修改源码`);
      skippedFiles.push(file);
      continue;
    }
    const updated = content.replace(FALLBACK_COUNT_REGEX, `$1${modelCount};`);
    if (updated !== content) {
      fs.writeFileSync(file, updated, "utf-8");
      logSuccess(`已自动同步 ${colors.cyan}${path.basename(file)}${colors.reset} 默认模型数量为 ${colors.bold}${modelCount}${colors.reset}`);
      updatedFiles.push(file);
    }
  }

  return { updatedFiles, skippedFiles };
}

/**
 * 获取上游最新提交元数据
 */
export async function fetchLatestCommit(repo = DEFAULT_REPO, branch = DEFAULT_BRANCH) {
  const url = `https://api.github.com/repos/${repo}/commits/${branch}`;
  try {
    const res = await fetch(url, {
      headers: {
        "User-Agent": "ModelTrace-Sync-Tool/1.0",
        Accept: "application/vnd.github.v3+json",
      },
    });
    if (!res.ok) {
      logWarn(`无法获取 GitHub 提交信息 (HTTP ${res.status})，将直接通过原始文件比对`);
      return null;
    }
    const data = await res.json();
    return {
      sha: data.sha?.slice(0, 7) || "unknown",
      fullSha: data.sha,
      date: data.commit?.author?.date || "",
      message: (data.commit?.message || "").split("\n")[0],
    };
  } catch (err) {
    logWarn(`获取提交信息失败: ${err instanceof Error ? err.message : String(err)}`);
    return null;
  }
}

/**
 * 下载指定远程文件文本
 */
export async function fetchRemoteFile(remotePath, repo = DEFAULT_REPO, branch = DEFAULT_BRANCH) {
  const rawUrl = `https://raw.githubusercontent.com/${repo}/${branch}/${remotePath}`;
  const res = await fetch(rawUrl, {
    headers: {
      "User-Agent": "ModelTrace-Sync-Tool/1.0",
    },
  });
  if (!res.ok) {
    throw new Error(`下载失败 HTTP ${res.status}: ${rawUrl}`);
  }
  return await res.text();
}

/**
 * 主执行函数
 */
export async function main() {
  const args = process.argv.slice(2);
  const isDryRun = args.includes("--dry-run") || args.includes("--check") || args.includes("-c");
  const isHelp = args.includes("--help") || args.includes("-h");

  if (isHelp) {
    log(`
${colors.bold}${colors.cyan}ModelTrace 上游快速同步脚本${colors.reset}

${colors.bold}用法:${colors.reset}
  node scripts/sync-upstream.js [options]
  npm run sync
  npm run sync:check

${colors.bold}选项:${colors.reset}
  -c, --check, --dry-run  仅检查并对比上游更新，不写入本地文件
  --repo <owner/repo>     指定上游仓库（默认: ${DEFAULT_REPO}）
  --branch <branch>       指定上游分支（默认: ${DEFAULT_BRANCH}）
  -h, --help              查看帮助信息
`);
    process.exit(0);
  }

  const repoArgIndex = args.indexOf("--repo");
  const repo = repoArgIndex !== -1 && args[repoArgIndex + 1] ? args[repoArgIndex + 1] : DEFAULT_REPO;

  const branchArgIndex = args.indexOf("--branch");
  const branch = branchArgIndex !== -1 && args[branchArgIndex + 1] ? args[branchArgIndex + 1] : DEFAULT_BRANCH;

  log(`\n${colors.bold}${colors.magenta}=== ModelTrace 上游指纹库与评分器同步工具 ===${colors.reset}`);
  logInfo(`目标仓库: ${colors.bold}${repo}${colors.reset} (${colors.cyan}${branch}${colors.reset})`);
  if (isDryRun) {
    logWarn(`当前处于 ${colors.bold}Dry-run (仅检查模式)${colors.reset}，不会修改任何本地文件`);
  }
  log();

  // 1. 检查最新 Commit
  logInfo("正在检查上游最新提交版本...");
  const commit = await fetchLatestCommit(repo, branch);
  if (commit) {
    log(`  ${colors.dim}Commit SHA:${colors.reset} ${colors.green}${commit.sha}${colors.reset}`);
    log(`  ${colors.dim}提交时间:${colors.reset}   ${commit.date}`);
    log(`  ${colors.dim}提交说明:${colors.reset}   ${commit.message}`);
  }
  log();

  // 2. 拉取并逐一比对指纹库与评分器文件
  logInfo("正在拉取与比对指纹库数据与评分器...");
  log();

  const comparisonResults = [];
  let unifiedModelCount = 0;

  for (const item of FILES_TO_SYNC) {
    const targetDir = path.resolve(rootDir, item.destDir);
    if (!fs.existsSync(targetDir)) {
      fs.mkdirSync(targetDir, { recursive: true });
    }
    const localFilePath = path.resolve(targetDir, item.local);
    logInfo(`正在比对 ${colors.cyan}${item.remote}${colors.reset} -> ${colors.dim}${item.destDir}/${item.local}${colors.reset} ...`);

    try {
      const rawText = await fetchRemoteFile(item.remote, repo, branch);

      if (item.kind === "scorer") {
        validateScorer(rawText);
      } else {
        const parsed = JSON.parse(rawText);
        validateBank(parsed);
        if (item.kind === "unified_bank") {
          unifiedModelCount = parsed.models.length;
        }
      }

      let localRaw = null;
      if (fs.existsSync(localFilePath)) {
        try {
          localRaw = fs.readFileSync(localFilePath, "utf-8");
        } catch {
          // ignore
        }
      }

      const diff = compareBankFile(localRaw, rawText, item.kind === "unified_bank");

      if (diff.status === "unchanged") {
        logSuccess(`${colors.bold}${item.local}${colors.reset}: ${colors.green}【完全一致】${colors.reset}${colors.dim}本地已是最新版本${colors.reset}`);
        if (item.kind === "unified_bank") {
          log(`  ${colors.dim}本地与上游均包含 ${unifiedModelCount} 个模型，v6 特征数据完全一致 (${diff.fileSizeKb} KB)${colors.reset}`);
        } else {
          for (const line of diff.details) {
            log(`  ${colors.dim}${line}${colors.reset}`);
          }
        }
      } else if (diff.status === "modified") {
        logWarn(`${colors.bold}${item.local}${colors.reset}: ${colors.yellow}【存在更新】${diff.summary}${colors.reset}`);
        for (const line of diff.details) {
          log(`  ${colors.yellow}${line}${colors.reset}`);
        }
      } else {
        logWarn(`${colors.bold}${item.local}${colors.reset}: ${colors.cyan}【本地缺失】${diff.summary}${colors.reset}`);
        for (const line of diff.details) {
          log(`  ${colors.cyan}${line}${colors.reset}`);
        }
      }

      // 如果不是 dry-run 且文件需要写入
      if (!isDryRun) {
        if (diff.status !== "unchanged") {
          fs.writeFileSync(localFilePath, rawText, "utf-8");
          log(`  ${colors.green}✔ 已成功写入本地文件${colors.reset}`);
        } else {
          log(`  ${colors.dim}本地已是最新，跳过覆写${colors.reset}`);
        }
      }

      comparisonResults.push({
        item,
        diff,
      });
      log();
    } catch (err) {
      if (item.required) {
        logError(`拉取必需文件 ${item.remote} 失败: ${err instanceof Error ? err.message : String(err)}`);
        process.exit(1);
      } else {
        logWarn(`拉取可选文件 ${item.remote} 失败（可忽略）: ${err instanceof Error ? err.message : String(err)}`);
        log();
      }
    }
  }

  // 3. 检查与更新源码 fallback 模型计数
  const fallbackDiffs = unifiedModelCount > 0 ? checkFallbackDiff(unifiedModelCount) : [];
  if (fallbackDiffs.length > 0) {
    if (isDryRun) {
      logWarn(`源码回退配置: 检测到 ${fallbackDiffs.map((d) => d.fileName).join(", ")} 模型数量需同步 (${fallbackDiffs[0].current} -> ${unifiedModelCount})`);
    } else {
      updateProbeTestFallback(unifiedModelCount);
    }
    log();
  } else if (fs.existsSync(storeProbeTestFile)) {
    const storeContent = fs.readFileSync(storeProbeTestFile, "utf-8");
    if (!FALLBACK_COUNT_REGEX.test(storeContent)) {
      logInfo(`跳过 ${colors.cyan}${path.basename(storeProbeTestFile)}${colors.reset}: totalBankModelsCount 已动态计算，无需修改源码`);
      log();
    }
  }

  // 4. 最终状态判定与汇总展示
  const changedFiles = comparisonResults.filter((r) => r.diff.status !== "unchanged");
  const hasChanges = changedFiles.length > 0 || fallbackDiffs.length > 0;

  if (isDryRun) {
    if (!hasChanges) {
      log(`${colors.bold}${colors.green}============================================================${colors.reset}`);
      log(`${colors.bold}${colors.green}🎉 【无需更新】本地指纹库与评分器已是最新版本！${colors.reset}`);
      log(`   所有文件与上游仓库完全一致 (包含 ${colors.bold}${unifiedModelCount}${colors.reset} 个模型)，无需执行同步。`);
      log(`${colors.bold}${colors.green}============================================================${colors.reset}`);
    } else {
      log(`${colors.bold}${colors.yellow}============================================================${colors.reset}`);
      log(`${colors.bold}${colors.yellow}📢 【检测到更新】上游指纹库或评分器有新版本可用！${colors.reset}`);
      log(`   待更新项目:`);
      for (const r of changedFiles) {
        const detailStr = r.diff.details[0] ? ` (${r.diff.details[0]})` : "";
        log(`   • ${colors.cyan}${r.item.local}${colors.reset}: ${r.diff.summary}${detailStr}`);
      }
      if (fallbackDiffs.length > 0) {
        log(`   • 源码默认模型计数: 将从 ${fallbackDiffs[0].current} 同步为 ${unifiedModelCount}`);
      }
      log();
      log(`   👉 若需将最新文件写入本地，请运行:`);
      log(`      ${colors.bold}${colors.cyan}npm run sync${colors.reset}`);
      log(`${colors.bold}${colors.yellow}============================================================${colors.reset}`);
    }
  } else {
    if (!hasChanges) {
      log(`${colors.bold}${colors.green}============================================================${colors.reset}`);
      log(`${colors.bold}${colors.green}✔ 【已是最新】本地指纹库与评分器与上游完全一致，未进行任何覆写。${colors.reset}`);
      log(`   当前指纹库共包含 ${colors.bold}${unifiedModelCount}${colors.reset} 个模型。`);
      log(`${colors.bold}${colors.green}============================================================${colors.reset}`);
    } else {
      log(`${colors.bold}${colors.green}============================================================${colors.reset}`);
      log(`${colors.bold}${colors.green}✔ 【同步完成】已成功更新本地指纹库与评分器！${colors.reset}`);
      log(`   已更新 ${colors.bold}${changedFiles.length}${colors.reset} 个文件，当前指纹库共包含 ${colors.bold}${unifiedModelCount}${colors.reset} 个模型。`);
      log(`${colors.bold}${colors.green}============================================================${colors.reset}`);
    }
  }
  log();
}

// CLI 执行入口
const isDirectRun = process.argv[1] && (
  process.argv[1].endsWith("sync-upstream.js") ||
  process.argv[1].endsWith("sync-upstream.mjs")
);

if (isDirectRun) {
  main().catch((err) => {
    logError(`同步异常: ${err instanceof Error ? err.stack || err.message : String(err)}`);
    process.exit(1);
  });
}
