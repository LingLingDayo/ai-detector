import { describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  UNIFIED_BANK_SCHEMA,
  V6_PORTABLE_SCHEMA,
  normalizeText,
  compareBankModels,
  compareBankFile,
  validateBank,
  validateScorer,
  checkFallbackDiff,
  updateProbeTestFallback,
} from "./sync-upstream";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");

function createValidMatrix() {
  return { shape: [1, 1], scales: "AA==", data: "AA==" };
}

function createValidV6Bank(overrides: Record<string, unknown> = {}) {
  const models = [
    { id: "m1", display_name: "Model 1", family: "gpt", counts: [1, 2, 3] },
    { id: "m2", display_name: "Model 2", family: "gpt", counts: [3, 2, 1] },
  ];
  const portable = {
    schema: V6_PORTABLE_SCHEMA,
    M: models.length,
    present_sources: models.map((m) => m.id),
    hazard: "AA==",
    ar_b0: "AA==",
    ar_a0: "AA==",
    rv_coefs: { f32: "AA==" },
    rv_shared: "AA==",
    psi_splines: {
      "9": { x_max: 1.0, y: "AA==", dy: "AA==" },
    },
    pvs: Array.from({ length: 5 }, () => ({
      mu0: "AA==",
      sc: "AA==",
      u_cot: "AA==",
      damp_c: 0.5,
      Q: createValidMatrix(),
      W1: createValidMatrix(),
      b1: "AA==",
      r1: 1,
      W3: createValidMatrix(),
      b3: "AA==",
      r3: 1,
    })),
    vmfs: Array.from({ length: 6 }, () => ({
      r: 9,
      mu0: "AA==",
      sc: "AA==",
      P_proj: createValidMatrix(),
      offset_sub: "AA==",
      M_unit_base: "AA==",
      kappa_c: "AA==",
      rho_c: "AA==",
      rho_sib: "AA==",
      eff_n: "AA==",
      open_est: {},
    })),
    kr_mm: {
      n_lm: 1,
      bw: 1.0,
      mu: "AA==",
      sd: "AA==",
      P_krr: createValidMatrix(),
      Z_lm: createValidMatrix(),
      alpha_rbf: "AA==",
      alpha_lap: "AA==",
      H_rbf: createValidMatrix(),
      H_lap: createValidMatrix(),
    },
    ref_et: {
      mu_c: "AA==",
      sc_c: "AA==",
      mu_g: "AA==",
      sc_g: "AA==",
      pairs: [],
    },
    sref_b4: {
      scalers: [],
      pairs: [],
    },
    theta_1: "AA==",
    theta_3: "AA==",
    tau_1: 1.2,
    tau_2: 1.4,
    tau_3: 1.6,
  };

  return {
    schema: UNIFIED_BANK_SCHEMA,
    built_at: "2026-12-23T06:52:19.315977+00:00",
    models,
    calibration: {
      "1": { beta: 1.2, cv_accuracy: 0.8 },
      "2": { beta: 1.4, cv_accuracy: null },
      "3": { beta: 1.6, cv_accuracy: 0.9 },
    },
    v6_portable: portable,
    ...overrides,
  };
}

function withTempFile(name: string, content: string, fn: (filePath: string) => void) {
  const tempDir = path.resolve(rootDir, ".temp");
  if (!fs.existsSync(tempDir)) {
    fs.mkdirSync(tempDir, { recursive: true });
  }
  const tempFile = path.resolve(tempDir, name);
  fs.writeFileSync(tempFile, content, "utf-8");
  try {
    fn(tempFile);
  } finally {
    const trashDir = path.resolve(tempDir, "trash");
    if (!fs.existsSync(trashDir)) {
      fs.mkdirSync(trashDir, { recursive: true });
    }
    if (fs.existsSync(tempFile)) {
      fs.renameSync(tempFile, path.resolve(trashDir, `${name}-${Date.now()}`));
    }
  }
}

describe("sync-upstream", () => {
  it("normalizeText 能正确消除 CRLF 与换行空白差异", () => {
    const inputWithCrlf = "  {\r\n  \"test\": 123\r\n}  \r\n";
    const expected = "{\n  \"test\": 123\n}";
    expect(normalizeText(inputWithCrlf)).toBe(expected);
    expect(normalizeText("")).toBe("");
    expect(normalizeText(null as unknown as string)).toBe("");
  });

  it("compareBankModels 能精准对比模型变动", () => {
    const oldModels = [{ id: "model-a" }, { id: "model-b" }, { id: "model-c" }];

    const sameResult = compareBankModels(oldModels, [
      { id: "model-a" },
      { id: "model-b" },
      { id: "model-c" },
    ]);
    expect(sameResult.isModelListEqual).toBe(true);
    expect(sameResult.added).toHaveLength(0);
    expect(sameResult.removed).toHaveLength(0);

    const addedResult = compareBankModels(oldModels, [
      { id: "model-a" },
      { id: "model-b" },
      { id: "model-c" },
      { id: "model-d" },
    ]);
    expect(addedResult.isModelListEqual).toBe(false);
    expect(addedResult.added).toEqual(["model-d"]);
    expect(addedResult.removed).toHaveLength(0);

    const diffResult = compareBankModels(oldModels, [
      { id: "model-b" },
      { id: "model-c" },
      { id: "model-e" },
    ]);
    expect(diffResult.isModelListEqual).toBe(false);
    expect(diffResult.added).toEqual(["model-e"]);
    expect(diffResult.removed).toEqual(["model-a"]);
  });

  it("compareBankFile 能正确区分未变更、已变更、schema 升级与新增状态", () => {
    const sampleLegacy = JSON.stringify({
      schema: "robust-number-fingerprint-bank",
      models: [{ id: "m1" }],
      calibration: { "1": { beta: 1 } },
      robust: {},
    });
    const sampleBankA = JSON.stringify(createValidV6Bank());
    const sampleBankB = JSON.stringify(
      createValidV6Bank({
        models: [
          { id: "m1", counts: [1] },
          { id: "m2", counts: [1] },
          { id: "m3", counts: [1] },
        ],
      })
    );
    const sampleBankC = JSON.stringify(
      createValidV6Bank({
        built_at: "2026-12-24T00:00:00Z",
      })
    );

    const addRes = compareBankFile(null, sampleBankA, true);
    expect(addRes.status).toBe("added");
    expect(addRes.summary).toContain("本地缺失");

    const unchangedRes = compareBankFile(sampleBankA, sampleBankA + "\r\n", true);
    expect(unchangedRes.status).toBe("unchanged");
    expect(unchangedRes.summary).toContain("完全一致");

    const upgradeRes = compareBankFile(sampleLegacy, sampleBankA, true);
    expect(upgradeRes.status).toBe("modified");
    expect(upgradeRes.details.some((d: string) => d.includes("robust-number-fingerprint-bank"))).toBe(true);
    expect(upgradeRes.details.some((d: string) => d.includes(UNIFIED_BANK_SCHEMA))).toBe(true);

    const modelDiffRes = compareBankFile(sampleBankA, sampleBankB, true);
    expect(modelDiffRes.status).toBe("modified");
    expect(modelDiffRes.summary).toContain("模型清单变动");
    expect(modelDiffRes.details.some((d: string) => d.includes("新增模型 (1): m3"))).toBe(true);

    const paramDiffRes = compareBankFile(sampleBankA, sampleBankC, true);
    expect(paramDiffRes.status).toBe("modified");
    expect(paramDiffRes.summary).toContain("特征参数更新");

    const textDiffRes = compareBankFile("abc", "abcdef", false);
    expect(textDiffRes.status).toBe("modified");
    expect(textDiffRes.summary).toContain("内容更新");
  });

  it("validateBank 严格校验 v6 指纹库并拒绝 v5/损坏结构", () => {
    expect(() => validateBank(null)).toThrow(/不是有效的 JSON 对象/);
    expect(() =>
      validateBank({
        schema: "robust-number-fingerprint-bank",
        models: [{ id: "m1" }],
        calibration: {},
        robust: {},
      })
    ).toThrow(/schema 不兼容/);

    expect(() => validateBank(createValidV6Bank())).not.toThrow();
    expect(() => validateBank(createValidV6Bank({ built_at: "" }))).toThrow(/built_at/);
    expect(() => validateBank(createValidV6Bank({ models: [] }))).toThrow(/models 列表/);
    expect(() =>
      validateBank(
        createValidV6Bank({
          models: [
            { id: "m1", counts: [] },
            { id: "m1", counts: [] },
          ],
        })
      )
    ).toThrow(/重复的模型 id/);

    expect(() =>
      validateBank(
        createValidV6Bank({
          calibration: {
            "1": { beta: 1, cv_accuracy: 0.5 },
            "2": { beta: 1, cv_accuracy: 0.5 },
          },
        })
      )
    ).toThrow(/calibration 缺少 "3"/);

    expect(() =>
      validateBank(
        createValidV6Bank({
          calibration: {
            "1": { beta: 0, cv_accuracy: 0.5 },
            "2": { beta: 1, cv_accuracy: 0.5 },
            "3": { beta: 1, cv_accuracy: 0.5 },
          },
        })
      )
    ).toThrow(/beta/);

    const badSchemaPortable = createValidV6Bank();
    (badSchemaPortable.v6_portable as Record<string, unknown>).schema = "bad";
    expect(() => validateBank(badSchemaPortable)).toThrow(/v6_portable\.schema/);

    const badMPortable = createValidV6Bank();
    (badMPortable.v6_portable as Record<string, unknown>).M = 99;
    expect(() => validateBank(badMPortable)).toThrow(/v6_portable\.M/);

    const missingSplinePortable = createValidV6Bank();
    (missingSplinePortable.v6_portable.vmfs[0] as Record<string, unknown>).r = 2;
    expect(() => validateBank(missingSplinePortable)).toThrow(/psi_splines/);

    const missingTensorPortable = createValidV6Bank();
    delete (missingTensorPortable.v6_portable as Record<string, unknown>).hazard;
    expect(() => validateBank(missingTensorPortable)).toThrow(/hazard/);
  });

  it("validateScorer 校验上游评分器必备导出", () => {
    const scorerSource = fs.readFileSync(
      path.resolve(rootDir, "src/utils/fingerprintCore.js"),
      "utf-8"
    );
    expect(() => validateScorer(scorerSource)).not.toThrow();
    expect(() => validateScorer("")).toThrow(/为空/);
    expect(() => validateScorer("export function parseNumbers() {}")).toThrow(/缺少必需导出/);
  });

  it("checkFallbackDiff 与 updateProbeTestFallback 支持静态更新和动态跳过", () => {
    withTempFile(
      "test-store-static.ts",
      "const totalBankModelsCount = unifiedBank?.models?.length || 18;\n",
      (tempFile) => {
        expect(checkFallbackDiff(18, [tempFile])).toHaveLength(0);
        const diffs = checkFallbackDiff(23, [tempFile]);
        expect(diffs).toHaveLength(1);
        expect(diffs[0].current).toBe(18);
        expect(diffs[0].target).toBe(23);

        const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
        try {
          const result = updateProbeTestFallback(23, [tempFile]);
          expect(result.updatedFiles).toEqual([tempFile]);
          expect(fs.readFileSync(tempFile, "utf-8")).toContain("|| 23;");
        } finally {
          logSpy.mockRestore();
        }
      }
    );

    const dynamicSource =
      "const totalBankModelsCount = computed(() => activeUnifiedBank.value.models?.length ?? 0);\n";
    withTempFile("test-store-dynamic.ts", dynamicSource, (tempFile) => {
      expect(checkFallbackDiff(23, [tempFile])).toHaveLength(0);
      const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
      try {
        const result = updateProbeTestFallback(23, [tempFile]);
        expect(result.updatedFiles).toHaveLength(0);
        expect(result.skippedFiles).toEqual([tempFile]);
        expect(fs.readFileSync(tempFile, "utf-8")).toBe(dynamicSource);
        expect(logSpy).toHaveBeenCalled();
      } finally {
        logSpy.mockRestore();
      }
    });
  });
});
