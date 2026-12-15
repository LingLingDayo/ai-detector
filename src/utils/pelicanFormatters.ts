/**
 * 鹈鹕测试相关格式化工具函数
 */

import { splitApiKeyForMask } from "./apiKeyMask";

/**
 * 对 API Key 进行脱敏，显示前 5 位与后 4 位，长度不足时缩减并保证至少隐藏 3 位
 * 例如 sk-proj-1234567890abcdef -> sk-pr****cdef
 */
export function maskApiKey(apiKey?: string): string {
  if (!apiKey) return "-";
  const { head, tail } = splitApiKeyForMask(apiKey);
  if (!head && !tail) return "****";
  return `${head}****${tail}`;
}

/**
 * 格式化思考强度档位标签
 */
export function formatReasoningEffort(effort?: string): string {
  if (!effort) return "高 (high)";
  const map: Record<string, string> = {
    none: "关闭 (none)",
    minimal: "极低 (minimal)",
    low: "低 (low)",
    medium: "中 (medium)",
    high: "高 (high)",
    xhigh: "极高 (xhigh)",
    max: "最高 (max)",
  };
  return map[effort.toLowerCase()] || effort;
}

/**
 * 格式化历史记录时间
 */
export function formatHistoryTime(timestamp?: number): string {
  if (!timestamp) return "";
  const date = new Date(timestamp);
  const pad = (n: number) => (n < 10 ? `0${n}` : `${n}`);
  const y = date.getFullYear();
  const m = pad(date.getMonth() + 1);
  const d = pad(date.getDate());
  const h = pad(date.getHours());
  const min = pad(date.getMinutes());
  return `${y}.${m}.${d} ${h}:${min}`;
}

/**
 * 格式化思考耗时：为 0 或无效时返回空字符串，小于 1 秒显示 ms，其余显示整秒
 */
export function formatThinkingDuration(thinkingMs?: number): string {
  if (!thinkingMs || !Number.isFinite(thinkingMs)) return "";
  const ms = Math.floor(thinkingMs);
  if (ms <= 0) return "";
  if (ms < 1000) return `${ms}ms`;
  return `${Math.floor(ms / 1000)}s`;
}
