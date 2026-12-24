import { beforeEach, describe, expect, it, vi } from "vitest";
import { createPinia, setActivePinia } from "pinia";
import probeTestSource from "./probeTest.ts?raw";
import probeRunnerSource from "../services/probeRunner.ts?raw";
import probeEvaluationSource from "../utils/probeEvaluation.ts?raw";
import probeHistorySource from "../utils/probeHistory.ts?raw";
import {
  clearPendingFingerprintUpdate,
  getBundledUnifiedBank,
  setFingerprintBankStorage,
  setPersistedUpdateStatus,
  type FingerprintBankStorage,
  type StoredUnifiedBankRecord,
} from "../services/fingerprintSync";
import { useProbeTestStore } from "./probeTest";
import { useToastStore } from "./toast";
import type { UnifiedBank } from "../utils/fingerprint";

const localStorageMap = new Map<string, string>();
vi.stubGlobal("localStorage", {
  getItem: (key: string) => localStorageMap.get(key) ?? null,
  setItem: (key: string, value: string) => {
    localStorageMap.set(key, String(value));
  },
  removeItem: (key: string) => {
    localStorageMap.delete(key);
  },
  clear: () => localStorageMap.clear(),
});

function createMemoryStorage(): FingerprintBankStorage & {
  record: StoredUnifiedBankRecord | null;
  failSet?: Error;
} {
  return {
    record: null,
    async get() {
      return this.record;
    },
    async set(record) {
      if (this.failSet) throw this.failSet;
      this.record = record;
    },
    async delete() {
      this.record = null;
    },
  };
}

function makeNewerBank(deltaMs: number): UnifiedBank {
  const cloned = JSON.parse(JSON.stringify(getBundledUnifiedBank())) as UnifiedBank;
  cloned.built_at = new Date(Date.parse(cloned.built_at) + deltaMs).toISOString();
  const last = cloned.models[cloned.models.length - 1];
  const oldId = last.id;
  last.id = "gpt-store-test-new";
  last.display_name = "gpt-store-test-new";
  const sources = cloned.v6_portable?.present_sources;
  if (Array.isArray(sources)) {
    const idx = sources.indexOf(oldId);
    if (idx !== -1) sources[idx] = "gpt-store-test-new";
  }
  return cloned;
}

describe("probeTest 模块结构", () => {
  it("采用 shallowRef、动态 computed 模型总数且禁用原生 alert", () => {
    expect(probeTestSource).toContain("shallowRef<UnifiedBank>");
    expect(probeTestSource).toMatch(/const\s+totalBankModelsCount\s*=\s*computed\(/);
    expect(probeTestSource).not.toMatch(/\balert\s*\(/);
  });

  it("probeTest.ts 保持精简至 500 行以内", () => {
    const lineCount = probeTestSource.split("\n").length;
    expect(lineCount, `probeTest.ts 期望在 500 行以内，当前行数: ${lineCount}`).toBeLessThan(500);
  });

  it("拆分文件均已存在且包含核心导出", () => {
    expect(probeRunnerSource).toContain("export async function executeSingleProbe");
    expect(probeEvaluationSource).toContain("export function createInitialSteps");
    expect(probeEvaluationSource).toContain("export function formatProbeStepResult");
    expect(probeEvaluationSource).toContain("export function performFinalEvaluation");
    expect(probeHistorySource).toContain("export function loadInitialProbeHistory");
    expect(probeHistorySource).toContain("export function persistProbeHistory");
  });

  it("useProbeTestStore 包含所有既有与新增导出", () => {
    const requiredExports = [
      "isRunning",
      "hasStarted",
      "hasResult",
      "progressPercent",
      "completedCount",
      "totalCount",
      "statusTitle",
      "statusDesc",
      "steps",
      "currentChallenges",
      "statusAlert",
      "analysisResult",
      "currentProbeHistoryItem",
      "totalBankModelsCount",
      "probeHistoryList",
      "testedModel",
      "activeBankSource",
      "activeBankBuiltAt",
      "hasFingerprintUpdate",
      "isCheckingFingerprintUpdate",
      "isUpdatingFingerprint",
      "fingerprintUpdateInfo",
      "fingerprintUpdateError",
      "checkFingerprintUpdateManual",
      "handleUpdateFingerprint",
      "handleResetFingerprintBank",
      "performFingerprintUpdate",
      "initStartupFingerprintCheck",
      "isDetailModalOpen",
      "selectedDetailIndex",
      "openDetailModal",
      "closeDetailModal",
      "startTest",
      "cancelTest",
      "resetTest",
      "refreshQuestions",
      "refreshSingleQuestion",
      "retrySingleQuestion",
      "deleteProbeHistoryItem",
      "clearProbeHistory",
      "applyHistoryItem",
    ];

    for (const exp of requiredExports) {
      expect(probeTestSource, `useProbeTestStore 导出对象应包含 ${exp}`).toContain(exp);
    }
  });
});

describe("useProbeTestStore 指纹库状态流转", () => {
  beforeEach(() => {
    localStorageMap.clear();
    clearPendingFingerprintUpdate();
    setFingerprintBankStorage(null);
    setActivePinia(createPinia());
    vi.restoreAllMocks();
  });

  it("totalBankModelsCount 与 activeBankBuiltAt 随 activeUnifiedBank 动态变化", () => {
    const store = useProbeTestStore();
    const bundled = getBundledUnifiedBank();
    expect(store.activeBankSource).toBe("builtin");
    expect(store.totalBankModelsCount).toBe(bundled.models.length);
    expect(store.activeBankBuiltAt).toBe(bundled.built_at);

    const smaller = {
      ...bundled,
      built_at: "2027-01-01T00:00:00.000Z",
      models: bundled.models.slice(0, 2),
    } as UnifiedBank;
    store.activeUnifiedBank = smaller;
    expect(store.totalBankModelsCount).toBe(2);
    expect(store.activeBankBuiltAt).toBe("2027-01-01T00:00:00.000Z");
  });

  it("启动检测始终复查远端并清理过期的 hasFingerprintUpdate 标记", async () => {
    const storage = createMemoryStorage();
    setFingerprintBankStorage(storage);
    setPersistedUpdateStatus(true);

    vi.spyOn(globalThis, "fetch").mockImplementation(
      async () => new Response(JSON.stringify(getBundledUnifiedBank()), { status: 200 })
    );

    const store = useProbeTestStore();
    expect(store.hasFingerprintUpdate).toBe(true);
    await store.initStartupFingerprintCheck();
    expect(store.hasFingerprintUpdate).toBe(false);
    expect(store.fingerprintUpdateInfo).toBeNull();
  });

  it("手动检查 -> 应用更新单次下载 -> 恢复内置全流程通过 Toast 反馈", async () => {
    const storage = createMemoryStorage();
    setFingerprintBankStorage(storage);
    const newerBank = makeNewerBank(86_400_000);
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(
      async () => new Response(JSON.stringify(newerBank), { status: 200 })
    );

    const store = useProbeTestStore();
    const toastStore = useToastStore();

    await store.checkFingerprintUpdateManual();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(store.hasFingerprintUpdate).toBe(true);
    expect(store.fingerprintUpdateInfo?.addedModels).toEqual(["gpt-store-test-new"]);
    expect(toastStore.toastState.isOpen).toBe(true);

    await store.handleUpdateFingerprint();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(store.activeBankSource).toBe("remote");
    expect(store.activeBankBuiltAt).toBe(newerBank.built_at);
    expect(store.hasFingerprintUpdate).toBe(false);
    expect(toastStore.toastState.type).toBe("success");

    await store.handleResetFingerprintBank();
    expect(store.activeBankSource).toBe("builtin");
    expect(store.activeBankBuiltAt).toBe(getBundledUnifiedBank().built_at);
    expect(storage.record).toBeNull();
  });

  it("存储失败时不伪装更新成功并清理标记", async () => {
    const storage = createMemoryStorage();
    storage.failSet = new Error("disk full");
    setFingerprintBankStorage(storage);
    const newerBank = makeNewerBank(86_400_000);
    vi.spyOn(globalThis, "fetch").mockImplementation(
      async () => new Response(JSON.stringify(newerBank), { status: 200 })
    );

    const store = useProbeTestStore();
    const toastStore = useToastStore();

    await store.checkFingerprintUpdateManual();
    await store.handleUpdateFingerprint();
    expect(store.activeBankSource).toBe("builtin");
    expect(store.hasFingerprintUpdate).toBe(false);
    expect(store.fingerprintUpdateError).toContain("disk full");
    expect(toastStore.toastState.type).toBe("error");
  });

  it("缺少 API 配置时使用 Toast 提示而非原生 alert", async () => {
    const store = useProbeTestStore();
    const toastStore = useToastStore();
    await store.startTest({
      baseUrl: "",
      apiKey: "",
      apiFormat: "openai",
      modelName: "",
      reasoningEffort: "",
      stream: true,
    });
    expect(toastStore.toastState.isOpen).toBe(true);
    expect(toastStore.toastState.type).toBe("warning");
  });
});
