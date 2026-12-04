import type { ClientConfig, ConfigItem } from "../types";

/**
 * 生成配置项的唯一 ID
 */
export function generateConfigId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `cfg_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * 生成配置分组的唯一 ID
 */
export function generateGroupId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `grp_${crypto.randomUUID()}`;
  }
  return `grp_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * 判断两个配置凭据（Base URL 与 API Key）是否属于同一身份
 */
export function isSameConfigIdentity(
  urlA: string | undefined,
  keyA: string | undefined,
  urlB: string | undefined,
  keyB: string | undefined
): boolean {
  const normUrlA = (urlA || "").trim();
  const normKeyA = (keyA || "").trim();
  const normUrlB = (urlB || "").trim();
  const normKeyB = (keyB || "").trim();
  return Boolean(normUrlA && normKeyA && normUrlA === normUrlB && normKeyA === normKeyB);
}

/**
 * 严格比对两个配置项的所有字段是否完全等价
 */
export function isConfigEqual(current: ClientConfig, item: ConfigItem): boolean {
  const normCurrentBaseUrl = (current.baseUrl || "").trim();
  const normItemBaseUrl = (item.baseUrl || "").trim();
  const normCurrentApiKey = (current.apiKey || "").trim();
  const normItemApiKey = (item.apiKey || "").trim();
  const normCurrentModel = (current.modelName || "").trim();
  const normItemModel = (item.modelName || "").trim();
  const normCurrentFormat = current.apiFormat || "chat_completions";
  const normItemFormat = item.apiFormat || "chat_completions";
  const normCurrentEffort = current.reasoningEffort || "high";
  const normItemEffort = item.reasoningEffort || "high";
  const normCurrentStream = current.stream !== false;
  const normItemStream = item.stream !== false;

  return (
    normCurrentBaseUrl === normItemBaseUrl &&
    normCurrentApiKey === normItemApiKey &&
    normCurrentModel === normItemModel &&
    normCurrentFormat === normItemFormat &&
    normCurrentEffort === normItemEffort &&
    normCurrentStream === normItemStream
  );
}

/**
 * 格式化高级参数的展示文案（接口协议、传输模式）
 */
export function formatSettingsSummary(config: ClientConfig): string {
  let formatName = "/v1/chat/completions";
  if (config.apiFormat === "responses") {
    formatName = "/v1/responses";
  } else if (config.apiFormat === "anthropic") {
    formatName = "/v1/messages";
  }

  const streamLabel = config.stream !== false ? "流式请求" : "同步请求";

  return `${formatName} · ${streamLabel}`;
}

/**
 * 为复制的配置项生成不重复的名称（在名称末尾添加递增序号）
 */
export function generateDuplicateConfigName(
  sourceName: string,
  existingNames: Iterable<string>
): string {
  const trimmed = (sourceName || "").trim() || "未命名配置";
  const existingSet = new Set<string>();
  for (const name of existingNames) {
    const normalized = (name || "").trim();
    if (normalized) {
      existingSet.add(normalized);
    }
  }

  const suffixMatch = trimmed.match(/^(.*?)\s*\((\d+)\)$/);
  const baseName = suffixMatch && suffixMatch[1].trim() ? suffixMatch[1].trim() : trimmed;
  let seq = suffixMatch && suffixMatch[1].trim() ? Number(suffixMatch[2]) + 1 : 1;

  while (existingSet.has(`${baseName} (${seq})`)) {
    seq += 1;
  }

  return `${baseName} (${seq})`;
}

const API_KEY_EMPTY_TOOLTIP = "API Key 访问凭据，仅保存在本地";

/**
 * 将 API Key 格式化为首尾明文、中间圆点脱敏的预览文本
 */
export function maskApiKeyPreview(apiKey?: string): string {
  const trimmed = (apiKey || "").trim();
  if (!trimmed) return "";
  if (trimmed.length <= 4) return "••••";
  if (trimmed.length <= 8) return `${trimmed.slice(0, 2)}••••${trimmed.slice(-2)}`;
  if (trimmed.length <= 12) return `${trimmed.slice(0, 3)}••••••${trimmed.slice(-3)}`;
  return `${trimmed.slice(0, 6)}••••••${trimmed.slice(-4)}`;
}

/**
 * 生成 API Key 输入框悬停提示：已填写时显示脱敏预览，未填写时显示说明文案
 */
export function formatApiKeyTooltip(apiKey?: string): string {
  return maskApiKeyPreview(apiKey) || API_KEY_EMPTY_TOOLTIP;
}
