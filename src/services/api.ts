import { getActivePinia } from "pinia";
import type { ProbeResponse, SendProbeOptions, TauriInvokeFn } from "../types";
import { isAdaptiveThinkingRequired, isThinkingSwitchModel } from "../data/modelReasoningRules";
import { DEFAULT_USER_AGENT, resolveUserAgent } from "../data/userAgentPresets";
import { SETTINGS_STORAGE_KEY, useSettingsStore } from "../stores/settings";

let tauriInvoke: TauriInvokeFn | null = null;

/** 获取当前生效的客户端 User-Agent 标识（优先显式传参，其次全局设置与本地存储） */
export function getActiveUserAgent(explicitUserAgent?: string): string {
  const explicit = typeof explicitUserAgent === "string" ? explicitUserAgent.trim() : "";
  if (explicit) {
    return explicit;
  }

  try {
    const pinia = getActivePinia();
    if (pinia) {
      return useSettingsStore(pinia).resolvedUserAgent;
    }
  } catch {
    // Pinia 未初始化时回退读取本地持久化设置
  }

  try {
    if (typeof localStorage !== "undefined") {
      const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Record<string, unknown>;
        return resolveUserAgent(parsed?.userAgentPreset, parsed?.customUserAgent);
      }
    }
  } catch {
    // 忽略本地存储读取异常
  }

  return DEFAULT_USER_AGENT;
}

export function isTauriApp(): boolean {
  if (typeof window === "undefined") return false;
  return Boolean(
    (window as any).isTauri ||
    (window as any).__TAURI_INTERNALS__ ||
    (window as any).__TAURI__
  );
}

export async function initTauri(): Promise<void> {
  try {
    if (!isTauriApp()) {
      tauriInvoke = null;
      console.info("Running in standard Web environment");
      return;
    }

    const tauriApi = await import("@tauri-apps/api/core");
    const isRunningInTauri =
      typeof tauriApi.isTauri === "function"
        ? tauriApi.isTauri()
        : isTauriApp();

    if (isRunningInTauri && typeof tauriApi.invoke === "function") {
      tauriInvoke = tauriApi.invoke as TauriInvokeFn;
      console.info("Running in Tauri desktop environment");
    } else {
      tauriInvoke = null;
      console.info("Running in standard Web environment");
    }
  } catch {
    tauriInvoke = null;
    console.info("Running in standard Web environment");
  }
}

export function getTauriInvoke(): TauriInvokeFn | null {
  return tauriInvoke;
}

export function extractModelsFromData(data: any): string[] {
  if (!data) return [];
  const models: string[] = [];

  const extractItem = (item: any) => {
    if (typeof item === "string") {
      const trimmed = item.trim();
      if (trimmed) models.push(trimmed);
      return;
    }
    if (item && typeof item === "object") {
      const val = item.id || item.model || item.name || item.model_name || item.value || "";
      if (typeof val === "string" && val.trim()) {
        models.push(val.trim());
      }
    }
  };

  if (Array.isArray(data)) {
    data.forEach(extractItem);
  } else if (data && typeof data === "object") {
    let found = false;
    for (const key of ["data", "models", "model_list", "items", "result", "list"]) {
      if (Array.isArray(data[key])) {
        data[key].forEach(extractItem);
        found = true;
        break;
      }
    }

    if (!found) {
      for (const parent of ["data", "result"]) {
        if (data[parent] && typeof data[parent] === "object") {
          for (const child of ["data", "models", "items", "list"]) {
            if (Array.isArray(data[parent][child])) {
              data[parent][child].forEach(extractItem);
              found = true;
              break;
            }
          }
          if (found) break;
        }
      }
    }

    if (!found) {
      for (const key of ["models", "data"]) {
        if (data[key] && typeof data[key] === "object" && !Array.isArray(data[key])) {
          Object.keys(data[key]).forEach((k) => {
            const trimmed = k.trim();
            if (trimmed) models.push(trimmed);
          });
          if (models.length > 0) break;
        }
      }
    }
  }

  return Array.from(new Set(models)).sort();
}

export async function fetchRemoteModels(
  baseUrl: string,
  apiKey: string,
  apiFormat: string,
  userAgent?: string
): Promise<string[]> {
  const resolvedUserAgent = getActiveUserAgent(userAgent);
  if (tauriInvoke && isTauriApp()) {
    try {
      return await tauriInvoke<string[]>("fetch_models_list", {
        baseUrl,
        apiKey,
        apiFormat,
        userAgent: resolvedUserAgent,
      });
    } catch (err) {
      if (!isTauriApp()) {
        console.warn("Tauri invoke unavailable, falling back to browser fetch:", err);
      } else {
        throw err;
      }
    }
  }

  // Browser fallback
  let endpoint = baseUrl.trim().replace(/\/+$/, "");
  if (!endpoint) {
    endpoint = apiFormat === "anthropic" ? "https://api.anthropic.com" : "https://api.openai.com";
  }

  if (endpoint.endsWith("/chat/completions")) {
    endpoint = endpoint.replace(/\/chat\/completions$/, "/models");
  } else if (endpoint.endsWith("/responses")) {
    endpoint = endpoint.replace(/\/responses$/, "/models");
  } else if (endpoint.endsWith("/messages")) {
    endpoint = endpoint.replace(/\/messages$/, "/models");
  } else if (endpoint.endsWith("/v1")) {
    endpoint += "/models";
  } else {
    endpoint += "/v1/models";
  }

  const fallbackEndpoint = endpoint.endsWith("/v1/models")
    ? endpoint.replace(/\/v1\/models$/, "/models")
    : endpoint.endsWith("/models") && !endpoint.endsWith("/v1/models")
    ? endpoint.replace(/\/models$/, "/v1/models")
    : null;

  const headers: Record<string, string> = {
    Accept: "application/json",
  };
  const trimmedKey = apiKey.trim();
  if (trimmedKey) {
    headers["Authorization"] = `Bearer ${trimmedKey}`;
  }
  if (apiFormat === "anthropic") {
    if (trimmedKey) {
      headers["x-api-key"] = trimmedKey;
    }
    headers["anthropic-version"] = "2023-06-01";
  }

  let res: Response;
  try {
    res = await fetch(endpoint, { headers });
    if ((res.status === 404 || res.status === 405) && fallbackEndpoint) {
      const fbRes = await fetch(fallbackEndpoint, { headers }).catch(() => null);
      if (fbRes && fbRes.ok) {
        res = fbRes;
      }
    }
  } catch (netErr: unknown) {
    const msg = netErr instanceof Error ? netErr.message : String(netErr);
    throw new Error(`网络请求受限或跨域错误 (${msg})。在桌面客户端环境下无跨域限制。`);
  }

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`上游接口返回错误 (HTTP ${res.status}): ${errText.slice(0, 150)}`);
  }

  const data = (await res.json()) as any;
  return extractModelsFromData(data);
}

function parseNonStreamingJson(json: any, apiFormat: string): string {
  let text = "";
  if (apiFormat === "anthropic") {
    text = (json.content || []).map((c: any) => c.text || "").join("");
  } else if (apiFormat === "responses" || apiFormat === "openai_responses") {
    if (typeof json.output_text === "string" && json.output_text.trim()) {
      text = json.output_text.trim();
    } else if (Array.isArray(json.output)) {
      const chunks: string[] = [];
      for (const item of json.output) {
        if (!item) continue;
        if (item.type === "reasoning" || item.type === "compaction_summary" || item.type === "function_call") continue;
        if (typeof item.text === "string" && item.text.trim()) {
          chunks.push(item.text.trim());
          continue;
        }
        if (Array.isArray(item.content)) {
          for (const part of item.content) {
            if (!part) continue;
            if (part.type === "input_text" || part.type === "thinking") continue;
            if (typeof part.text === "string" && part.text.trim()) {
              chunks.push(part.text.trim());
            }
          }
        }
      }
      text = chunks.join("");
    } else if (Array.isArray(json.content)) {
      const chunks: string[] = [];
      for (const part of json.content) {
        if (typeof part === "string" && part.trim()) {
          chunks.push(part.trim());
        } else if (part && typeof part.text === "string" && part.text.trim()) {
          if (part.type !== "thinking" && part.type !== "redacted_thinking") {
            chunks.push(part.text.trim());
          }
        }
      }
      text = chunks.join("");
    } else if (typeof json.content === "string") {
      text = json.content.trim();
    } else if (json.choices?.[0]?.message?.content) {
      text = json.choices[0].message.content;
    }
  } else {
    text = json.choices?.[0]?.message?.content || "";
  }
  return text;
}

const IMPLICIT_THINKING_MIN_MS = 500;

function hasStreamingReasoning(body: string, apiFormat: string): boolean {
  const lines = body.split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith(":") || !trimmed.startsWith("data:")) continue;
    const dataStr = trimmed.slice(5).trim();
    if (!dataStr || dataStr === "[DONE]") continue;
    try {
      const val = JSON.parse(dataStr);
      if (apiFormat === "anthropic") {
        if (
          val.type === "content_block_start" &&
          (val.content_block?.type === "thinking" || val.content_block?.type === "redacted_thinking")
        ) {
          return true;
        }
        if (
          val.type === "content_block_delta" &&
          ((val.delta?.type === "thinking_delta" && typeof val.delta?.thinking === "string" && val.delta.thinking.length > 0) ||
            val.delta?.type === "signature_delta")
        ) {
          return true;
        }
      } else if (apiFormat === "responses" || apiFormat === "openai_responses") {
        const valType = typeof val.type === "string" ? val.type : "";
        if (
          (valType === "response.reasoning_summary_text.delta" ||
            valType === "response.reasoning_text.delta" ||
            valType === "response.reasoning.delta" ||
            valType === "response.reasoning_summary.delta") &&
          ((typeof val.delta === "string" && val.delta.length > 0) ||
            (typeof val.delta?.text === "string" && val.delta.text.length > 0) ||
            (typeof val.text === "string" && val.text.length > 0))
        ) {
          return true;
        }
        if (valType === "response.output_item.added" && val.item?.type === "reasoning") {
          return true;
        }
        if (valType === "response.reasoning_summary_part.added") {
          return true;
        }
      } else {
        const delta = val.choices?.[0]?.delta;
        if (
          delta &&
          ((typeof delta.reasoning_content === "string" && delta.reasoning_content.length > 0) ||
            (typeof delta.reasoning === "string" && delta.reasoning.length > 0) ||
            (typeof delta.thinking === "string" && delta.thinking.length > 0) ||
            (Array.isArray(delta.reasoning_details) && delta.reasoning_details.length > 0))
        ) {
          return true;
        }
      }
    } catch {
      // 忽略尚未完整的 JSON 片段
    }
  }
  return false;
}

function parseMeteredJson(source: string) {
  // 在支持原始 JSON 片段的浏览器里，和 Rust 一样拒绝用小数或科学计数法表示的计数。
  return JSON.parse(source, (key, value, context?: { source?: string }) => {
    if (key === "reasoning_tokens" && context?.source && !/^\d+$/.test(context.source)) return undefined;
    return value;
  });
}

function readReasoningTokens(value: any, apiFormat: string): number | undefined {
  if (apiFormat === "anthropic") return undefined;
  const count = apiFormat === "responses" || apiFormat === "openai_responses"
    ? (value.response?.usage !== undefined ? value.response.usage : value.usage)?.output_tokens_details?.reasoning_tokens
    : value.usage?.completion_tokens_details?.reasoning_tokens;
  return Number.isSafeInteger(count) && count >= 0 ? count : undefined;
}

function parseStreamingText(
  body: string,
  apiFormat: string,
  requireCompleteStream = false
): Pick<ProbeResponse, "text" | "reasoning_tokens"> {
  let content = "";
  let reasoningTokens: number | undefined;
  let finishReason = "";
  let sawSse = false;
  let sawDone = false;
  let responsesCompleted = false;
  const isResponses = apiFormat === "responses" || apiFormat === "openai_responses";

  const lines = body.split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith(":")) continue;
    if (trimmed.startsWith("data:")) {
      const dataStr = trimmed.slice(5).trim();
      if (dataStr === "[DONE]") {
        sawDone = true;
        continue;
      }
      sawSse = true;
      try {
        const val = requireCompleteStream ? parseMeteredJson(dataStr) : JSON.parse(dataStr);
        if (requireCompleteStream) {
          if (sawDone || val.error || (finishReason && val.choices?.length)) {
            throw new Error("流式响应异常，本次回答无效");
          }
          if (isResponses) {
            if (val.type === "response.incomplete" || val.type === "response.failed") {
              throw new Error("流式响应未完整结束，本次回答无效");
            }
            if (val.type === "response.completed") {
              responsesCompleted = !val.response?.status || val.response.status === "completed";
              reasoningTokens = readReasoningTokens(val, apiFormat);
            }
          } else if (val.usage !== undefined) {
            // 以最后一个汇总帧为准，包括无效或缺少明细的汇总。
            reasoningTokens = readReasoningTokens(val, apiFormat);
          }
        }
        if (val.error?.message) {
          throw new Error(val.error.message);
        }
        if (apiFormat === "anthropic") {
          if (val.type === "content_block_delta" && val.delta?.type === "text_delta" && val.delta?.text) {
            content += val.delta.text;
          } else if (val.type === "message_delta" && val.delta?.stop_reason) {
            if (val.delta.stop_reason === "refusal") {
              throw new Error("模型拒绝生成数值，本次回答无效");
            }
            if (val.delta.stop_reason === "max_tokens") {
              throw new Error("回答因达到 max_tokens 上限被截断，本次回答无效");
            }
          }
        } else if (isResponses) {
          if (val.type === "response.output_text.delta" && typeof val.delta === "string") {
            content += val.delta;
          } else if (val.type === "response.output_text.done" && !content && typeof val.text === "string") {
            content = val.text;
          } else if (val.type?.startsWith("response.")) {
            // 推理摘要和已累加过的完整文本均不属于新增答案。
            continue;
          } else if (typeof val.delta === "string") {
            content += val.delta;
          } else if (typeof val.output_text === "string") {
            content += val.output_text;
          } else if (typeof val.text === "string") {
            content += val.text;
          } else if (val.choices?.[0]?.delta?.content) {
            content += val.choices[0].delta.content;
          }
        } else {
          const choice = val.choices?.[0];
          if (choice?.finish_reason) {
            finishReason = choice.finish_reason;
          }
          if (typeof choice?.delta?.content === "string") {
            content += choice.delta.content;
          } else if (Array.isArray(choice?.delta?.content)) {
            for (const part of choice.delta.content) {
              if (typeof part?.text === "string") content += part.text;
            }
          }
        }
      } catch (e) {
        if (requireCompleteStream) throw e;
        if (e instanceof Error && (e.message.includes("本次回答无效") || e.message.includes("模型拒绝"))) {
          throw e;
        }
      }
    }
  }

  if (finishReason === "length") {
    throw new Error("回答被长度截断（finish_reason: length），本次回答无效");
  }
  if (finishReason === "content_filter") {
    throw new Error("回答触发内容安全拦截（content_filter），本次回答无效");
  }
  if (requireCompleteStream && sawSse && apiFormat !== "anthropic") {
    if (isResponses ? !responsesCompleted : !sawDone || finishReason !== "stop") {
      throw new Error("流式响应未完整结束，本次回答无效");
    }
  }

  if (!sawSse || !content) {
    try {
      const json = requireCompleteStream ? parseMeteredJson(body) : JSON.parse(body);
      return { text: parseNonStreamingJson(json, apiFormat), reasoning_tokens: readReasoningTokens(json, apiFormat) };
    } catch {}
  }

  return { text: content, reasoning_tokens: reasoningTokens };
}

export function resolveApiEndpoint(baseUrl: string, apiFormat: string): string {
  let endpoint = baseUrl.replace(/\/+$/, "");
  if (!endpoint) {
    if (apiFormat === "anthropic") endpoint = "https://api.anthropic.com";
    else endpoint = "https://api.openai.com";
  }

  if (apiFormat === "anthropic") {
    endpoint += endpoint.endsWith("/messages")
      ? ""
      : endpoint.endsWith("/v1")
      ? "/messages"
      : "/v1/messages";
  } else if (apiFormat === "responses" || apiFormat === "openai_responses") {
    endpoint += endpoint.endsWith("/responses")
      ? ""
      : endpoint.endsWith("/v1")
      ? "/responses"
      : "/v1/responses";
  } else {
    endpoint += endpoint.endsWith("/chat/completions")
      ? ""
      : endpoint.endsWith("/v1")
      ? "/chat/completions"
      : "/v1/chat/completions";
  }
  return endpoint;
}

interface ProbeStreamStartPayload {
  requestId?: string | null;
  hasText?: boolean;
  hasReasoning?: boolean;
}

interface ProbeStreamProgressPayload {
  requestId?: string | null;
  text: string;
  thinkingMs?: number | null;
}

function createProbeRequestId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `probe_${crypto.randomUUID()}`;
  }
  return `probe_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

export async function sendProbe({
  includeReasoningTokens = false,
  baseUrl,
  apiKey,
  model,
  prompt,
  apiFormat,
  reasoningEffort = "high",
  stream = true,
  timeoutSeconds,
  userAgent,
  signal,
  onStreamStart,
  onStreamProgress,
}: SendProbeOptions): Promise<ProbeResponse> {
  const isStream = stream !== false;
  const actualTimeout = timeoutSeconds ?? (isStream ? 90 : 240);
  const resolvedUserAgent = getActiveUserAgent(userAgent);

  if (tauriInvoke && isTauriApp()) {
    // Tauri 命令无法被前端中止，已取消的请求仍会继续推送事件；事件是全局广播，
    // 必须按 requestId 过滤，否则新请求的字符数会被旧请求的进度来回覆盖。
    const requestId = createProbeRequestId();
    let unlistenStart: (() => void) | null = null;
    let unlistenProgress: (() => void) | null = null;
    if (isStream && (onStreamStart || onStreamProgress)) {
      try {
        const { listen } = await import("@tauri-apps/api/event");
        if (onStreamStart) {
          unlistenStart = await listen<ProbeStreamStartPayload>("pelican-stream-start", (event) => {
            if (event.payload?.requestId === requestId) {
              onStreamStart({
                hasText: event.payload.hasText,
                hasReasoning: event.payload.hasReasoning,
              });
            }
          });
        }
        if (onStreamProgress) {
          unlistenProgress = await listen<ProbeStreamProgressPayload>("pelican-stream-progress", (event) => {
            if (event.payload?.requestId === requestId) {
              onStreamProgress(event.payload.text, {
                thinkingMs: event.payload.thinkingMs,
              });
            }
          });
        }
      } catch (err) {
        console.warn("监听流式进度事件失败:", err);
      }
    }

    if (signal?.aborted) {
      unlistenStart?.();
      unlistenProgress?.();
      throw new DOMException("The user aborted a request.", "AbortError");
    }

    const invokePromise = tauriInvoke<ProbeResponse>("send_probe_request", {
      req: {
        base_url: baseUrl,
        api_key: apiKey,
        model,
        prompt,
        api_format: apiFormat,
        reasoning_effort: reasoningEffort,
        include_reasoning_tokens: includeReasoningTokens,
        stream: isStream,
        timeout_seconds: actualTimeout,
        request_id: requestId,
        user_agent: resolvedUserAgent,
      },
    });

    const abortPromise = new Promise<never>((_resolve, reject) => {
      signal?.addEventListener(
        "abort",
        () => reject(new DOMException("The user aborted a request.", "AbortError")),
        { once: true }
      );
    });

    try {
      return await Promise.race([invokePromise, abortPromise]);
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        await cancelProbeRequest(requestId);
      }
      throw err;
    } finally {
      unlistenStart?.();
      unlistenProgress?.();
    }
  }

  // Web fallback for browser preview
  const endpoint = resolveApiEndpoint(baseUrl, apiFormat);
  const startTime = Date.now();
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Accept: isStream ? "text/event-stream, application/json" : "application/json",
    "User-Agent": resolvedUserAgent,
  };
  interface RequestBody {
    model: string;
    messages?: Array<{ role: string; content: string }>;
    input?: Array<{
      type: string;
      role: string;
      content: Array<{ type: string; text: string }>;
    }>;
    max_tokens?: number;
    max_completion_tokens?: number;
    max_output_tokens?: number;
    reasoning_effort?: string;
    reasoning?: { effort: string };
    output_config?: { effort: string };
    thinking?: { type: string; budget_tokens?: number };
    stream?: boolean;
    stream_options?: { include_usage: boolean };
  }

  let bodyObj: RequestBody;

  if (apiFormat === "anthropic") {
    headers["x-api-key"] = apiKey;
    headers["anthropic-version"] = "2023-06-01";
    headers["Authorization"] = `Bearer ${apiKey}`;
    bodyObj = {
      model,
      max_tokens: 65536,
      messages: [{ role: "user", content: prompt }],
      stream: isStream ? true : undefined,
    };
    if (reasoningEffort && reasoningEffort !== "none") {
      const trimmed = reasoningEffort.trim();
      if (isAdaptiveThinkingRequired(model)) {
        bodyObj.thinking = { type: "adaptive" };
        bodyObj.output_config = { effort: trimmed };
        bodyObj.max_tokens = 65536;
      } else {
        const budgetMap: Record<string, number> = {
          minimal: 1024,
          low: 2048,
          medium: 4096,
          high: 8192,
          xhigh: 16384,
          max: 32768,
        };
        const budget = budgetMap[trimmed] || 8192;
        bodyObj.thinking = { type: "enabled", budget_tokens: budget };
        bodyObj.max_tokens = Math.max(65536, budget + 2048);
      }
    }
  } else if (apiFormat === "responses" || apiFormat === "openai_responses") {
    headers["Authorization"] = `Bearer ${apiKey}`;
    bodyObj = {
      model,
      input: [
        {
          type: "message",
          role: "user",
          content: [{ type: "input_text", text: prompt }],
        },
      ],
      max_output_tokens: 65536,
      stream: isStream ? true : undefined,
    };
    if (reasoningEffort && reasoningEffort !== "none") {
      const trimmed = reasoningEffort.trim();
      bodyObj.reasoning = { effort: trimmed };
    }
  } else {
    headers["Authorization"] = `Bearer ${apiKey}`;
    const m = model.trim().toLowerCase();
    const isOSeries = m.startsWith("o1") || m.startsWith("o3") || m.startsWith("o4");
    // MiMo 仅支持 thinking.type 开关与 max_completion_tokens，不支持 reasoning_effort
    const isThinkingSwitch = isThinkingSwitchModel(model);

    bodyObj = {
      model,
      messages: [{ role: "user", content: prompt }],
      stream: isStream ? true : undefined,
      stream_options: isStream && includeReasoningTokens ? { include_usage: true } : undefined,
      ...(isOSeries || isThinkingSwitch
        ? { max_completion_tokens: 65536 }
        : { max_tokens: 65536 }),
    };
    if (isThinkingSwitch) {
      bodyObj.thinking = {
        type: reasoningEffort && reasoningEffort.trim() === "none" ? "disabled" : "enabled",
      };
    } else if (reasoningEffort && reasoningEffort !== "none") {
      const trimmed = reasoningEffort.trim();
      if (/^\d+$/.test(trimmed)) {
        delete bodyObj.max_tokens;
        bodyObj.max_completion_tokens = parseInt(trimmed, 10);
      } else {
        bodyObj.reasoning_effort = trimmed;
      }
    }
  }

  const controller = new AbortController();
  if (signal) {
    if (signal.aborted) {
      throw new DOMException("The user aborted a request.", "AbortError");
    }
    signal.addEventListener("abort", () => {
      controller.abort();
    });
  }
  let firstResponseReceived = false;
  const timeoutTimer = setTimeout(() => {
    if (!firstResponseReceived) {
      controller.abort(new Error(isStream ? `流式请求首次响应超时（${actualTimeout} 秒内未收到上游响应）` : `同步请求超时（${actualTimeout} 秒内未收到上游响应）`));
    }
  }, actualTimeout * 1000);

  try {
    const res = await fetch(endpoint, {
      method: "POST",
      headers,
      body: JSON.stringify(bodyObj),
      signal: controller.signal,
    });

    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`上游接口返回错误 (HTTP ${res.status}): ${errText.slice(0, 200)}`);
    }

    let text = "";
    let reasoningTokens: number | undefined;
    let thinkingMs: number | null = null;
    if (isStream && res.body) {
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let streamBuffer = "";
      let lastProgressAt = 0;
      let lastProgressText = "";
      let streamStartedAt = 0;
      let firstReasoningAt = 0;
      let firstTextAt = 0;
      let resolvedThinkingMs: number | null | undefined;

      const computeWebThinkingMs = (endAt: number): number | null => {
        if (firstReasoningAt > 0) {
          const ms = endAt - firstReasoningAt;
          return ms > 0 ? ms : null;
        }
        const ms = endAt - streamStartedAt;
        return ms >= IMPLICIT_THINKING_MIN_MS ? ms : null;
      };

      const evaluateBuffer = (now: number): { preview: string; hasReasoning: boolean; justGotText: boolean } => {
        let preview = "";
        try {
          preview = parseStreamingText(streamBuffer, apiFormat).text;
        } catch {
          // 中间态响应可能尚未完整，忽略预览解析异常
        }
        const hasReasoning = hasStreamingReasoning(streamBuffer, apiFormat);
        if (firstReasoningAt === 0 && hasReasoning) {
          firstReasoningAt = now;
        }
        let justGotText = false;
        if (firstTextAt === 0 && preview.trim().length > 0) {
          firstTextAt = now;
          resolvedThinkingMs = computeWebThinkingMs(now);
          justGotText = true;
        }
        return { preview, hasReasoning, justGotText };
      };

      const emitStreamProgress = (preview: string, force = false): void => {
        if (!onStreamProgress) return;
        const now = Date.now();
        if (!force && now - lastProgressAt < 100) return;
        lastProgressAt = now;
        if (preview && preview !== lastProgressText) {
          lastProgressText = preview;
          onStreamProgress(preview, {
            thinkingMs: resolvedThinkingMs !== undefined ? resolvedThinkingMs : null,
          });
        }
      };

      // 首包等待
      const firstChunk = await reader.read();
      firstResponseReceived = true;
      clearTimeout(timeoutTimer);

      if (firstChunk.value) {
        const now = Date.now();
        streamStartedAt = now;
        streamBuffer += decoder.decode(firstChunk.value, { stream: true });
        const { preview, hasReasoning, justGotText } = evaluateBuffer(now);
        onStreamStart?.({
          hasText: preview.trim().length > 0,
          hasReasoning,
        });
        emitStreamProgress(preview, justGotText);
      }

      while (!firstChunk.done) {
        const { value, done } = await reader.read();
        if (done) break;
        if (value) {
          const now = Date.now();
          streamBuffer += decoder.decode(value, { stream: true });
          const { preview, justGotText } = evaluateBuffer(now);
          emitStreamProgress(preview, justGotText);
        }
      }
      streamBuffer += decoder.decode();
      const endNow = Date.now();
      const { preview } = evaluateBuffer(endNow);
      if (resolvedThinkingMs === undefined && streamStartedAt > 0) {
        resolvedThinkingMs = computeWebThinkingMs(endNow);
      }
      thinkingMs = resolvedThinkingMs ?? null;
      emitStreamProgress(preview, true);
      ({ text, reasoning_tokens: reasoningTokens } = parseStreamingText(streamBuffer, apiFormat, includeReasoningTokens));
    } else {
      firstResponseReceived = true;
      clearTimeout(timeoutTimer);
      const json = includeReasoningTokens ? parseMeteredJson(await res.text()) : await res.json();
      text = parseNonStreamingJson(json, apiFormat);
      reasoningTokens = readReasoningTokens(json, apiFormat);
    }

    const durationMs = Date.now() - startTime;
    return { text, raw_status: res.status, duration_ms: durationMs, thinking_ms: thinkingMs, reasoning_tokens: reasoningTokens };
  } catch (err: unknown) {
    if (controller.signal.aborted && !signal?.aborted) {
      if (controller.signal.reason instanceof Error) {
        throw controller.signal.reason;
      }
      throw new Error(
        isStream
          ? `流式请求首次响应超时（${actualTimeout} 秒内未收到上游响应）`
          : `同步请求超时（${actualTimeout} 秒内未收到上游响应）`
      );
    }
    throw err;
  } finally {
    clearTimeout(timeoutTimer);
  }
}

/**
 * 在系统默认浏览器中打开外部链接
 * 优先使用 Tauri 桌面接口，若处于标准 Web 环境则使用 window.open 回退
 */
export async function openExternalUrl(url: string): Promise<void> {
  const trimmed = url.trim();
  if (!trimmed) return;

  if (isTauriApp()) {
    try {
      if (!tauriInvoke) {
        await initTauri();
      }
      if (tauriInvoke) {
        await tauriInvoke("open_external_url", { url: trimmed });
        return;
      }
    } catch (err) {
      console.warn("Tauri open_external_url 调用失败，回退到浏览器打开:", err);
    }
  }

  // 纯 Web 环境或 Tauri 调用失败时的兜底方案
  window.open(trimmed, "_blank", "noopener,noreferrer");
}

/**
 * 取消正在进行的探测/鹈鹕测试底层请求
 */
export async function cancelProbeRequest(requestId: string): Promise<void> {
  if (!isTauriApp() || !tauriInvoke) return;
  await tauriInvoke("cancel_probe_request", { requestId }).catch(() => undefined);
}


