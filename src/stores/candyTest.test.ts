import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createPinia, setActivePinia } from "pinia";
import candyTestSource from "./candyTest.ts?raw";
import candyRunnerSource from "../services/candyRunner.ts?raw";
import candyEvaluationSource from "../utils/candyEvaluation.ts?raw";
import candyHistorySource from "../utils/candyHistory.ts?raw";
import candyChallengeSource from "../utils/candyChallenge.ts?raw";
import {
  solveCandyCounts,
  extractCandyAnswer,
  generateCandyChallengesSync,
  generateSingleCandyChallengeSync,
} from "../utils/candyChallenge";
import {
  CANDY_PASS_THRESHOLD,
  performCandyFinalEvaluation,
} from "../utils/candyEvaluation";
import { useCandyTestStore } from "./candyTest";
import { useConfigStore } from "./config";
import { useSettingsStore } from "./settings";
import { executeSingleCandy } from "../services/candyRunner";
import { DOT_MATRIX_CHALLENGE } from "../data/candyTemplates";
import { candySummary } from "../utils/candyFormatters";
import * as api from "../services/api";
import type { CandyHistoryItem, ProbeStepItem } from "../types";

// Mock localStorage for node environment
const storage = new Map<string, string>();
vi.stubGlobal("localStorage", {
  getItem: (key: string) => storage.get(key) ?? null,
  setItem: (key: string, value: string) => {
    storage.set(key, String(value));
  },
  removeItem: (key: string) => {
    storage.delete(key);
  },
  clear: () => storage.clear(),
});

afterAll(() => {
  vi.unstubAllGlobals();
});

describe("candyTest 模块结构与职责拆分", () => {
  it("拆分文件均已存在且包含核心导出", () => {
    expect(candyRunnerSource).toContain("export async function executeSingleCandy");
    expect(candyEvaluationSource).toContain("export function createInitialCandySteps");
    expect(candyEvaluationSource).toContain("export function formatCandyStepResult");
    expect(candyEvaluationSource).toContain("export function performCandyFinalEvaluation");
    expect(candyHistorySource).toContain("export function loadInitialCandyHistory");
    expect(candyHistorySource).toContain("export function persistCandyHistory");
    expect(candyChallengeSource).toContain("export function solveCandyCounts");
    expect(candyChallengeSource).toContain("export function extractCandyAnswer");
  });

  it("useCandyTestStore 导出完整的测试控制、换题、历史记录与详情弹窗方法", () => {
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
      "currentCandyHistoryItem",
      "candyHistoryList",
      "testedModel",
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
      "deleteCandyHistoryItem",
      "clearCandyHistory",
      "applyHistoryItem",
    ];

    for (const exp of requiredExports) {
      expect(candyTestSource, `useCandyTestStore 导出对象应包含 ${exp}`).toContain(exp);
    }
  });
});

describe("糖果题数学求解器与答案提取器", () => {
  it("经典原题 (7,9,8) 与 (7,6,4) 精确求得最优解 21 (圆形 9 + 星形 12)", () => {
    const result = solveCandyCounts(7, 9, 8, 7, 6, 4);
    expect(result.expectedAnswer).toBe(21);
    expect(result.optimalCircle).toBe(9);
    expect(result.optimalStar).toBe(12);
  });

  it("动态参数组合可求得严格满足最坏情况约束的最小抓取值", () => {
    const challenges = generateCandyChallengesSync(3);
    expect(challenges).toHaveLength(3);
    for (const ch of challenges) {
      expect(ch.expectedAnswer).toBe(ch.optimalCircle + ch.optimalStar);
      expect(ch.optimalCircle).toBeGreaterThan(ch.circleWatermelon);
      expect(ch.optimalStar).toBeGreaterThan(ch.starWatermelon);
      expect(
        ch.optimalCircle > ch.circlePeach + ch.circleWatermelon ||
          ch.optimalStar > ch.starPeach + ch.starWatermelon
      ).toBe(true);
      expect(
        ch.optimalCircle > ch.circleApple + ch.circleWatermelon ||
          ch.optimalStar > ch.starApple + ch.starWatermelon
      ).toBe(true);
    }
  });

  it("extractCandyAnswer 支持标准答案标记、LaTeX boxed 与自然语言结尾提取", () => {
    expect(extractCandyAnswer("经过分类讨论，最终【答案：21】")).toBe(21);
    expect(extractCandyAnswer("Minimum is [Answer: 24]")).toBe(24);
    expect(extractCandyAnswer("Therefore \\boxed{19} candies.")).toBe(19);
    expect(extractCandyAnswer("综上所述，至少需要抓出 22 颗糖果。")).toBe(22);
    expect(extractCandyAnswer("25")).toBe(25);
    expect(extractCandyAnswer("")).toBeNull();
  });
});

describe("糖果测试 3 题连续判定逻辑 (2 题正确即通过)", () => {
  const sampleChallenges = [
    generateSingleCandyChallengeSync(0),
    generateSingleCandyChallengeSync(1),
    generateSingleCandyChallengeSync(2),
  ];

  function buildMockSteps(correctFlags: [boolean, boolean, boolean]): ProbeStepItem[] {
    return sampleChallenges.map((ch, idx) => {
      const isCorrect = correctFlags[idx];
      const modelAns = isCorrect ? ch.expectedAnswer : ch.expectedAnswer + 8;
      return {
        id: idx,
        state: isCorrect ? "done" : "error",
        stateText: isCorrect ? "回答正确" : "回答错误",
        statText: isCorrect ? `答 ${modelAns} · 正确` : `答 ${modelAns}`,
        prompt: ch.prompt,
        answer: `推理过程...【答案：${modelAns}】`,
        expectedAnswer: ch.expectedAnswer,
        modelAnswer: modelAns,
        isCorrect,
        optimalCircle: ch.optimalCircle,
        optimalStar: ch.optimalStar,
        durationMs: 1200 + idx * 300,
      };
    });
  }

  it("3 题对 2 题时判定为测试通过 (passed = true)", () => {
    expect(CANDY_PASS_THRESHOLD).toBe(2);
    const steps = buildMockSteps([true, false, true]);
    const evalResult = performCandyFinalEvaluation({
      steps,
      challenges: sampleChallenges,
      totalCount: 3,
      baseUrl: "https://api.example.com",
      apiKey: "sk-12345678",
      model: "claude-3-7-sonnet",
    });

    expect(evalResult.analysisResult?.passed).toBe(true);
    expect(evalResult.analysisResult?.correctCount).toBe(2);
    expect(evalResult.analysisResult?.totalCount).toBe(3);
    expect(evalResult.analysisResult?.accuracy).toBeCloseTo(2 / 3);
    expect(evalResult.statusAlert).toBeNull();
    expect(evalResult.statusTitle).toContain("通过");
  });

  it("3 题全对时判定为测试通过且正确率为 100%", () => {
    const steps = buildMockSteps([true, true, true]);
    const evalResult = performCandyFinalEvaluation({
      steps,
      challenges: sampleChallenges,
      totalCount: 3,
      baseUrl: "https://api.example.com",
      apiKey: "sk-12345678",
      model: "gpt-4o",
    });

    expect(evalResult.analysisResult?.passed).toBe(true);
    expect(evalResult.analysisResult?.correctCount).toBe(3);
    expect(evalResult.analysisResult?.accuracy).toBe(1);
  });

  it("3 题仅对 1 题或全错时判定为测试未通过 (passed = false)", () => {
    const steps = buildMockSteps([true, false, false]);
    const evalResult = performCandyFinalEvaluation({
      steps,
      challenges: sampleChallenges,
      totalCount: 3,
      baseUrl: "https://api.example.com",
      apiKey: "sk-12345678",
      model: "gpt-4o",
    });

    expect(evalResult.analysisResult?.passed).toBe(false);
    expect(evalResult.analysisResult?.correctCount).toBe(1);
    expect(evalResult.statusTitle).toContain("未通过");
  });
});

describe("useCandyTestStore 状态管理、换一换与历史记录", () => {
  beforeEach(() => {
    storage.clear();
    setActivePinia(createPinia());
  });

  it("初始化时默认生成连续 3 道糖果题并支持整组换一换与单题换一换", () => {
    const store = useCandyTestStore();
    expect(store.steps).toHaveLength(3);
    expect(store.currentChallenges).toHaveLength(3);
    expect(store.totalCount).toBe(3);

    const prevPrompt0 = store.steps[0].prompt;
    store.refreshSingleQuestion(0);
    expect(store.steps[0].state).toBe("pending");
    expect(store.steps[0].expectedAnswer).toBe(store.currentChallenges[0].expectedAnswer);
    expect(store.steps[0].prompt).toBe(store.currentChallenges[0].prompt);
    expect(typeof prevPrompt0).toBe("string");

    store.refreshQuestions();
    expect(store.steps).toHaveLength(3);
    expect(store.hasResult).toBe(false);
  });

  it("支持打开与关闭单题详情弹窗，方便复用 ProbeDetailModal 查看题目、标准答案与回复", () => {
    const store = useCandyTestStore();
    expect(store.isDetailModalOpen).toBe(false);

    store.openDetailModal(1);
    expect(store.isDetailModalOpen).toBe(true);
    expect(store.selectedDetailIndex).toBe(1);

    store.closeDetailModal();
    expect(store.isDetailModalOpen).toBe(false);
  });

  afterEach(() => vi.restoreAllMocks());

  const config = {
    baseUrl: "https://api.example.com", apiKey: "sk-test-candy-00000001",
    modelName: "gpt-6.3-astra", apiFormat: "chat_completions", reasoningEffort: "high",
  };
  const reply = (text: string, reasoning_tokens?: number) => ({
    text, reasoning_tokens, raw_status: 200, duration_ms: 320,
  });

  it.each(["candy", "badge", "dot_matrix"] as const)("先选 %s 模板，单题和三题独立请求并按题数记录结果", async template => {
    const store = useCandyTestStore();
    store.setTemplate(template);
    const send = vi.spyOn(api, "sendProbe");
    for (const count of [1, 3] as const) {
      store.setQuestionCount(count);
      expect(store.totalCount).toBe(count);
      expect(store.currentChallenges.every(ch => ch.template === template)).toBe(true);
      expect(new Set(store.currentChallenges.map(ch => ch.id)).size).toBe(count);
      const prompts = store.currentChallenges.map(ch => ch.prompt);
      expect(new Set(prompts).size).toBe(template === "candy" ? count : 1);
      if (template !== "candy") {
        store.refreshSingleQuestion(0);
        store.refreshQuestions();
        expect(store.steps.map(step => step.prompt)).toEqual(prompts);
      }
      send.mockClear();
      for (const ch of store.currentChallenges) {
        send.mockResolvedValueOnce(reply(String(ch.expectedAnswer), 210));
      }
      await store.startTest(config);
      expect(send.mock.calls.map(([options]) => options.prompt)).toEqual(prompts);
      expect(send.mock.calls.every(([opts]) => opts.includeReasoningTokens === (template === "dot_matrix"))).toBe(true);
      const expectedEffort = template === "dot_matrix" ? "medium" : config.reasoningEffort;
      expect(send.mock.calls.every(([opts]) => opts.reasoningEffort === expectedEffort)).toBe(true);
      expect(store.progressPercent).toBe(100);
      expect(store.completedCount).toBe(count);
      expect(store.candyHistoryList[0]).toMatchObject({
        template, passed: true, totalCount: count, correctCount: count, accuracy: 1,
        avgDurationMs: 320, totalDurationMs: count * 320,
        reasoningEffort: expectedEffort,
      });
      expect(store.candyHistoryList[0].apiKey).not.toEqual(config.apiKey);
      expect(store.candyHistoryList[0].diagnostics).toHaveLength(count);
    }
    expect(store.candyHistoryList).toHaveLength(2);
    store.applyHistoryItem(store.candyHistoryList[1]);
    expect(store.selectedTemplate).toBe(template);
    expect(store.totalCount).toBe(1);
    expect(store.steps).toHaveLength(1);
    store.openDetailModal(2);
    expect(store.selectedDetailIndex).toBe(0);
    store.setQuestionCount(3);
    expect(store.isDetailModalOpen).toBe(false);
    expect(store.currentCandyHistoryItem).toBeNull();
    expect(store.analysisResult).toBeNull();
  });

  it.each([
    ["gpt-6.3-astra", "high", "medium"],
    ["glm-5.3", "max", "low"],
    ["deepseek-v4", "high", "low"],
    ["mimo-v2.6-pro", "high", "none"],
  ] as const)("点阵测试针对 %s 强制锁定思考强度（原始 %s -> 实际 %s）且不污染原配置", async (modelName, rawEffort, expectedEffort) => {
    const store = useCandyTestStore();
    const configStore = useConfigStore();
    configStore.candyConfig.baseUrl = config.baseUrl;
    configStore.candyConfig.apiKey = config.apiKey;
    configStore.candyConfig.modelName = modelName;
    configStore.candyConfig.reasoningEffort = rawEffort;

    store.setTemplate("dot_matrix");
    store.setQuestionCount(1);
    const runConfig = { ...config, modelName, reasoningEffort: rawEffort };
    const send = vi.spyOn(api, "sendProbe")
      .mockResolvedValueOnce(reply("21", 100))
      .mockResolvedValueOnce(reply("21", 100))
      .mockResolvedValueOnce(reply("21", 100));

    await store.startTest(runConfig);
    expect(send.mock.calls[0][0].reasoningEffort).toBe(expectedEffort);
    expect(store.candyHistoryList[0].reasoningEffort).toBe(expectedEffort);
    expect(runConfig.reasoningEffort).toBe(rawEffort);
    expect(configStore.candyConfig.reasoningEffort).toBe(rawEffort);

    await store.retrySingleQuestion(0, runConfig);
    expect(send.mock.calls[1][0].reasoningEffort).toBe(expectedEffort);
    expect(store.candyHistoryList[0].reasoningEffort).toBe(expectedEffort);
    expect(configStore.candyConfig.reasoningEffort).toBe(rawEffort);

    await executeSingleCandy({
      index: 0,
      challenge: DOT_MATRIX_CHALLENGE,
      baseUrl: config.baseUrl,
      apiKey: config.apiKey,
      model: modelName,
      reasoningEffort: rawEffort,
      stream: true,
      timeoutSeconds: 60,
    });
    // 支持 medium 的模型始终强制使用 medium；不支持 medium 的模型直调时允许传入该模型支持的自定义档位
    const expectedDirectEffort = modelName === "gpt-6.3-astra" ? "medium" : rawEffort;
    expect(send.mock.calls[2][0].reasoningEffort).toBe(expectedDirectEffort);
  });

  it("点阵测试中不支持 medium 的模型允许自定义已支持档位并按自定义值发送和存档", async () => {
    const store = useCandyTestStore();
    const configStore = useConfigStore();
    configStore.candyConfig.baseUrl = config.baseUrl;
    configStore.candyConfig.apiKey = config.apiKey;
    configStore.candyConfig.modelName = "glm-5.3";
    configStore.candyConfig.reasoningEffort = "max";

    store.setTemplate("dot_matrix");
    store.setQuestionCount(1);
    store.setDotMatrixCustomEffort("high");

    const runConfig = { ...config, modelName: "glm-5.3", reasoningEffort: "max" };
    const send = vi.spyOn(api, "sendProbe")
      .mockResolvedValueOnce(reply("21", 100))
      .mockResolvedValueOnce(reply("21", 100))
      .mockResolvedValueOnce(reply("21", 100));

    await store.startTest(runConfig);
    expect(send.mock.calls[0][0].reasoningEffort).toBe("high");
    expect(store.candyHistoryList[0].reasoningEffort).toBe("high");
    expect(configStore.candyConfig.reasoningEffort).toBe("max");

    await store.retrySingleQuestion(0, runConfig);
    expect(send.mock.calls[1][0].reasoningEffort).toBe("high");

    // 传入 glm-5.3 不支持的档位（如 medium）时仍回退到更低档位 low
    store.setDotMatrixCustomEffort("medium");
    await store.startTest(runConfig);
    expect(send.mock.calls[2][0].reasoningEffort).toBe("low");
    expect(store.candyHistoryList[0].reasoningEffort).toBe("low");
  });

  it("逐题保留点阵用量、阈值与原始回答，重试和重载不覆盖历史", async () => {
    const store = useCandyTestStore();
    store.setTemplate("dot_matrix");
    const send = vi.spyOn(api, "sendProbe")
      .mockResolvedValueOnce(reply(" 21\n", 0))
      .mockResolvedValueOnce(reply("21", 211))
      .mockResolvedValueOnce(reply("21"))
      .mockResolvedValueOnce(reply("21", 210));
    await store.startTest(config);
    expect(send).toHaveBeenCalledTimes(3);
    expect(store.analysisResult).toMatchObject({ passed: null, correctCount: 1, accuracy: 0.5 });
    expect(store.statusAlert?.type).toBe("warning");
    const initial = store.candyHistoryList[0];
    expect(initial.diagnostics[0]).toMatchObject({ answer: " 21\n", reasoningTokens: 0, maxReasoningTokens: 210 });
    expect(initial.diagnostics[1].error).toContain("超过");
    expect(initial.diagnostics[2].isCorrect).toBeNull();
    expect(candySummary(initial, initial.modelName)).toContain("211 / 210 token");
    await store.retrySingleQuestion(2, config);
    expect(store.candyHistoryList).toHaveLength(2);
    expect(store.analysisResult).toMatchObject({ passed: true, correctCount: 2 });
    expect(store.statusAlert).toBeNull();
    expect(send).toHaveBeenCalledTimes(4);

    setActivePinia(createPinia());
    const restored = useCandyTestStore();
    expect(restored.candyHistoryList).toHaveLength(2);
    restored.applyHistoryItem(restored.candyHistoryList[1]);
    expect(restored.selectedTemplate).toBe("dot_matrix");
    expect(restored.analysisResult?.passed).toBeNull();
    expect(restored.steps.map(s => s.stateText)).toEqual(["通过", "用量超限", "无法判定"]);
    expect(restored.steps.map(s => s.reasoningTokens)).toEqual([0, 211, undefined]);
    expect(restored.statusAlert?.message).toContain("推理用量");
  });

  it.each([
    ["21", "21", true],
    ["最终答案：21", "22", false],
    ["21", "22", null],
  ] as const)("缺一题用量时用其余两题判断 %s 和 %s", async (first, second, expected) => {
    const store = useCandyTestStore();
    store.setTemplate("dot_matrix");
    vi.spyOn(api, "sendProbe")
      .mockResolvedValueOnce(reply(first, 210))
      .mockResolvedValueOnce(reply(second, 210))
      .mockResolvedValueOnce(reply("22"));
    await store.startTest(config);
    expect(store.analysisResult?.passed).toBe(expected);
    expect(store.steps[2].isCorrect).toBeNull();
  });

  it("单题缺少用量和请求失败都能存档，关闭历史后只保留当前结果", async () => {
    const store = useCandyTestStore();
    store.setTemplate("dot_matrix");
    store.setQuestionCount(1);
    useSettingsStore().setValue("requestRetryCount", "0");
    vi.spyOn(api, "sendProbe").mockResolvedValueOnce(reply("21"))
      .mockRejectedValueOnce(new Error("连接失败")).mockResolvedValueOnce(reply("21", 10));
    await store.startTest(config);
    expect(store.analysisResult).toMatchObject({ passed: null, accuracy: null });
    await store.startTest(config);
    expect(store.candyHistoryList).toHaveLength(2);
    expect(store.candyHistoryList[0].diagnostics[0]).toMatchObject({ isCorrect: null, error: "连接失败" });
    expect(store.steps[0].stateText).toBe("请求失败");
    useSettingsStore().setValue("historyEnabled", false);
    await store.startTest(config);
    expect(store.candyHistoryList).toHaveLength(2);
    expect(store.currentCandyHistoryItem?.passed).toBe(true);
  });

  it("运行期间锁定模板和题数，取消后迟到的响应不污染新题或产生记录", async () => {
    const store = useCandyTestStore();
    store.setQuestionCount(1);
    vi.spyOn(api, "sendProbe").mockResolvedValue(reply("21", 10));
    const run = store.startTest(config);
    store.setTemplate("badge");
    store.setQuestionCount(3);
    expect(store.selectedTemplate).toBe("candy");
    expect(store.totalCount).toBe(1);
    store.cancelTest();
    store.setTemplate("badge");
    await run;
    expect(store.selectedTemplate).toBe("badge");
    expect(store.steps[0].state).toBe("pending");
    expect(store.candyHistoryList).toHaveLength(0);
  });

  it("支持应用、删除与清空糖果测试历史记录", () => {
    const store = useCandyTestStore();
    const challenges = generateCandyChallengesSync(3);

    const mockHistoryItem: CandyHistoryItem = {
      id: "candy_hist_1",
      createdAt: Date.now(),
      configName: "测试配置",
      baseUrl: "https://api.example.com",
      apiKey: "sk-***",
      modelName: "deepseek-r1",
      reasoningEffort: "high",
      passed: true,
      correctCount: 2,
      totalCount: 3,
      accuracy: 2 / 3,
      avgDurationMs: 1500,
      totalDurationMs: 4500,
      diagnostics: challenges.map((ch, idx) => ({
        index: idx,
        prompt: ch.prompt,
        circleApple: ch.circleApple,
        circlePeach: ch.circlePeach,
        circleWatermelon: ch.circleWatermelon,
        starApple: ch.starApple,
        starPeach: ch.starPeach,
        starWatermelon: ch.starWatermelon,
        expectedAnswer: ch.expectedAnswer,
        optimalCircle: ch.optimalCircle,
        optimalStar: ch.optimalStar,
        modelAnswer: idx < 2 ? ch.expectedAnswer : 29,
        isCorrect: idx < 2,
        answer: `推理过程【答案：${idx < 2 ? ch.expectedAnswer : 29}】`,
        durationMs: 1500,
      })),
    };

    store.candyHistoryList = [mockHistoryItem];
    store.setTemplate("badge");
    store.setQuestionCount(1);
    store.applyHistoryItem(mockHistoryItem);

    expect(store.selectedTemplate).toBe("candy");
    expect(store.totalCount).toBe(3);
    expect(store.hasResult).toBe(true);
    expect(store.analysisResult?.passed).toBe(true);
    expect(store.analysisResult?.correctCount).toBe(2);
    expect(store.testedModel).toBe("deepseek-r1");
    expect(store.steps[0].state).toBe("done");
    expect(store.steps[2].state).toBe("error");

    store.deleteCandyHistoryItem("candy_hist_1");
    expect(store.candyHistoryList).toHaveLength(0);
  });

  it("在 configStore 中切换到 candy 模式时正确继承或隔离配置", () => {
    const configStore = useConfigStore();
    const candyStore = useCandyTestStore();

    configStore.probeConfig.baseUrl = "https://api.candy-test.com";
    configStore.probeConfig.apiKey = "sk-candy-key";
    configStore.probeConfig.modelName = "o3-mini";
    configStore.probeConfig.reasoningEffort = "high";

    configStore.setActiveMode("candy");
    expect(configStore.activeMode).toBe("candy");
    expect(configStore.candyConfig.baseUrl).toBe("https://api.candy-test.com");
    expect(configStore.candyConfig.modelName).toBe("o3-mini");

    // 当糖果测试正在运行时，从其他模式切回 candy 不会覆盖正在运行的配置
    candyStore.isRunning = true;
    configStore.setActiveMode("pelican");
    configStore.pelicanConfig.modelName = "other-model";
    configStore.setActiveMode("candy");
    expect(configStore.candyConfig.modelName).toBe("o3-mini");
  });
});
