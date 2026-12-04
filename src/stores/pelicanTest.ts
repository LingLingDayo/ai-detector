import { defineStore } from "pinia";
import { computed, ref, watch, onScopeDispose } from "vue";
import { sendProbe } from "../services/api";
import type { ClientConfig, PelicanHistoryItem } from "../types";
import {
  PELICAN_PROMPT_STORAGE_KEY,
  PELICAN_CUSTOM_PROMPT_STORAGE_KEY,
  PELICAN_CUSTOM_PRESETS_STORAGE_KEY,
  PELICAN_HISTORY_STORAGE_KEY,
  DEFAULT_REQUEST_RETRY_COUNT,
  DEFAULT_REQUEST_RETRY_DELAY_MS,
} from "../constants";
import {
  type PelicanCustomPreset,
  isBuiltInPelicanPresetId,
  isBuiltInPelicanPresetPrompt,
  generateNextCustomPresetName,
} from "../data/pelicanPresets";
import { sleep } from "../utils/timer";
import { isTimeoutError } from "../utils/retry";
import { maskApiKey } from "../utils/pelicanFormatters";
import { extractSvgBlock } from "../utils/svgExtract";
import { importHistoryItems } from "../utils/historyImport";
import { useSettingsStore } from "./settings";

export const DEFAULT_PELICAN_PROMPT =
  "Generate an SVG of a pelican riding a bicycle. Reply with the SVG code only.";
export const PELICAN_PROMPT = DEFAULT_PELICAN_PROMPT;

export type PelicanContentType = "svg" | "html";

export interface RenderableContent {
  content: string;
  contentType: PelicanContentType;
  hasContent: boolean;
}

export const PELICAN_BG_THEME_STORAGE_KEY = "pelican_bg_theme";
export const PELICAN_BG_THEME_PREFERENCE_KEY = "pelican_bg_theme_preference";

interface PelicanBgThemePreference {
  forTheme: "dark" | "light";
  bgTheme: "dark" | "light";
}

function loadInitialPelicanBgTheme(globalTheme: "dark" | "light"): "dark" | "light" {
  if (typeof localStorage === "undefined") {
    return globalTheme;
  }
  try {
    const raw = localStorage.getItem(PELICAN_BG_THEME_PREFERENCE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as PelicanBgThemePreference;
      if (
        parsed &&
        parsed.forTheme === globalTheme &&
        (parsed.bgTheme === "dark" || parsed.bgTheme === "light")
      ) {
        return parsed.bgTheme;
      }
    }
  } catch {
    // 忽略异常
  }
  return globalTheme;
}

export function isPureSvg(str: string): boolean {
  const trimmed = str.trim();
  if (trimmed.startsWith("<?xml")) {
    const svgIdx = trimmed.indexOf("<svg");
    return svgIdx !== -1 && trimmed.endsWith("</svg>");
  }
  return /^<svg[\s\S]*<\/svg>$/i.test(trimmed);
}

export function isHtmlDocumentOrSnippet(str: string): boolean {
  const trimmed = str.trim();
  if (/<!DOCTYPE\s+html|<html[\s>]/i.test(trimmed)) {
    return true;
  }
  if (/<(?:head|body|canvas|style|script|div|main|section|article)[\s>]/i.test(trimmed)) {
    return true;
  }
  return false;
}

export function extractRenderableContent(text: string): RenderableContent {
  if (!text || !text.trim()) {
    return { content: "", contentType: "svg", hasContent: false };
  }

  const trimmedText = text.trim();

  // 1. 优先尝试从 markdown 代码块中提取
  const codeBlockRegex = /```(?:xml|svg|html|htm)?\s*([\s\S]*?)```/gi;
  let match: RegExpExecArray | null;
  while ((match = codeBlockRegex.exec(trimmedText)) !== null) {
    const blockContent = match[1].trim();
    if (!blockContent) continue;

    // 1.1 如果代码块内容本身就是纯 SVG
    if (isPureSvg(blockContent)) {
      return { content: blockContent, contentType: "svg", hasContent: true };
    }

    // 1.2 如果代码块是完整 HTML 或富 HTML 片段
    if (isHtmlDocumentOrSnippet(blockContent)) {
      const svgMatch = extractSvgBlock(blockContent);
      const hasOtherHtmlTags = /<(?:!DOCTYPE|html|head|body|canvas|style|script|div|span|p|section|main)[\s>]/i.test(blockContent);
      if (svgMatch && !hasOtherHtmlTags) {
        return { content: svgMatch.trim(), contentType: "svg", hasContent: true };
      }
      return { content: blockContent, contentType: "html", hasContent: true };
    }

    // 1.3 代码块中包含内嵌的 <svg ... </svg>
    const svgMatch = extractSvgBlock(blockContent);
    if (svgMatch) {
      return { content: svgMatch.trim(), contentType: "svg", hasContent: true };
    }
  }

  // 2. 全文正则匹配完整 HTML 文档 (<!DOCTYPE html> 或 <html>...</html>)
  const fullHtmlMatch = trimmedText.match(/(?:<!DOCTYPE\s+html[\s\S]*?<\/html>|<html[\s\S]*?<\/html>)/i);
  if (fullHtmlMatch) {
    return { content: fullHtmlMatch[0].trim(), contentType: "html", hasContent: true };
  }

  // 3. 全文匹配独立完整的 <svg ... </svg>
  const directSvgMatch = extractSvgBlock(trimmedText);
  if (directSvgMatch) {
    if (isHtmlDocumentOrSnippet(trimmedText) && /<(?:!DOCTYPE|html|head|body|canvas|style|script|div)[\s>]/i.test(trimmedText)) {
      return { content: trimmedText, contentType: "html", hasContent: true };
    }
    return { content: directSvgMatch.trim(), contentType: "svg", hasContent: true };
  }

  // 4. 全文匹配富 HTML 片段（包含 style/div/canvas/script 等且包含对应闭合标签）
  if (isHtmlDocumentOrSnippet(trimmedText)) {
    const hasClosingTag = /<\/(?:html|body|div|style|script|canvas|svg|section|main)>/i.test(trimmedText);
    if (hasClosingTag) {
      return { content: trimmedText, contentType: "html", hasContent: true };
    }
  }

  // 5. 容错处理：由于流式输出或截断未闭合的 <svg 或 <html / <!DOCTYPE html
  const openHtmlIndex = trimmedText.search(/<!DOCTYPE\s+html|<html/i);
  if (openHtmlIndex !== -1) {
    return { content: trimmedText.substring(openHtmlIndex).trim(), contentType: "html", hasContent: true };
  }

  const openSvgIndex = trimmedText.indexOf("<svg");
  if (openSvgIndex !== -1) {
    return { content: trimmedText.substring(openSvgIndex).trim(), contentType: "svg", hasContent: true };
  }

  return { content: "", contentType: "svg", hasContent: false };
}

export function extractSvgFromText(text: string): { svg: string; hasSvg: boolean } {
  const res = extractRenderableContent(text);
  return {
    svg: res.content,
    hasSvg: res.hasContent,
  };
}

/**
 * 清除 XML 声明与 SVG DOCTYPE，方便比对核心图形代码
 */
export function stripXmlProlog(str: string): string {
  if (!str) return "";
  return str
    .trim()
    .replace(/^<\?xml[\s\S]*?\?>/i, "")
    .replace(/^<!DOCTYPE\s+svg[\s\S]*?>/i, "")
    .trim();
}

/**
 * 判断模型返回的原始文本中，是否包含了核心 SVG/渲染代码（及代码块标记）之外的额外文本。
 *
 * 规则：
 * 1. 若原始文本与提取出的 SVG 内容一致，视为无额外文本。
 * 2. 若原始文本仅仅被单一 Markdown 代码块（如 ```、```svg、```xml 等）包裹，且代码块内无额外内容，视为无额外文本。
 * 3. 只有当在 SVG 内容/代码块之外（或代码块内部 SVG 之外）出现了文本时，才返回 true。
 */
export function hasExtraneousText(rawText: string, content: string): boolean {
  if (!rawText || !content) return false;
  const trimmedRaw = rawText.trim();
  const trimmedContent = content.trim();

  if (!trimmedRaw || !trimmedContent) return false;

  // 1. 原始文本与提取内容直接一致（或仅有 XML 声明差异）
  if (
    trimmedRaw === trimmedContent ||
    stripXmlProlog(trimmedRaw) === stripXmlProlog(trimmedContent)
  ) {
    return false;
  }

  // 2. 检查是否仅仅是被单层 Markdown 代码块（``` 或 ~~~）包裹且代码块内无额外文本
  const codeBlockMatch = trimmedRaw.match(
    /^(?:`{3,}|~{3,})[a-zA-Z0-9_.-]*\s*([\s\S]*?)\s*(?:`{3,}|~{3,})$/
  );
  if (codeBlockMatch) {
    const innerContent = codeBlockMatch[1].trim();
    if (
      innerContent === trimmedContent ||
      stripXmlProlog(innerContent) === stripXmlProlog(trimmedContent)
    ) {
      return false;
    }
  }

  return true;
}

function loadInitialPelicanPrompt(): string {
  try {
    const saved = localStorage.getItem(PELICAN_PROMPT_STORAGE_KEY);
    if (saved && saved.trim()) {
      return saved;
    }
  } catch {
    // 忽略存储读取异常
  }
  return DEFAULT_PELICAN_PROMPT;
}

function generateCustomPresetId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `custom_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

function persistPelicanCustomPresets(list: PelicanCustomPreset[]): void {
  try {
    localStorage.setItem(PELICAN_CUSTOM_PRESETS_STORAGE_KEY, JSON.stringify(list));
    localStorage.removeItem(PELICAN_CUSTOM_PROMPT_STORAGE_KEY);
  } catch {
    // 忽略存储写入异常
  }
}

function loadInitialPelicanCustomPresets(currentPrompt: string): PelicanCustomPreset[] {
  try {
    const raw = localStorage.getItem(PELICAN_CUSTOM_PRESETS_STORAGE_KEY);
    if (raw !== null) {
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      const seenIds = new Set<string>();
      const seenPrompts = new Set<string>();
      const result: PelicanCustomPreset[] = [];
      for (const item of parsed) {
        if (!item || typeof item !== "object") continue;
        const id = typeof item.id === "string" ? item.id.trim() : "";
        const name = typeof item.name === "string" ? item.name.trim() : "";
        const prompt = typeof item.prompt === "string" ? item.prompt.trim() : "";
        if (!id || !name || !prompt) continue;
        if (isBuiltInPelicanPresetId(id) || isBuiltInPelicanPresetPrompt(prompt)) continue;
        if (seenIds.has(id) || seenPrompts.has(prompt)) continue;
        seenIds.add(id);
        seenPrompts.add(prompt);
        result.push({ id, name, prompt });
      }
      return result;
    }

    // 兼容旧版本单条自定义提示词的平滑迁移
    const legacySaved = localStorage.getItem(PELICAN_CUSTOM_PROMPT_STORAGE_KEY)?.trim() || "";
    if (legacySaved && !isBuiltInPelicanPresetPrompt(legacySaved)) {
      return [
        {
          id: generateCustomPresetId(),
          name: "自定义",
          prompt: legacySaved,
        },
      ];
    }
  } catch {
    // 忽略存储读取异常
  }

  // 更早版本仅持久化了当前提示词，非预设内容迁移为首条自定义预设
  const trimmedCurrent = currentPrompt.trim();
  if (trimmedCurrent && !isBuiltInPelicanPresetPrompt(trimmedCurrent)) {
    return [
      {
        id: generateCustomPresetId(),
        name: "自定义",
        prompt: trimmedCurrent,
      },
    ];
  }
  return [];
}

const STREAM_TEXT_TAIL_LENGTH = 160;
const IMPLICIT_THINKING_MIN_MS = 500;

function loadInitialPelicanHistory(): PelicanHistoryItem[] {
  try {
    const raw = localStorage.getItem(PELICAN_HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed.filter(
        (item): item is PelicanHistoryItem =>
          Boolean(item && typeof item.content === "string" && item.content.trim().length > 0)
      );
    }
  } catch (err) {
    console.error("加载鹈鹕测试历史记录失败:", err);
  }
  return [];
}

function persistPelicanHistory(list: PelicanHistoryItem[]): void {
  try {
    localStorage.setItem(PELICAN_HISTORY_STORAGE_KEY, JSON.stringify(list));
  } catch (err) {
    console.error("保存鹈鹕测试历史记录失败:", err);
  }
}

function generateHistoryId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `hist_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export const usePelicanTestStore = defineStore("pelicanTest", () => {
  const isPelicanRunning = ref(false);
  const isPelicanGenerating = ref(false);
  const pelicanSvg = ref("");
  const pelicanContent = ref("");
  const pelicanContentType = ref<PelicanContentType>("svg");
  const rawResponseText = ref("");
  const streamedCharCount = ref(0);
  const streamedTextTail = ref("");
  const durationMs = ref(0);
  const testedAt = ref(0);
  /** 单次请求从发出到首个正文字符的思考耗时；仅流式请求有意义 */
  const thinkingMs = ref(0);
  /** 当前为第几次重试（0 表示首次请求） */
  const retryAttempt = ref(0);
  const testedModel = ref("");
  const errorMsg = ref<string | null>(null);
  const hasTested = ref(false);
  const hasResult = ref(false);
  const pelicanPrompt = ref(loadInitialPelicanPrompt());
  const pelicanCustomPresets = ref<PelicanCustomPreset[]>(
    loadInitialPelicanCustomPresets(pelicanPrompt.value)
  );
  const pelicanHistoryList = ref<PelicanHistoryItem[]>(loadInitialPelicanHistory());

  const settingsStore = useSettingsStore();

  // 鹈鹕画布只有深浅两态，默认与暗色皮肤都归入深色
  const pelicanTheme = computed<"dark" | "light">(() =>
    settingsStore.theme === "light" ? "light" : "dark"
  );

  const bgTheme = ref<"dark" | "light">(
    loadInitialPelicanBgTheme(pelicanTheme.value)
  );
  const showCode = ref(false);

  // 监听全局主题风格切换：切换主题风格时，自动同步切换到对应风格
  watch(pelicanTheme, (newTheme) => {
    bgTheme.value = newTheme;
    try {
      localStorage.setItem(
        PELICAN_BG_THEME_PREFERENCE_KEY,
        JSON.stringify({ forTheme: newTheme, bgTheme: newTheme })
      );
      localStorage.setItem(PELICAN_BG_THEME_STORAGE_KEY, newTheme);
    } catch {
      // ignore
    }
  });

  function setBgTheme(theme: "dark" | "light"): void {
    bgTheme.value = theme;
    try {
      localStorage.setItem(
        PELICAN_BG_THEME_PREFERENCE_KEY,
        JSON.stringify({ forTheme: pelicanTheme.value, bgTheme: theme })
      );
      localStorage.setItem(PELICAN_BG_THEME_STORAGE_KEY, theme);
    } catch {
      // ignore
    }
  }

  function setShowCode(show: boolean): void {
    showCode.value = show;
  }

  function addPelicanHistoryItem(item: Omit<PelicanHistoryItem, "id" | "createdAt">): PelicanHistoryItem {
    const newItem: PelicanHistoryItem = {
      ...item,
      id: generateHistoryId(),
      createdAt: Date.now(),
    };
    const updated = useSettingsStore().appendHistoryEntry(pelicanHistoryList.value, newItem, persistPelicanHistory);
    if (updated) pelicanHistoryList.value = updated;
    return newItem;
  }

  function deletePelicanHistoryItem(id: string): void {
    const updated = pelicanHistoryList.value.filter((item) => item.id !== id);
    pelicanHistoryList.value = updated;
    persistPelicanHistory(updated);
  }

  function clearPelicanHistory(): void {
    pelicanHistoryList.value = [];
    try {
      localStorage.removeItem(PELICAN_HISTORY_STORAGE_KEY);
    } catch {
      // 忽略存储删除异常
    }
  }

  function importPelicanHistory(items: PelicanHistoryItem[], mode: "merge" | "overwrite") {
    const { next, added, skipped } = importHistoryItems(pelicanHistoryList.value, items, mode, persistPelicanHistory);
    pelicanHistoryList.value = next;
    return { added, skipped };
  }

  function setPelicanPrompt(newPrompt: string): void {
    const trimmed = newPrompt.trim();
    const finalPrompt = trimmed || DEFAULT_PELICAN_PROMPT;
    pelicanPrompt.value = finalPrompt;
    try {
      if (finalPrompt === DEFAULT_PELICAN_PROMPT) {
        localStorage.removeItem(PELICAN_PROMPT_STORAGE_KEY);
      } else {
        localStorage.setItem(PELICAN_PROMPT_STORAGE_KEY, finalPrompt);
      }
      // 与内置模板和已有自定义项都不一致的提示词，自动追加到自定义预设列表末尾
      if (
        !isBuiltInPelicanPresetPrompt(finalPrompt) &&
        !pelicanCustomPresets.value.some((item) => item.prompt === finalPrompt)
      ) {
        const nextPreset: PelicanCustomPreset = {
          id: generateCustomPresetId(),
          name: generateNextCustomPresetName(pelicanCustomPresets.value),
          prompt: finalPrompt,
        };
        const updated = [...pelicanCustomPresets.value, nextPreset];
        pelicanCustomPresets.value = updated;
        persistPelicanCustomPresets(updated);
      }
    } catch {
      // 忽略存储写入异常
    }
  }

  function renamePelicanCustomPreset(id: string, newName: string): boolean {
    if (isBuiltInPelicanPresetId(id)) return false;
    const trimmedName = newName.trim();
    if (!trimmedName) return false;
    const target = pelicanCustomPresets.value.find((item) => item.id === id);
    if (!target || target.name === trimmedName) return false;

    const updated = pelicanCustomPresets.value.map((item) =>
      item.id === id ? { ...item, name: trimmedName } : item
    );
    pelicanCustomPresets.value = updated;
    persistPelicanCustomPresets(updated);
    return true;
  }

  function deletePelicanCustomPreset(id: string): boolean {
    if (isBuiltInPelicanPresetId(id)) return false;
    const exists = pelicanCustomPresets.value.some((item) => item.id === id);
    if (!exists) return false;

    const updated = pelicanCustomPresets.value.filter((item) => item.id !== id);
    pelicanCustomPresets.value = updated;
    persistPelicanCustomPresets(updated);
    return true;
  }

  function resetPelicanPrompt(): void {
    setPelicanPrompt(DEFAULT_PELICAN_PROMPT);
  }

  function applyHistoryItem(item: PelicanHistoryItem): void {
    pelicanContent.value = item.content;
    pelicanSvg.value = item.content;
    pelicanContentType.value = item.contentType || (isHtmlDocumentOrSnippet(item.content) ? "html" : "svg");
    testedModel.value = item.modelName;
    rawResponseText.value = item.content;
    durationMs.value = item.durationMs || 0;
    testedAt.value = item.createdAt || 0;
    thinkingMs.value = 0;
    retryAttempt.value = 0;
    const historyPrompt = item.prompt?.trim();
    if (historyPrompt) {
      // 历史记录回填的提示词仅作为当前会话的临时提示词，不持久化，也不覆盖用户的「自定义」提示词
      pelicanPrompt.value = historyPrompt;
    }
    hasTested.value = true;
    hasResult.value = true;
  }

  let currentRunId = 0;
  let abortController: AbortController | null = null;
  let timerId: ReturnType<typeof setInterval> | null = null;
  let testStartTime = 0;
  // 非 0 表示当前请求仍在等待首个正文字符，由计时器实时刷新 thinkingMs
  let thinkingStartTime = 0;
  let hasExplicitReasoning = false;
  let hasBackendThinkingResult = false;

  function resolveFrontendThinkingMs(elapsedMs: number): number {
    if (elapsedMs <= 0) return 0;
    return hasExplicitReasoning || elapsedMs >= IMPLICIT_THINKING_MIN_MS ? elapsedMs : 0;
  }

  // 请求结束时若模型已开始响应但从未吐出正文，思考耗时记到结束为止；
  // 从未收到响应（含非流式请求）则没有可区分的思考阶段，归零隐藏。
  function settleThinking(): void {
    if (thinkingStartTime === 0 || hasBackendThinkingResult) {
      thinkingStartTime = 0;
      return;
    }
    thinkingMs.value = isPelicanGenerating.value
      ? resolveFrontendThinkingMs(Date.now() - thinkingStartTime)
      : 0;
    thinkingStartTime = 0;
  }

  function stopTimer(): void {
    if (timerId !== null) {
      clearInterval(timerId);
      timerId = null;
    }
  }

  function cancelPelicanTest(): void {
    if (!isPelicanRunning.value) return;
    currentRunId += 1;
    stopTimer();
    abortController?.abort();
    abortController = null;
    settleThinking();
    if (testStartTime > 0) {
      durationMs.value = Date.now() - testStartTime;
    }
    testedAt.value = Date.now();
    isPelicanRunning.value = false;
    isPelicanGenerating.value = false;
    streamedCharCount.value = 0;
    streamedTextTail.value = "";
    errorMsg.value = "测试已取消，再次点击开始按钮重新测试";
  }

  async function startPelicanTest(
    config: ClientConfig,
    configName?: string
  ): Promise<void> {
    if (isPelicanRunning.value) return;

    const baseUrl = config.baseUrl?.trim() || "";
    const apiKey = config.apiKey?.trim() || "";
    const modelName = config.modelName?.trim() || "";
    const apiFormat = config.apiFormat || "openai";
    const reasoningEffort = config.reasoningEffort || "high";
    const isStream = config.stream !== false;
    const timeoutSeconds = useSettingsStore().resolveRequestTimeout(isStream);

    if (!baseUrl || !apiKey) {
      errorMsg.value = "请先填写 Base URL 和 API Key";
      hasTested.value = true;
      return;
    }
    if (!modelName) {
      errorMsg.value = "请先选择或输入模型名称";
      hasTested.value = true;
      return;
    }

    const runId = ++currentRunId;
    abortController?.abort();
    abortController = new AbortController();

    stopTimer();
    testStartTime = Date.now();
    durationMs.value = 0;
    testedAt.value = 0;
    thinkingMs.value = 0;
    retryAttempt.value = 0;
    thinkingStartTime = 0;
    hasExplicitReasoning = false;
    hasBackendThinkingResult = false;

    isPelicanRunning.value = true;
    isPelicanGenerating.value = false;
    errorMsg.value = null;
    hasTested.value = true;
    hasResult.value = false;
    pelicanSvg.value = "";
    pelicanContent.value = "";
    pelicanContentType.value = "svg";
    rawResponseText.value = "";
    streamedCharCount.value = 0;
    streamedTextTail.value = "";
    testedModel.value = modelName;

    timerId = setInterval(() => {
      const now = Date.now();
      durationMs.value = now - testStartTime;
      if (thinkingStartTime > 0 && !hasBackendThinkingResult) {
        const elapsed = now - thinkingStartTime;
        if (hasExplicitReasoning || elapsed >= IMPLICIT_THINKING_MIN_MS) {
          thinkingMs.value = elapsed;
        }
      }
    }, 50);

    const promptToSend = pelicanPrompt.value.trim() || DEFAULT_PELICAN_PROMPT;
    const maxAttempts = 1 + DEFAULT_REQUEST_RETRY_COUNT;
    let success = false;
    let lastErrMsg = "请求异常，请检查网络或配置";
    let lastResponseText = "";
    let finalDurationMs = 0;

    try {
      for (let attempt = 1; attempt <= maxAttempts; attempt++) {
        if (runId !== currentRunId || abortController?.signal.aborted) return;

        streamedCharCount.value = 0;
        streamedTextTail.value = "";
        isPelicanGenerating.value = false;
        // 总计时沿用 testStartTime 持续累加，思考耗时从收到首包进入思考阶段时重新从 0 计时
        retryAttempt.value = attempt - 1;
        thinkingMs.value = 0;
        thinkingStartTime = 0;
        hasExplicitReasoning = false;
        hasBackendThinkingResult = false;

        try {
          const res = await sendProbe({
            baseUrl,
            apiKey,
            model: modelName,
            prompt: promptToSend,
            apiFormat,
            reasoningEffort,
            stream: isStream,
            timeoutSeconds,
            signal: abortController?.signal,
            onStreamStart: (meta) => {
              if (runId === currentRunId && !abortController?.signal.aborted) {
                isPelicanGenerating.value = true;
                if (meta?.hasText) {
                  thinkingStartTime = 0;
                  thinkingMs.value = 0;
                  hasBackendThinkingResult = true;
                  return;
                }
                if (meta?.hasReasoning) {
                  hasExplicitReasoning = true;
                }
                if (thinkingStartTime === 0 && !hasBackendThinkingResult) {
                  thinkingMs.value = 0;
                  thinkingStartTime = Date.now();
                }
              }
            },
            onStreamProgress: (text, meta) => {
              if (runId === currentRunId && !abortController?.signal.aborted) {
                if (text.trim().length > 0) {
                  if (meta && meta.thinkingMs !== undefined) {
                    thinkingMs.value = meta.thinkingMs ?? 0;
                    thinkingStartTime = 0;
                    hasBackendThinkingResult = true;
                  } else if (thinkingStartTime > 0) {
                    thinkingMs.value = resolveFrontendThinkingMs(Date.now() - thinkingStartTime);
                    thinkingStartTime = 0;
                  }
                }
                streamedCharCount.value = text.length;
                streamedTextTail.value = text.slice(-STREAM_TEXT_TAIL_LENGTH);
              }
            },
          });

          if (runId !== currentRunId || abortController?.signal.aborted) return;

          if (res.thinking_ms !== undefined) {
            thinkingMs.value = res.thinking_ms ?? 0;
            thinkingStartTime = 0;
            hasBackendThinkingResult = true;
          }

          lastResponseText = res.text || "";
          // 含此前失败的请求与重试间隔的端到端累计值；后端 duration_ms 仅覆盖本次请求，直接采用会让已显示的计时倒退
          finalDurationMs = Math.max(Date.now() - testStartTime, res.duration_ms || 0);

          const { content, contentType, hasContent } = extractRenderableContent(res.text || "");
          if (hasContent) {
            stopTimer();
            settleThinking();
            rawResponseText.value = lastResponseText;
            durationMs.value = finalDurationMs;
            pelicanContent.value = content;
            pelicanSvg.value = content;
            pelicanContentType.value = contentType;

            // 仅在成功生成时归档至历史记录（存储时直接脱敏省略中间部分）
            const savedItem = addPelicanHistoryItem({
              configName: configName?.trim() || undefined,
              baseUrl,
              apiKey: maskApiKey(apiKey),
              modelName,
              reasoningEffort,
              contentType,
              content,
              durationMs: durationMs.value,
              prompt: promptToSend,
            });
            testedAt.value = savedItem.createdAt;

            hasResult.value = true;
            success = true;
            break;
          } else {
            lastErrMsg = "模型未返回有效的 SVG 或 HTML 代码";
            console.warn(
              `鹈鹕测试第 ${attempt} 次尝试未成功（未返回有效的 SVG 或 HTML 代码）` +
                (attempt < maxAttempts ? `，将在 ${DEFAULT_REQUEST_RETRY_DELAY_MS / 1000} 秒后静默重试...` : "")
            );
          }
        } catch (err: unknown) {
          if (runId !== currentRunId || abortController?.signal.aborted) return;
          lastErrMsg =
            err instanceof Error
              ? err.message
              : typeof err === "string"
              ? err
              : "请求异常，请检查网络或配置";
          const isTimeout = isTimeoutError(lastErrMsg);
          console.warn(
            `鹈鹕测试第 ${attempt} 次尝试请求失败（${lastErrMsg}）` +
              (!isTimeout && attempt < maxAttempts ? `，将在 ${DEFAULT_REQUEST_RETRY_DELAY_MS / 1000} 秒后静默重试...` : "")
          );
          if (isTimeout) {
            break;
          }
        }

        settleThinking();
        if (attempt < maxAttempts) {
          // 重试间隔内不应继续显示上一次请求的思考/生成状态
          isPelicanGenerating.value = false;
          await sleep(DEFAULT_REQUEST_RETRY_DELAY_MS, abortController?.signal);
          if (runId !== currentRunId || abortController?.signal.aborted) return;
        }
      }

      if (runId !== currentRunId || abortController?.signal.aborted) return;

      if (!success) {
        stopTimer();
        rawResponseText.value = lastResponseText;
        durationMs.value = Date.now() - testStartTime;
        testedAt.value = Date.now();
        errorMsg.value = lastErrMsg;
        hasResult.value = true;
      }
    } finally {
      if (runId === currentRunId) {
        stopTimer();
        settleThinking();
        isPelicanRunning.value = false;
        isPelicanGenerating.value = false;
        abortController = null;
      }
    }
  }

  function resetPelicanTest(): void {
    currentRunId += 1;
    stopTimer();
    abortController?.abort();
    abortController = null;
    isPelicanRunning.value = false;
    isPelicanGenerating.value = false;
    pelicanSvg.value = "";
    pelicanContent.value = "";
    pelicanContentType.value = "svg";
    rawResponseText.value = "";
    streamedCharCount.value = 0;
    streamedTextTail.value = "";
    durationMs.value = 0;
    testedAt.value = 0;
    thinkingMs.value = 0;
    retryAttempt.value = 0;
    thinkingStartTime = 0;
    hasExplicitReasoning = false;
    hasBackendThinkingResult = false;
    testStartTime = 0;
    testedModel.value = "";
    errorMsg.value = null;
    hasTested.value = false;
    hasResult.value = false;
  }

  onScopeDispose(() => {
    stopTimer();
  });

  return {
    isPelicanRunning,
    isPelicanGenerating,
    pelicanSvg,
    pelicanContent,
    pelicanContentType,
    rawResponseText,
    streamedCharCount,
    streamedTextTail,
    durationMs,
    testedAt,
    thinkingMs,
    retryAttempt,
    testedModel,
    errorMsg,
    hasTested,
    hasResult,
    pelicanPrompt,
    pelicanCustomPresets,
    pelicanHistoryList,
    bgTheme,
    showCode,
    setBgTheme,
    setShowCode,
    setPelicanPrompt,
    renamePelicanCustomPreset,
    deletePelicanCustomPreset,
    resetPelicanPrompt,
    startPelicanTest,
    cancelPelicanTest,
    resetPelicanTest,
    deletePelicanHistoryItem,
    clearPelicanHistory,
    importPelicanHistory,
    applyHistoryItem,
  };
});
