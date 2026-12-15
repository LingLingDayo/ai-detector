export interface ApiKeyMaskParts {
  head: string;
  tail: string;
  hiddenCount: number;
}

const MAX_HEAD_LENGTH = 5;
const MAX_TAIL_LENGTH = 4;
const MIN_HIDDEN_LENGTH = 3;

/**
 * 按“前 5 后 4、至少隐藏 3 位”的规则拆分 API Key；
 * 长度不足时等比例缩减明文，保证始终隐藏至少 3 位。
 */
export function splitApiKeyForMask(apiKey?: string): ApiKeyMaskParts {
  const trimmed = (apiKey || "").trim();
  if (!trimmed) return { head: "", tail: "", hiddenCount: 0 };

  const visibleCount = Math.min(
    Math.max(trimmed.length - MIN_HIDDEN_LENGTH, 0),
    MAX_HEAD_LENGTH + MAX_TAIL_LENGTH
  );
  const headLength = Math.min(MAX_HEAD_LENGTH, Math.ceil(visibleCount / 2));
  const tailLength = visibleCount - headLength;

  return {
    head: trimmed.slice(0, headLength),
    tail: tailLength > 0 ? trimmed.slice(-tailLength) : "",
    hiddenCount: trimmed.length - visibleCount,
  };
}
