import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  CUSTOM_UNIFIED_BANK_KEY,
  FINGERPRINT_IDB_ACTIVE_KEY,
  FINGERPRINT_UPDATE_AVAILABLE_KEY,
  LEGACY_CUSTOM_UNIFIED_BANK_KEY,
  UPSTREAM_BANK_FALLBACK_URL,
  UPSTREAM_BANK_PRIMARY_URL,
  FingerprintSyncError,
  areBanksDifferent,
  checkFingerprintUpdateDetailed,
  clearPendingFingerprintUpdate,
  diffUnifiedBanks,
  executeFingerprintUpdate,
  fetchRemoteUnifiedBank,
  getBundledUnifiedBank,
  getPendingFingerprintUpdate,
  getPersistedUpdateStatus,
  loadActiveUnifiedBank,
  loadActiveUnifiedBankAsync,
  normalizeBankText,
  resetToBuiltinUnifiedBank,
  setFingerprintBankStorage,
  setPersistedUpdateStatus,
  validateUnifiedBank,
  type FingerprintBankStorage,
  type StoredUnifiedBankRecord,
} from "./fingerprintSync";
import { UNIFIED_BANK_SCHEMA, type UnifiedBank } from "../utils/fingerprint";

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
  setCalls: number;
  deleteCalls: number;
  failSetError: Error | null;
} {
  return {
    record: null,
    setCalls: 0,
    deleteCalls: 0,
    failSetError: null,
    async get() {
      return this.record;
    },
    async set(record: StoredUnifiedBankRecord) {
      this.setCalls += 1;
      if (this.failSetError) throw this.failSetError;
      this.record = record;
    },
    async delete() {
      this.deleteCalls += 1;
      this.record = null;
    },
  };
}

function cloneBundledBank(options?: {
  builtAt?: string;
  renameLastModelTo?: string;
}): UnifiedBank {
  const cloned = JSON.parse(JSON.stringify(getBundledUnifiedBank())) as UnifiedBank;
  if (options?.builtAt !== undefined) {
    cloned.built_at = options.builtAt;
  }
  if (options?.renameLastModelTo && cloned.models.length > 0) {
    const last = cloned.models[cloned.models.length - 1];
    const oldId = last.id;
    last.id = options.renameLastModelTo;
    last.display_name = options.renameLastModelTo;
    const sources = cloned.v6_portable?.present_sources;
    if (Array.isArray(sources)) {
      const idx = sources.indexOf(oldId);
      if (idx !== -1) sources[idx] = options.renameLastModelTo;
    }
  }
  return cloned;
}

function buildOffsetTimestamp(baseIso: string, deltaMs: number): string {
  const baseMs = Date.parse(baseIso);
  return new Date((Number.isFinite(baseMs) ? baseMs : Date.parse("2026-12-23T00:00:00.000Z")) + deltaMs).toISOString();
}

function createV5RobustBank() {
  return {
    schema: "robust-number-fingerprint-bank",
    built_at: "2026-10-09T06:24:27.469312+00:00",
    models: [{ id: "m1", display_name: "M1", counts: [1, 2, 3] }],
    calibration: {
      "1": { beta: 1, cv_accuracy: 0.9 },
      "2": { beta: 1, cv_accuracy: 0.95 },
      "3": { beta: 1, cv_accuracy: 0.98 },
    },
    robust: { hellinger: {}, ordered_blocks: {} },
  };
}

beforeEach(() => {
  localStorageMap.clear();
  clearPendingFingerprintUpdate();
  setFingerprintBankStorage(null);
});

afterEach(() => {
  vi.restoreAllMocks();
  setFingerprintBankStorage(null);
  clearPendingFingerprintUpdate();
});

describe("fingerprintSync", () => {
  it("validateUnifiedBank: 通过真实内置 v6 指纹库并拒绝 v5 robust 或损坏结构", () => {
    const bundled = getBundledUnifiedBank();
    expect(validateUnifiedBank(bundled)).toBe(true);

    expect(validateUnifiedBank(null)).toBe(false);
    expect(validateUnifiedBank(undefined)).toBe(false);
    expect(validateUnifiedBank("string")).toBe(false);
    expect(validateUnifiedBank({})).toBe(false);
    expect(validateUnifiedBank(createV5RobustBank())).toBe(false);

    const missingPortable = JSON.parse(JSON.stringify(bundled));
    delete missingPortable.v6_portable;
    expect(validateUnifiedBank(missingPortable)).toBe(false);

    const wrongModelCount = JSON.parse(JSON.stringify(bundled));
    wrongModelCount.v6_portable.M = bundled.models.length + 1;
    expect(validateUnifiedBank(wrongModelCount)).toBe(false);
  });

  it("normalizeBankText: 归一化 CRLF 与首尾空白", () => {
    expect(normalizeBankText("  line1\r\nline2\r\n  ")).toBe("line1\nline2");
    expect(normalizeBankText("")).toBe("");
    expect(normalizeBankText(null as unknown as string)).toBe("");
  });

  it("diffUnifiedBanks / areBanksDifferent: 支持无序去重比对、重复 ID 检测与增删清单", () => {
    const bankA = {
      schema: UNIFIED_BANK_SCHEMA,
      built_at: "2026-12-23T06:52:19.000Z",
      models: [{ id: "model-1" }, { id: "model-2" }],
    } as unknown as UnifiedBank;

    const bankReorderedSameInstant = {
      schema: UNIFIED_BANK_SCHEMA,
      built_at: "2026-12-23T06:52:19+00:00",
      models: [{ id: "model-2" }, { id: "model-1" }],
    } as unknown as UnifiedBank;

    expect(areBanksDifferent(bankA, bankReorderedSameInstant)).toBe(false);
    expect(diffUnifiedBanks(bankA, bankReorderedSameInstant).addedModels).toEqual([]);
    expect(diffUnifiedBanks(bankA, bankReorderedSameInstant).removedModels).toEqual([]);

    // 长度相同但包含重复 ID：旧逻辑仅单向遍历 remote 会漏判 model-2 被移除
    const bankDuplicateDrop = {
      schema: UNIFIED_BANK_SCHEMA,
      built_at: "2026-12-23T06:52:19.000Z",
      models: [{ id: "model-1" }, { id: "model-1" }],
    } as unknown as UnifiedBank;
    const dupDiff = diffUnifiedBanks(bankA, bankDuplicateDrop);
    expect(dupDiff.different).toBe(true);
    expect(dupDiff.addedModels).toEqual([]);
    expect(dupDiff.removedModels).toEqual(["model-2"]);

    const bankNewer = {
      schema: UNIFIED_BANK_SCHEMA,
      built_at: "2026-12-24T06:52:19.000Z",
      models: [{ id: "model-1" }, { id: "model-2" }, { id: "model-3" }],
    } as unknown as UnifiedBank;
    const newerDiff = diffUnifiedBanks(bankA, bankNewer);
    expect(newerDiff.different).toBe(true);
    expect(newerDiff.addedModels).toEqual(["model-3"]);

    const bankDifferentSchema = {
      schema: "other-schema",
      built_at: "2026-12-23T06:52:19.000Z",
      models: [{ id: "model-1" }, { id: "model-2" }],
    } as unknown as UnifiedBank;
    expect(areBanksDifferent(bankA, bankDifferentSchema)).toBe(true);
  });

  it("fetchRemoteUnifiedBank: 仅发送简单 CORS 请求头并返回元数据", async () => {
    const bank = getBundledUnifiedBank();
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify(bank), {
        status: 200,
        headers: { etag: '"abc123"' },
      })
    );

    const result = await fetchRemoteUnifiedBank();
    expect(result.sourceUrl).toBe(UPSTREAM_BANK_PRIMARY_URL);
    expect(result.etag).toBe('"abc123"');
    expect(result.parsedBank.models.length).toBe(bank.models.length);

    const options = fetchMock.mock.calls[0][1] as RequestInit;
    expect(options.headers).toEqual({ Accept: "application/json" });
    expect(options.cache).toBe("no-cache");
  });

  it("fetchRemoteUnifiedBank: schema 不兼容或 JSON 非法时立即终止，禁止回退 jsDelivr", async () => {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(new Response(JSON.stringify(createV5RobustBank()), { status: 200 }));

    await expect(fetchRemoteUnifiedBank()).rejects.toMatchObject({
      name: "FingerprintSyncError",
      code: "schema_incompatible",
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    fetchMock.mockReset();
    fetchMock.mockResolvedValueOnce(new Response("{not-json", { status: 200 }));
    await expect(fetchRemoteUnifiedBank()).rejects.toMatchObject({
      name: "FingerprintSyncError",
      code: "invalid_json",
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("fetchRemoteUnifiedBank: 网络错误、HTTP 错误或超时时回退 jsDelivr", async () => {
    const bank = getBundledUnifiedBank();
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockRejectedValueOnce(new TypeError("network down"))
      .mockResolvedValueOnce(new Response(JSON.stringify(bank), { status: 200 }));

    const result = await fetchRemoteUnifiedBank();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[1][0]).toBe(UPSTREAM_BANK_FALLBACK_URL);
    expect(result.sourceUrl).toBe(UPSTREAM_BANK_FALLBACK_URL);

    fetchMock.mockReset();
    fetchMock
      .mockImplementationOnce(
        (_url, init) =>
          new Promise((_resolve, reject) => {
            init?.signal?.addEventListener("abort", () => {
              const err = new Error("aborted");
              err.name = "AbortError";
              reject(err);
            });
          })
      )
      .mockImplementationOnce(
        (_url, init) =>
          new Promise((_resolve, reject) => {
            init?.signal?.addEventListener("abort", () => {
              const err = new Error("aborted");
              err.name = "AbortError";
              reject(err);
            });
          })
      );

    await expect(fetchRemoteUnifiedBank(20)).rejects.toMatchObject({
      name: "FingerprintSyncError",
      code: "timeout",
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("check + execute: 单次下载复用待应用数据并以压缩 JSON + 元数据写入存储", async () => {
    const bundled = getBundledUnifiedBank();
    const storage = createMemoryStorage();
    const newerBuiltAt = buildOffsetTimestamp(bundled.built_at, 86_400_000);
    const removedId = bundled.models[bundled.models.length - 1].id;
    const remoteBank = cloneBundledBank({
      builtAt: newerBuiltAt,
      renameLastModelTo: "gpt-test-remote-model",
    });
    const prettyRemote = JSON.stringify(remoteBank, null, 2);

    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(prettyRemote, {
        status: 200,
        headers: { etag: '"etag-v6"' },
      })
    );

    const checkResult = await checkFingerprintUpdateDetailed(bundled);
    expect(checkResult.hasUpdate).toBe(true);
    expect(checkResult.summary?.builtAt).toBe(newerBuiltAt);
    expect(checkResult.summary?.addedModels).toEqual(["gpt-test-remote-model"]);
    expect(checkResult.summary?.removedModels).toEqual([removedId]);
    expect(checkResult.summary?.sourceUrl).toBe(UPSTREAM_BANK_PRIMARY_URL);
    expect(getPendingFingerprintUpdate()).toEqual(checkResult.summary);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const applied = await executeFingerprintUpdate({ storage });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(applied.built_at).toBe(newerBuiltAt);
    expect(storage.setCalls).toBe(1);
    expect(storage.record?.key).toBe(FINGERPRINT_IDB_ACTIVE_KEY);
    expect(storage.record?.rawJson.includes("\n")).toBe(false);
    expect(storage.record?.metadata.schema).toBe(UNIFIED_BANK_SCHEMA);
    expect(storage.record?.metadata.builtAt).toBe(newerBuiltAt);
    expect(storage.record?.metadata.modelCount).toBe(remoteBank.models.length);
    expect(storage.record?.metadata.etag).toBe('"etag-v6"');
    expect(storage.record?.metadata.sourceUrl).toBe(UPSTREAM_BANK_PRIMARY_URL);
    expect(getPendingFingerprintUpdate()).toBeNull();
    expect(getPersistedUpdateStatus()).toBe(false);

    const loaded = await loadActiveUnifiedBankAsync(storage);
    expect(loaded.source).toBe("remote");
    expect(loaded.builtAt).toBe(newerBuiltAt);
    expect(loaded.modelCount).toBe(remoteBank.models.length);
  });

  it("checkFingerprintUpdateDetailed: 远端 built_at 更旧时不触发降级更新", async () => {
    const bundled = getBundledUnifiedBank();
    const olderBank = cloneBundledBank({
      builtAt: buildOffsetTimestamp(bundled.built_at, -86_400_000),
    });
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify(olderBank), { status: 200 })
    );

    const res = await checkFingerprintUpdateDetailed(bundled);
    expect(res.hasUpdate).toBe(false);
    expect(res.summary).toBeNull();
    expect(getPendingFingerprintUpdate()).toBeNull();
  });

  it("缓存失效与旧版 localStorage 清理: built_at <= 内置或不可解析时自动清除并回退", async () => {
    const bundled = getBundledUnifiedBank();
    const storage = createMemoryStorage();
    localStorage.setItem(CUSTOM_UNIFIED_BANK_KEY, '{"legacy":true}');
    localStorage.setItem(LEGACY_CUSTOM_UNIFIED_BANK_KEY, '{"legacy":true}');
    setPersistedUpdateStatus(true);

    const sameTimeBank = cloneBundledBank({ builtAt: bundled.built_at });
    storage.record = {
      key: FINGERPRINT_IDB_ACTIVE_KEY,
      rawJson: JSON.stringify(sameTimeBank),
      metadata: {
        schema: UNIFIED_BANK_SCHEMA,
        builtAt: bundled.built_at,
        modelCount: sameTimeBank.models.length,
        modelIds: sameTimeBank.models.map((m) => m.id),
        etag: null,
        savedAt: new Date().toISOString(),
      },
    };

    const resEqual = await loadActiveUnifiedBankAsync(storage);
    expect(resEqual.source).toBe("builtin");
    expect(resEqual.invalidated).toBe(true);
    expect(storage.deleteCalls).toBe(1);
    expect(storage.record).toBeNull();
    expect(getPersistedUpdateStatus()).toBe(false);
    expect(localStorage.getItem(CUSTOM_UNIFIED_BANK_KEY)).toBeNull();
    expect(localStorage.getItem(LEGACY_CUSTOM_UNIFIED_BANK_KEY)).toBeNull();

    // 不可解析时间戳
    const invalidDateBank = cloneBundledBank({ builtAt: "not-a-date" });
    setPersistedUpdateStatus(true);
    storage.record = {
      key: FINGERPRINT_IDB_ACTIVE_KEY,
      rawJson: JSON.stringify(invalidDateBank),
      metadata: {
        schema: UNIFIED_BANK_SCHEMA,
        builtAt: "not-a-date",
        modelCount: invalidDateBank.models.length,
        modelIds: [],
        etag: null,
        savedAt: "",
      },
    };
    const resInvalidDate = await loadActiveUnifiedBankAsync(storage);
    expect(resInvalidDate.source).toBe("builtin");
    expect(resInvalidDate.invalidated).toBe(true);
    expect(getPersistedUpdateStatus()).toBe(false);

    // 同步 loadActiveUnifiedBank 同样清理旧 key 并返回内置题库
    localStorage.setItem(LEGACY_CUSTOM_UNIFIED_BANK_KEY, "stale");
    const syncBank = loadActiveUnifiedBank();
    expect(syncBank.models.length).toBe(bundled.models.length);
    expect(localStorage.getItem(LEGACY_CUSTOM_UNIFIED_BANK_KEY)).toBeNull();
  });

  it("存储写入失败时清除更新标记并抛错；无 indexedDB 环境优雅降级", async () => {
    const bundled = getBundledUnifiedBank();
    const newerBank = cloneBundledBank({
      builtAt: buildOffsetTimestamp(bundled.built_at, 86_400_000),
    });
    vi.spyOn(globalThis, "fetch").mockImplementation(
      async () => new Response(JSON.stringify(newerBank), { status: 200 })
    );

    const failingStorage = createMemoryStorage();
    failingStorage.failSetError = new Error("QuotaExceededError");
    setPersistedUpdateStatus(true);

    await checkFingerprintUpdateDetailed(bundled);
    await expect(executeFingerprintUpdate({ storage: failingStorage })).rejects.toThrow(
      FingerprintSyncError
    );
    expect(localStorage.getItem(FINGERPRINT_UPDATE_AVAILABLE_KEY)).toBe("false");
    expect(getPendingFingerprintUpdate()).toBeNull();

    // Node 默认无 indexedDB：读取回退内置，重置不抛错，写入抛出 storage_error
    const loadedNoIdb = await loadActiveUnifiedBankAsync();
    expect(loadedNoIdb.source).toBe("builtin");
    const resetNoIdb = await resetToBuiltinUnifiedBank();
    expect(resetNoIdb.source).toBe("builtin");
    await expect(executeFingerprintUpdate()).rejects.toMatchObject({
      code: "storage_error",
    });
  });

  it("resetToBuiltinUnifiedBank: 清除远端缓存、旧 key 与更新标记", async () => {
    const storage = createMemoryStorage();
    storage.record = {
      key: FINGERPRINT_IDB_ACTIVE_KEY,
      rawJson: "{}",
      metadata: {
        schema: UNIFIED_BANK_SCHEMA,
        builtAt: "2099-01-01T00:00:00.000Z",
        modelCount: 1,
        modelIds: ["x"],
        etag: null,
        savedAt: "",
      },
    };
    localStorage.setItem(CUSTOM_UNIFIED_BANK_KEY, "stale");
    localStorage.setItem(LEGACY_CUSTOM_UNIFIED_BANK_KEY, "stale");
    setPersistedUpdateStatus(true);

    const res = await resetToBuiltinUnifiedBank(storage);
    expect(res.source).toBe("builtin");
    expect(storage.record).toBeNull();
    expect(getPersistedUpdateStatus()).toBe(false);
    expect(localStorage.getItem(CUSTOM_UNIFIED_BANK_KEY)).toBeNull();
    expect(localStorage.getItem(LEGACY_CUSTOM_UNIFIED_BANK_KEY)).toBeNull();
  });
});
