import {
  UNIFIED_BANK_SCHEMA,
  V6_PORTABLE_SCHEMA,
  validateV6Bank,
  type UnifiedBank,
} from "../utils/fingerprint";
import rawUnifiedBank from "../data/unified_bank.json" with { type: "json" };

export { UNIFIED_BANK_SCHEMA, V6_PORTABLE_SCHEMA, validateV6Bank };

export const FINGERPRINT_UPDATE_AVAILABLE_KEY = "modeltrace_fingerprint_update_available";
export const CUSTOM_UNIFIED_BANK_KEY = "modeltrace_custom_unified_bank";
export const LEGACY_CUSTOM_UNIFIED_BANK_KEY = "ai_detector_custom_unified_bank_v1";

export const UPSTREAM_BANK_PRIMARY_URL =
  "https://raw.githubusercontent.com/xqy2006/ModelTrace/main/data/unified_bank.json";
export const UPSTREAM_BANK_FALLBACK_URL =
  "https://cdn.jsdelivr.net/gh/xqy2006/ModelTrace@main/data/unified_bank.json";

export const DEFAULT_FETCH_TIMEOUT_MS = 25000;

export const FINGERPRINT_IDB_NAME = "modeltrace_fingerprint_db";
export const FINGERPRINT_IDB_VERSION = 1;
export const FINGERPRINT_IDB_STORE = "banks";
export const FINGERPRINT_IDB_ACTIVE_KEY = "active_unified_bank";

export type FingerprintSyncErrorCode =
  | "network_error"
  | "timeout"
  | "http_error"
  | "invalid_json"
  | "schema_incompatible"
  | "storage_error";

export class FingerprintSyncError extends Error {
  readonly code: FingerprintSyncErrorCode;
  readonly url?: string;
  readonly status?: number;
  readonly cause?: unknown;

  constructor(
    code: FingerprintSyncErrorCode,
    message: string,
    options?: { url?: string; status?: number; cause?: unknown }
  ) {
    super(message);
    this.name = "FingerprintSyncError";
    this.code = code;
    this.url = options?.url;
    this.status = options?.status;
    this.cause = options?.cause;
  }
}

export interface CachedBankMetadata {
  schema: string;
  builtAt: string;
  modelCount: number;
  modelIds: string[];
  etag: string | null;
  savedAt: string;
  sourceUrl?: string;
}

export interface StoredUnifiedBankRecord {
  key: string;
  rawJson: string;
  metadata: CachedBankMetadata;
}

export interface FingerprintBankStorage {
  get(): Promise<StoredUnifiedBankRecord | null>;
  set(record: StoredUnifiedBankRecord): Promise<void>;
  delete(): Promise<void>;
}

export interface ActiveBankLoadResult {
  bank: UnifiedBank;
  source: "builtin" | "remote";
  builtAt: string;
  modelCount: number;
  metadata?: CachedBankMetadata;
  invalidated?: boolean;
}

export interface BankDiffSummary {
  different: boolean;
  addedModels: string[];
  removedModels: string[];
  modelCount: number;
  builtAt: string;
  schema: string;
}

export interface FingerprintUpdateSummary {
  builtAt: string;
  modelCount: number;
  addedModels: string[];
  removedModels: string[];
  sourceUrl: string;
  schema: string;
}

export interface FingerprintCheckResult {
  hasUpdate: boolean;
  summary: FingerprintUpdateSummary | null;
}

export interface FetchedRemoteBank {
  rawText: string;
  parsedBank: UnifiedBank;
  sourceUrl: string;
  etag: string | null;
}

interface PendingRemoteUpdate {
  rawText: string;
  parsedBank: UnifiedBank;
  sourceUrl: string;
  etag: string | null;
  summary: FingerprintUpdateSummary;
}

let pendingRemoteUpdate: PendingRemoteUpdate | null = null;
let storageOverride: FingerprintBankStorage | null = null;

function openFingerprintDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const idb = globalThis.indexedDB;
    if (!idb) {
      reject(new FingerprintSyncError("storage_error", "当前环境不支持 IndexedDB 持久化存储"));
      return;
    }

    const request = idb.open(FINGERPRINT_IDB_NAME, FINGERPRINT_IDB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(FINGERPRINT_IDB_STORE)) {
        db.createObjectStore(FINGERPRINT_IDB_STORE, { keyPath: "key" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(
        new FingerprintSyncError("storage_error", "打开指纹库本地数据库失败", {
          cause: request.error,
        })
      );
    request.onblocked = () =>
      reject(new FingerprintSyncError("storage_error", "指纹库本地数据库被其他页面占用"));
  });
}

function runIdbTransaction<T>(
  mode: IDBTransactionMode,
  executor: (store: IDBObjectStore) => IDBRequest<T>
): Promise<T> {
  return openFingerprintDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        let settled = false;
        let resultValue: T;
        const tx = db.transaction(FINGERPRINT_IDB_STORE, mode);
        const store = tx.objectStore(FINGERPRINT_IDB_STORE);

        const finish = (fn: () => void) => {
          if (settled) return;
          settled = true;
          db.close();
          fn();
        };

        let request: IDBRequest<T>;
        try {
          request = executor(store);
        } catch (err) {
          tx.abort();
          finish(() =>
            reject(
              new FingerprintSyncError("storage_error", "访问指纹库本地存储失败", {
                cause: err,
              })
            )
          );
          return;
        }

        request.onsuccess = () => {
          resultValue = request.result;
        };
        request.onerror = () => {
          finish(() =>
            reject(
              new FingerprintSyncError("storage_error", "读写指纹库本地存储失败", {
                cause: request.error,
              })
            )
          );
        };
        tx.oncomplete = () => {
          finish(() => resolve(resultValue));
        };
        tx.onerror = () => {
          finish(() =>
            reject(
              new FingerprintSyncError("storage_error", "指纹库本地存储事务失败", {
                cause: tx.error,
              })
            )
          );
        };
        tx.onabort = () => {
          finish(() =>
            reject(
              new FingerprintSyncError("storage_error", "指纹库本地存储事务被中止", {
                cause: tx.error,
              })
            )
          );
        };
      })
  );
}

export function createIndexedDbStorage(): FingerprintBankStorage {
  return {
    async get(): Promise<StoredUnifiedBankRecord | null> {
      if (typeof globalThis.indexedDB === "undefined") {
        return null;
      }
      const record = await runIdbTransaction<StoredUnifiedBankRecord | undefined>(
        "readonly",
        (store) => store.get(FINGERPRINT_IDB_ACTIVE_KEY)
      );
      return record ?? null;
    },
    async set(record: StoredUnifiedBankRecord): Promise<void> {
      if (typeof globalThis.indexedDB === "undefined") {
        throw new FingerprintSyncError("storage_error", "当前环境不支持 IndexedDB 持久化存储");
      }
      await runIdbTransaction<IDBValidKey>("readwrite", (store) => store.put(record));
    },
    async delete(): Promise<void> {
      if (typeof globalThis.indexedDB === "undefined") {
        return;
      }
      await runIdbTransaction<undefined>("readwrite", (store) =>
        store.delete(FINGERPRINT_IDB_ACTIVE_KEY)
      );
    },
  };
}

const defaultIndexedDbStorage = createIndexedDbStorage();

function resolveStorage(storage?: FingerprintBankStorage): FingerprintBankStorage {
  return storage ?? storageOverride ?? defaultIndexedDbStorage;
}

export function setFingerprintBankStorage(storage: FingerprintBankStorage | null): void {
  storageOverride = storage;
}

export function getBundledUnifiedBank(): UnifiedBank {
  return rawUnifiedBank as unknown as UnifiedBank;
}

export function getBankSchema(bank: Partial<UnifiedBank> | null | undefined): string {
  return typeof bank?.schema === "string" ? bank.schema : "";
}

export function getBankBuiltAt(bank: Partial<UnifiedBank> | null | undefined): string {
  return typeof bank?.built_at === "string" ? bank.built_at : "";
}

function getUniqueSortedModelIds(bank: Partial<UnifiedBank> | null | undefined): string[] {
  if (!Array.isArray(bank?.models)) return [];
  const ids = new Set<string>();
  for (const model of bank.models) {
    if (model && typeof model.id === "string" && model.id.trim()) {
      ids.add(model.id);
    }
  }
  return [...ids].sort();
}

function parseTimestampMs(value: unknown): number | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  const ms = Date.parse(trimmed);
  return Number.isFinite(ms) ? ms : null;
}

/**
 * 严格比较构建时间戳：任一时间戳无法解析时返回 false
 */
export function isBuiltAtNewer(candidateBuiltAt: unknown, baselineBuiltAt: unknown): boolean {
  const candidateMs = parseTimestampMs(candidateBuiltAt);
  const baselineMs = parseTimestampMs(baselineBuiltAt);
  if (candidateMs === null || baselineMs === null) return false;
  return candidateMs > baselineMs;
}

function isBuiltAtOlder(candidateBuiltAt: unknown, baselineBuiltAt: unknown): boolean {
  const candidateMs = parseTimestampMs(candidateBuiltAt);
  const baselineMs = parseTimestampMs(baselineBuiltAt);
  if (candidateMs === null || baselineMs === null) return false;
  return candidateMs < baselineMs;
}

function areBuiltAtEqual(left: unknown, right: unknown): boolean {
  const leftMs = parseTimestampMs(left);
  const rightMs = parseTimestampMs(right);
  if (leftMs !== null && rightMs !== null) {
    return leftMs === rightMs;
  }
  const leftStr = typeof left === "string" ? left.trim() : "";
  const rightStr = typeof right === "string" ? right.trim() : "";
  return leftStr === rightStr;
}

function minifyBankJson(rawText: string, parsedBank: UnifiedBank): string {
  const trimmed = rawText.trim();
  if (trimmed && !/\r|\n\s/.test(trimmed)) {
    return trimmed;
  }
  return JSON.stringify(parsedBank);
}

/**
 * 校验指纹库结构是否符合 v6 运行时要求
 */
export function validateUnifiedBank(bank: unknown): bank is UnifiedBank {
  return validateV6Bank(bank).ok;
}

/**
 * 规范化文本以排除换行符与首尾空白差异
 */
export function normalizeBankText(text: string): string {
  if (typeof text !== "string") return "";
  return text.replace(/\r\n/g, "\n").trim();
}

/**
 * 清理旧版保存在 localStorage 中的多 MB 指纹库缓存
 */
export function cleanupLegacyLocalStorageBanks(): void {
  try {
    if (typeof localStorage === "undefined") return;
    localStorage.removeItem(CUSTOM_UNIFIED_BANK_KEY);
    localStorage.removeItem(LEGACY_CUSTOM_UNIFIED_BANK_KEY);
  } catch {
    // 忽略清理异常
  }
}

function getBuiltinActiveBankResult(invalidated = false): ActiveBankLoadResult {
  const bundled = getBundledUnifiedBank();
  return {
    bank: bundled,
    source: "builtin",
    builtAt: getBankBuiltAt(bundled),
    modelCount: Array.isArray(bundled.models) ? bundled.models.length : 0,
    invalidated,
  };
}

/**
 * 同步加载内置打包指纹库（并清理旧版 localStorage 残留）
 */
export function loadActiveUnifiedBank(): UnifiedBank {
  cleanupLegacyLocalStorageBanks();
  return getBundledUnifiedBank();
}

/**
 * 异步加载生效中的指纹库：仅接受通过 v6 校验且 built_at 严格新于内置库的缓存
 */
export async function loadActiveUnifiedBankAsync(
  storage?: FingerprintBankStorage
): Promise<ActiveBankLoadResult> {
  cleanupLegacyLocalStorageBanks();
  const bundled = getBundledUnifiedBank();
  const resolvedStorage = resolveStorage(storage);

  let record: StoredUnifiedBankRecord | null = null;
  try {
    record = await resolvedStorage.get();
  } catch (err) {
    console.warn("读取自定义指纹库失败，降级回退内置指纹库:", err);
    return getBuiltinActiveBankResult();
  }

  if (!record) {
    return getBuiltinActiveBankResult();
  }

  const invalidateAndFallback = async (): Promise<ActiveBankLoadResult> => {
    try {
      await resolvedStorage.delete();
    } catch {
      // 清理失败时不阻塞回退
    }
    setPersistedUpdateStatus(false);
    return getBuiltinActiveBankResult(true);
  };

  let parsed: unknown;
  try {
    parsed = JSON.parse(record.rawJson);
  } catch {
    return invalidateAndFallback();
  }

  if (!validateV6Bank(parsed).ok) {
    return invalidateAndFallback();
  }

  const cachedBank = parsed as UnifiedBank;
  if (!isBuiltAtNewer(cachedBank.built_at, bundled.built_at)) {
    return invalidateAndFallback();
  }

  const modelIds = getUniqueSortedModelIds(cachedBank);
  const metadata: CachedBankMetadata = {
    schema: getBankSchema(cachedBank),
    builtAt: getBankBuiltAt(cachedBank),
    modelCount: cachedBank.models.length,
    modelIds,
    etag: record.metadata?.etag ?? null,
    savedAt: record.metadata?.savedAt ?? "",
    sourceUrl: record.metadata?.sourceUrl,
  };

  return {
    bank: cachedBank,
    source: "remote",
    builtAt: metadata.builtAt,
    modelCount: metadata.modelCount,
    metadata,
  };
}

/**
 * 读取当前是否持久化标记为“需要更新”
 */
export function getPersistedUpdateStatus(): boolean {
  try {
    if (typeof localStorage === "undefined") return false;
    return localStorage.getItem(FINGERPRINT_UPDATE_AVAILABLE_KEY) === "true";
  } catch {
    return false;
  }
}

/**
 * 写入持久化更新状态
 */
export function setPersistedUpdateStatus(hasUpdate: boolean): void {
  try {
    if (typeof localStorage === "undefined") return;
    localStorage.setItem(FINGERPRINT_UPDATE_AVAILABLE_KEY, hasUpdate ? "true" : "false");
  } catch {
    // 忽略存储异常
  }
}

/**
 * 对比本地与远端指纹库（基于 schema、built_at 与去重无序模型 ID 集合）
 */
export function diffUnifiedBanks(localBank: UnifiedBank, remoteBank: UnifiedBank): BankDiffSummary {
  const localIds = getUniqueSortedModelIds(localBank);
  const remoteIds = getUniqueSortedModelIds(remoteBank);
  const localIdSet = new Set(localIds);
  const remoteIdSet = new Set(remoteIds);

  const addedModels = remoteIds.filter((id) => !localIdSet.has(id));
  const removedModels = localIds.filter((id) => !remoteIdSet.has(id));

  const remoteSchema = getBankSchema(remoteBank);
  const remoteBuiltAt = getBankBuiltAt(remoteBank);
  const different =
    !localBank ||
    !remoteBank ||
    getBankSchema(localBank) !== remoteSchema ||
    !areBuiltAtEqual(getBankBuiltAt(localBank), remoteBuiltAt) ||
    addedModels.length > 0 ||
    removedModels.length > 0;

  return {
    different,
    addedModels,
    removedModels,
    modelCount: Array.isArray(remoteBank?.models) ? remoteBank.models.length : remoteIds.length,
    builtAt: remoteBuiltAt,
    schema: remoteSchema,
  };
}

/**
 * 判断本地指纹库与远端指纹库是否存在实质差异
 */
export function areBanksDifferent(localBank: UnifiedBank, remoteBank: UnifiedBank): boolean {
  return diffUnifiedBanks(localBank, remoteBank).different;
}

export function getPendingFingerprintUpdate(): FingerprintUpdateSummary | null {
  return pendingRemoteUpdate?.summary ?? null;
}

export function clearPendingFingerprintUpdate(): void {
  pendingRemoteUpdate = null;
}

/**
 * 从远端下载指纹库文本并解析校验（主通道 + CDN 备用通道；确定性 JSON/Schema 错误立即终止）
 */
export async function fetchRemoteUnifiedBank(
  timeoutMs = DEFAULT_FETCH_TIMEOUT_MS
): Promise<FetchedRemoteBank> {
  const urls = [UPSTREAM_BANK_PRIMARY_URL, UPSTREAM_BANK_FALLBACK_URL];
  let lastError: Error | null = null;

  for (const url of urls) {
    const controller = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);

    let res: Response;
    let rawText: string;
    try {
      // 仅发送简单 CORS 请求头，避免 raw.githubusercontent.com 在 OPTIONS 预检返回 403
      res = await fetch(url, {
        headers: { Accept: "application/json" },
        cache: "no-cache",
        signal: controller.signal,
      });

      if (!res.ok) {
        throw new FingerprintSyncError(
          "http_error",
          `上游指纹库返回 HTTP ${res.status}`,
          { url, status: res.status }
        );
      }

      rawText = await res.text();
    } catch (err) {
      if (err instanceof FingerprintSyncError) {
        lastError = err;
      } else if (timedOut || (err instanceof Error && err.name === "AbortError")) {
        lastError = new FingerprintSyncError(
          "timeout",
          `拉取上游指纹库超时 (${Math.round(timeoutMs / 1000)}s)`,
          { url, cause: err }
        );
      } else {
        lastError = new FingerprintSyncError(
          "network_error",
          `网络连接异常: ${err instanceof Error ? err.message : String(err)}`,
          { url, cause: err }
        );
      }
      continue;
    } finally {
      clearTimeout(timer);
    }

    let parsedBank: unknown;
    try {
      parsedBank = JSON.parse(rawText);
    } catch (err) {
      throw new FingerprintSyncError(
        "invalid_json",
        "下载的指纹库不是有效的 JSON 数据",
        { url, cause: err }
      );
    }

    const validation = validateV6Bank(parsedBank);
    if (!validation.ok) {
      throw new FingerprintSyncError(
        "schema_incompatible",
        `上游指纹库结构不兼容: ${validation.reason}`,
        { url }
      );
    }

    return {
      rawText,
      parsedBank: parsedBank as UnifiedBank,
      sourceUrl: url,
      etag: res.headers?.get?.("etag") ?? null,
    };
  }

  throw lastError || new FingerprintSyncError("network_error", "无法连接上游指纹库");
}

/**
 * 检测上游指纹库是否有更新并返回差异摘要（同时缓存待应用数据以避免重复下载）
 */
export async function checkFingerprintUpdateDetailed(
  currentBank?: UnifiedBank,
  timeoutMs = DEFAULT_FETCH_TIMEOUT_MS
): Promise<FingerprintCheckResult> {
  const localBank = currentBank || getBundledUnifiedBank();
  const fetched = await fetchRemoteUnifiedBank(timeoutMs);
  const diff = diffUnifiedBanks(localBank, fetched.parsedBank);

  if (
    !diff.different ||
    (getBankSchema(localBank) === diff.schema &&
      isBuiltAtOlder(diff.builtAt, getBankBuiltAt(localBank)))
  ) {
    pendingRemoteUpdate = null;
    return { hasUpdate: false, summary: null };
  }

  const summary: FingerprintUpdateSummary = {
    builtAt: diff.builtAt,
    modelCount: diff.modelCount,
    addedModels: diff.addedModels,
    removedModels: diff.removedModels,
    sourceUrl: fetched.sourceUrl,
    schema: diff.schema,
  };

  pendingRemoteUpdate = {
    rawText: fetched.rawText,
    parsedBank: fetched.parsedBank,
    sourceUrl: fetched.sourceUrl,
    etag: fetched.etag,
    summary,
  };

  return { hasUpdate: true, summary };
}

/**
 * 检测上游指纹库是否有更新
 */
export async function checkFingerprintUpdate(
  currentBank?: UnifiedBank,
  timeoutMs = DEFAULT_FETCH_TIMEOUT_MS
): Promise<boolean> {
  const result = await checkFingerprintUpdateDetailed(currentBank, timeoutMs);
  return result.hasUpdate;
}

/**
 * 应用指纹库更新并写入 IndexedDB（优先复用检查阶段缓存的远端数据）
 */
export async function executeFingerprintUpdate(options?: {
  storage?: FingerprintBankStorage;
  timeoutMs?: number;
}): Promise<UnifiedBank> {
  const payload = pendingRemoteUpdate ?? (await fetchRemoteUnifiedBank(options?.timeoutMs));
  const resolvedStorage = resolveStorage(options?.storage);
  const rawJson = minifyBankJson(payload.rawText, payload.parsedBank);
  const record: StoredUnifiedBankRecord = {
    key: FINGERPRINT_IDB_ACTIVE_KEY,
    rawJson,
    metadata: {
      schema: getBankSchema(payload.parsedBank),
      builtAt: getBankBuiltAt(payload.parsedBank),
      modelCount: payload.parsedBank.models.length,
      modelIds: getUniqueSortedModelIds(payload.parsedBank),
      etag: payload.etag,
      savedAt: new Date().toISOString(),
      sourceUrl: payload.sourceUrl,
    },
  };

  try {
    await resolvedStorage.set(record);
  } catch (err) {
    setPersistedUpdateStatus(false);
    pendingRemoteUpdate = null;
    if (err instanceof FingerprintSyncError) {
      throw err;
    }
    throw new FingerprintSyncError(
      "storage_error",
      `保存指纹库到本地数据库失败: ${err instanceof Error ? err.message : String(err)}`,
      { cause: err }
    );
  }

  cleanupLegacyLocalStorageBanks();
  setPersistedUpdateStatus(false);
  pendingRemoteUpdate = null;
  return payload.parsedBank;
}

/**
 * 清除缓存的远端指纹库并恢复为内置打包指纹库
 */
export async function resetToBuiltinUnifiedBank(
  storage?: FingerprintBankStorage
): Promise<ActiveBankLoadResult> {
  const resolvedStorage = resolveStorage(storage);
  try {
    await resolvedStorage.delete();
  } catch (err) {
    throw new FingerprintSyncError(
      "storage_error",
      `清除缓存指纹库失败: ${err instanceof Error ? err.message : String(err)}`,
      { cause: err }
    );
  }
  cleanupLegacyLocalStorageBanks();
  setPersistedUpdateStatus(false);
  pendingRemoteUpdate = null;
  return getBuiltinActiveBankResult();
}
