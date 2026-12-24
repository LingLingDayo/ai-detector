import { sendProbe } from "./api";
import { evaluateCandyChallenge } from "../utils/candyChallenge";
import { resolveDotMatrixReasoningEffort } from "../data/candyTemplates";
import type { CandyChallenge, CandyEvaluationResult } from "../types";
import {
  DEFAULT_REQUEST_RETRY_COUNT,
  DEFAULT_REQUEST_RETRY_DELAY_MS,
} from "../constants";
import { sleep } from "../utils/timer";
import { isTimeoutError } from "../utils/retry";

export interface SingleCandyRunResult extends CandyEvaluationResult {
  finalResponseText: string;
  durationMs: number;
}

export interface ExecuteSingleCandyOptions {
  index: number;
  challenge: CandyChallenge;
  baseUrl: string;
  apiKey: string;
  model: string;
  apiFormat?: string;
  reasoningEffort?: string;
  stream: boolean;
  timeoutSeconds: number;
  /** 请求失败后的静默重试次数，缺省使用全局默认值 */
  retryCount?: number;
  signal?: AbortSignal;
  onStreamProgress?: (text: string) => void;
  isCancelled?: () => boolean;
}

export async function executeSingleCandy(
  params: ExecuteSingleCandyOptions
): Promise<SingleCandyRunResult | null> {
  const {
    index,
    challenge,
    baseUrl,
    apiKey,
    model,
    apiFormat,
    reasoningEffort,
    stream,
    timeoutSeconds,
    retryCount,
    signal,
    onStreamProgress,
    isCancelled,
  } = params;

  let durationMs = 0;
  let lastErrMsg = "";

  const effectiveReasoningEffort =
    challenge.template === "dot_matrix"
      ? resolveDotMatrixReasoningEffort(model, reasoningEffort)
      : reasoningEffort;

  // 仅针对接口请求异常或空响应进行重试；若模型返回了非空文本但算错答案，直接记录其真实错误答案，不重复刷题
  const maxAttempts = 1 + Math.max(0, retryCount ?? DEFAULT_REQUEST_RETRY_COUNT);
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    if (signal?.aborted || isCancelled?.()) {
      return null;
    }

    try {
      const response = await sendProbe({
        baseUrl,
        apiKey,
        model,
        prompt: challenge.prompt,
        includeReasoningTokens: challenge.template === "dot_matrix",
        apiFormat: apiFormat || "chat_completions",
        reasoningEffort: effectiveReasoningEffort,
        stream,
        timeoutSeconds,
        signal,
        onStreamProgress,
      });

      if (signal?.aborted || isCancelled?.()) {
        return null;
      }

      const text = (response.text || "").trim();
      durationMs = response.duration_ms || 0;

      if (text.length > 0) {
        const result = await evaluateCandyChallenge(challenge, text, response.reasoning_tokens);
        if (signal?.aborted || isCancelled?.()) return null;
        return {
          ...result,
          finalResponseText: response.text,
          durationMs,
          error: result.error ?? (result.isCorrect ? undefined : result.extractedAnswer === null
            ? "未识别到明确的最终答案"
            : `模型回答 ${result.extractedAnswer}，正确答案应为 ${challenge.expectedAnswer}`),
        };
      } else {
        lastErrMsg = "上游返回了空文本内容";
      }
    } catch (err: unknown) {
      if (signal?.aborted || isCancelled?.()) {
        return null;
      }
      lastErrMsg = err instanceof Error ? err.message : String(err);
      const isTimeout = isTimeoutError(lastErrMsg);
      console.warn(
        `糖果测试第 ${index + 1} 题第 ${attempt} 次请求失败（${lastErrMsg}）` +
          (!isTimeout && attempt < maxAttempts
            ? `，将在 ${DEFAULT_REQUEST_RETRY_DELAY_MS / 1000} 秒后重试...`
            : "")
      );
      if (isTimeout) {
        break;
      }
    }

    if (attempt < maxAttempts) {
      await sleep(DEFAULT_REQUEST_RETRY_DELAY_MS, signal);
      if (signal?.aborted || isCancelled?.()) {
        return null;
      }
    }
  }

  if (signal?.aborted || isCancelled?.()) {
    return null;
  }

  return {
    isCorrect: null,
    extractedAnswer: null,
    finalResponseText: "",
    durationMs,
    error: lastErrMsg,
  };
}
