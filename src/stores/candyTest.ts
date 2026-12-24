import { defineStore } from "pinia";
import { computed, ref } from "vue";
import {
  fetchCandyChallenges,
  fetchSingleCandyChallenge,
  generateCandyChallengesSync,
  generateSingleCandyChallengeSync,
} from "../utils/candyChallenge";
import type {
  CandyAnalysisResult,
  CandyChallenge,
  CandyHistoryItem,
  CandyTemplate,
  ClientConfig,
  ProbeStepItem,
  StatusAlertInfo,
} from "../types";
import { useConfigStore } from "./config";
import { useSettingsStore } from "./settings";
import {
  clearCandyHistoryStorage,
  createCandyHistoryRecord,
  loadInitialCandyHistory,
  persistCandyHistory,
} from "../utils/candyHistory";
import { executeSingleCandy } from "../services/candyRunner";
import { isTauriApp } from "../services/api";
import {
  candyPassRule,
  candyStatusAlert,
  candyStatusDesc,
  candyStepFromDiagnostic,
  candyVerdict,
  createCancelledCandySteps,
  createFailedCandyStep,
  createInitialCandySteps,
  formatCandyStepResult,
  performCandyFinalEvaluation,
} from "../utils/candyEvaluation";
import { computeProgress, computeRunningStatusDesc } from "../utils/probeEvaluation";
import { importHistoryItems } from "../utils/historyImport";
import {
  CANDY_TEMPLATES,
  DOT_MATRIX_LIMIT,
  resolveDotMatrixReasoningEffort,
} from "../data/candyTemplates";
import { useToast } from "../composables/useToast";

function createChallenges(template: CandyTemplate, count: number): CandyChallenge[] {
  if (template === "candy") {
    return generateCandyChallengesSync(count).map(ch => ({ ...ch, template }));
  }
  const fixed = CANDY_TEMPLATES[template].challenge;
  return Array.from({ length: count }, (_, index) => ({ ...fixed, id: `${template}-${index + 1}` }));
}

type ResolvedCandyOptions = {
  baseUrl: string;
  apiKey: string;
  model: string;
  apiFormat?: string;
  reasoningEffort?: string;
  isStream: boolean;
  timeoutSeconds: number;
};

export const useCandyTestStore = defineStore("candyTest", () => {
  const isRunning = ref(false);
  const hasStarted = ref(false);
  const hasResult = ref(false);
  const progressPercent = ref(0);
  const completedCount = ref(0);
  const currentChallenges = ref<CandyChallenge[]>(createChallenges("candy", 3));
  const selectedTemplate = computed(() => currentChallenges.value[0].template ?? "candy");
  const totalCount = computed(() => currentChallenges.value.length);
  const dotMatrixCustomEffort = ref<string | undefined>(undefined);

  function setDotMatrixCustomEffort(effort?: string): void {
    dotMatrixCustomEffort.value = effort;
  }
  const introDesc = computed(() => {
    const rule = candyPassRule(totalCount.value);
    if (selectedTemplate.value === "candy") return `随机生成 ${totalCount.value} 道糖果题 · ${rule}`;
    const mode = totalCount.value === 1 ? "固定题" : "同一题独立测试 3 次";
    if (selectedTemplate.value === "dot_matrix") {
      return `${mode} · 仅接受 21，推理用量 ≤ ${DOT_MATRIX_LIMIT} token（GPT-6.3-Astra）`;
    }
    return `${mode} · ${rule}`;
  });
  const statusTitle = ref("糖果测试题目");
  const statusDesc = ref(introDesc.value);
  const statusAlert = ref<StatusAlertInfo | null>(null);
  const analysisResult = ref<CandyAnalysisResult | null>(null);
  const currentCandyHistoryItem = ref<CandyHistoryItem | null>(null);
  const candyHistoryList = ref<CandyHistoryItem[]>(loadInitialCandyHistory());
  const testedModel = ref("");

  const isDetailModalOpen = ref(false);
  const selectedDetailIndex = ref(0);

  function openDetailModal(index: number = 0): void {
    selectedDetailIndex.value = Math.max(0, Math.min(totalCount.value - 1, index));
    isDetailModalOpen.value = true;
  }

  function closeDetailModal(): void {
    isDetailModalOpen.value = false;
  }

  function addCandyHistoryItem(
    item: Omit<CandyHistoryItem, "id" | "createdAt">
  ): CandyHistoryItem {
    const newItem = createCandyHistoryRecord(item);
    const updated = useSettingsStore().appendHistoryEntry(candyHistoryList.value, newItem, persistCandyHistory);
    if (updated) candyHistoryList.value = updated;
    currentCandyHistoryItem.value = newItem;
    return newItem;
  }

  function deleteCandyHistoryItem(id: string): void {
    const updated = candyHistoryList.value.filter((item) => item.id !== id);
    candyHistoryList.value = updated;
    persistCandyHistory(updated);
  }

  function clearCandyHistory(): void {
    candyHistoryList.value = [];
    clearCandyHistoryStorage();
  }

  function importCandyHistory(items: CandyHistoryItem[], mode: "merge" | "overwrite") {
    const { next, added, skipped } = importHistoryItems(candyHistoryList.value, items, mode, persistCandyHistory);
    candyHistoryList.value = next;
    return { added, skipped };
  }

  let sessionId = 0;
  const stepAbortControllers = new Map<number, AbortController>();
  const stepTickets = new Map<number, number>();
  let lastUsedConfig: Partial<ClientConfig> | null = null;
  let lastUsedConfigName: string | undefined = undefined;

  const steps = ref<ProbeStepItem[]>(createInitialCandySteps(currentChallenges.value));

  function applyHistoryItem(item: CandyHistoryItem): void {
    if (isRunning.value || ![1, 3].includes(item.diagnostics.length)) return;
    sessionId++;
    closeDetailModal();
    selectedDetailIndex.value = 0;
    lastUsedConfig = null;
    lastUsedConfigName = undefined;
    currentChallenges.value = item.diagnostics.map((d, idx) => ({
      id: `candy-hist-${item.id}-${idx + 1}`,
      template: d.template ?? item.template ?? "candy",
      circleApple: d.circleApple,
      circlePeach: d.circlePeach,
      circleWatermelon: d.circleWatermelon,
      starApple: d.starApple,
      starPeach: d.starPeach,
      starWatermelon: d.starWatermelon,
      expectedAnswer: d.expectedAnswer,
      optimalCircle: d.optimalCircle,
      optimalStar: d.optimalStar,
      maxReasoningTokens: d.maxReasoningTokens,
      prompt: d.prompt,
    }));
    steps.value = item.diagnostics.map(candyStepFromDiagnostic);
    analysisResult.value = item;
    hasResult.value = true;
    hasStarted.value = true;
    progressPercent.value = 100;
    completedCount.value = totalCount.value;
    statusTitle.value = `${item.modelName} ${candyVerdict(item.passed)}`.trim();
    statusDesc.value = candyStatusDesc(item);
    statusAlert.value = candyStatusAlert(steps.value);
    currentCandyHistoryItem.value = item;
    testedModel.value = item.modelName;
  }

  function updateProgressState(): void {
    const progress = computeProgress(steps.value, totalCount.value);
    completedCount.value = progress.completedCount;
    progressPercent.value = progress.progressPercent;
  }

  function updateRunningStatusDesc(): void {
    const desc = computeRunningStatusDesc(steps.value, totalCount.value);
    if (desc) {
      statusDesc.value = desc;
    }
  }

  function updateStatusAlert(): void {
    statusAlert.value = candyStatusAlert(steps.value);
  }

  async function initCandyChallenges(): Promise<void> {
    if (isRunning.value || hasStarted.value || !isTauriApp() || selectedTemplate.value !== "candy") return;
    const snapSession = sessionId;
    const random = await fetchCandyChallenges(totalCount.value);
    if (isRunning.value || hasStarted.value || sessionId !== snapSession || random.length !== totalCount.value) return;
    currentChallenges.value = random.map(ch => ({ ...ch, template: "candy" }));
    steps.value = createInitialCandySteps(currentChallenges.value);
  }

  function setTemplate(template: CandyTemplate): void {
    if (isRunning.value || selectedTemplate.value === template) return;
    resetTest(template, totalCount.value);
  }

  function setQuestionCount(count: 1 | 3): void {
    if (isRunning.value || totalCount.value === count) return;
    resetTest(selectedTemplate.value, count);
  }

  function refreshQuestions(): void {
    if (!isRunning.value && selectedTemplate.value === "candy") resetTest();
  }

  function refreshSingleQuestion(index: number): void {
    if (isRunning.value || currentChallenges.value[index]?.template !== "candy") return;
    const snapSession = ++sessionId;
    const otherAnswers = currentChallenges.value.filter((_, i) => i !== index).map(c => c.expectedAnswer);
    function applySingle(ch: CandyChallenge): void {
      currentChallenges.value[index] = { ...ch, template: "candy" };
      steps.value[index] = { ...createInitialCandySteps([ch])[0], id: index };
    }
    applySingle(generateSingleCandyChallengeSync(index, otherAnswers));
    hasResult.value = false;
    analysisResult.value = null;
    currentCandyHistoryItem.value = null;
    statusTitle.value = "糖果测试题目";
    statusDesc.value = introDesc.value;
    updateProgressState();
    updateStatusAlert();
    if (isTauriApp()) {
      void fetchSingleCandyChallenge(index, otherAnswers).then(ch => {
        if (!isRunning.value && sessionId === snapSession && steps.value[index]?.state === "pending") {
          applySingle(ch);
        }
      });
    }
  }

  function cancelTest(): void {
    if (!isRunning.value) return;
    sessionId += 1;
    for (const ctrl of stepAbortControllers.values()) {
      ctrl.abort();
    }
    stepAbortControllers.clear();
    stepTickets.clear();
    isRunning.value = false;

    steps.value = createCancelledCandySteps(steps.value);
    statusTitle.value = "测试已取消";
    statusDesc.value = "糖果测试已中断，再次点击开始按钮重新测试";
  }

  function resetTest(template = selectedTemplate.value, count = totalCount.value): void {
    sessionId += 1;
    for (const ctrl of stepAbortControllers.values()) {
      ctrl.abort();
    }
    stepAbortControllers.clear();
    stepTickets.clear();
    isRunning.value = false;
    hasStarted.value = false;
    hasResult.value = false;
    testedModel.value = "";
    progressPercent.value = 0;
    completedCount.value = 0;
    statusTitle.value = "糖果测试题目";
    closeDetailModal();
    selectedDetailIndex.value = 0;
    statusAlert.value = null;
    analysisResult.value = null;
    currentCandyHistoryItem.value = null;
    lastUsedConfig = null;
    lastUsedConfigName = undefined;
    currentChallenges.value = createChallenges(template, count);
    steps.value = createInitialCandySteps(currentChallenges.value);
    statusDesc.value = introDesc.value;
    void initCandyChallenges();
  }

  function finalizeTestEvaluation(params: {
    baseUrl: string;
    apiKey: string;
    model: string;
    reasoningEffort?: string;
    configName?: string;
    sessionId: number;
  }): void {
    const {
      baseUrl,
      apiKey,
      model,
      reasoningEffort,
      configName,
      sessionId: evalSessionId,
    } = params;
    if (evalSessionId !== sessionId || !isRunning.value) return;
    if (steps.value.some(s => s.state === "pending" || s.state === "cancelled")) {
      isRunning.value = false;
      statusTitle.value = "测试未完成";
      statusDesc.value = "请开始测试以完成全部题目";
      return;
    }

    const evalResult = performCandyFinalEvaluation({
      steps: steps.value,
      challenges: currentChallenges.value,
      totalCount: totalCount.value,
      baseUrl,
      apiKey,
      model,
      reasoningEffort,
      configName,
    });

    statusTitle.value = evalResult.statusTitle;
    statusDesc.value = evalResult.statusDesc;
    statusAlert.value = evalResult.statusAlert;
    analysisResult.value = evalResult.analysisResult;

    addCandyHistoryItem(evalResult.historyItemPayload);

    isRunning.value = false;
    hasResult.value = true;
  }

  function resolveCandyOptions(
    config?: Partial<ClientConfig>,
    template: CandyTemplate = selectedTemplate.value
  ): ResolvedCandyOptions | null {
    const configStore = useConfigStore();
    const candyConfig = configStore.candyConfig;
    const baseUrl = (
      config?.baseUrl ||
      candyConfig.baseUrl ||
      lastUsedConfig?.baseUrl ||
      ""
    ).trim();
    const apiKey = (
      config?.apiKey ||
      candyConfig.apiKey ||
      lastUsedConfig?.apiKey ||
      ""
    ).trim();
    const model = (
      config?.modelName ||
      candyConfig.modelName ||
      testedModel.value ||
      lastUsedConfig?.modelName ||
      ""
    ).trim();
    const apiFormat =
      config?.apiFormat ?? candyConfig.apiFormat ?? lastUsedConfig?.apiFormat;
    const rawReasoningEffort =
      config?.reasoningEffort ??
      candyConfig.reasoningEffort ??
      lastUsedConfig?.reasoningEffort;
    const reasoningEffort =
      template === "dot_matrix"
        ? resolveDotMatrixReasoningEffort(model, dotMatrixCustomEffort.value)
        : rawReasoningEffort;
    const isStream =
      (config?.stream ?? candyConfig.stream ?? lastUsedConfig?.stream) !== false;
    const timeoutSeconds = useSettingsStore().resolveRequestTimeout(isStream);

    if (!baseUrl || !apiKey) {
      useToast().showToast({ type: "warning", title: "请填写 Base URL 和 API Key！" });
      return null;
    }
    if (!model) {
      useToast().showToast({ type: "warning", title: "请填写或选择测试模型 ID！" });
      return null;
    }

    return {
      baseUrl,
      apiKey,
      model,
      apiFormat,
      reasoningEffort,
      isStream,
      timeoutSeconds,
    };
  }

  function getResolvedConfigName(configName?: string): string | undefined {
    const configStore = useConfigStore();
    return (
      configName?.trim() ||
      configStore.matchedConfigItem?.name ||
      (configStore.isCurrentConfigSaved ? configStore.activeConfigName : undefined) ||
      lastUsedConfigName
    );
  }

  async function runStepExecution(
    index: number,
    challenge: CandyChallenge,
    options: ResolvedCandyOptions,
    ticket: number,
    currentSessionId: number,
    isRetry = false
  ): Promise<void> {
    const stepCtrl = new AbortController();
    stepAbortControllers.set(index, stepCtrl);

    try {
      const res = await executeSingleCandy({
        index,
        challenge,
        baseUrl: options.baseUrl,
        apiKey: options.apiKey,
        model: options.model,
        apiFormat: options.apiFormat,
        reasoningEffort: options.reasoningEffort,
        stream: options.isStream,
        timeoutSeconds: options.timeoutSeconds,
        retryCount: useSettingsStore().requestRetryCount,
        signal: stepCtrl.signal,
        onStreamProgress: (partialText) => {
          if (sessionId !== currentSessionId || stepTickets.get(index) !== ticket) return;
          if (steps.value[index]?.state === "working") {
            steps.value[index].answer = partialText;
            steps.value[index].stateText = "思考输出中";
          }
        },
        isCancelled: () =>
          sessionId !== currentSessionId || stepTickets.get(index) !== ticket,
      });

      if (sessionId !== currentSessionId || stepTickets.get(index) !== ticket) return;

      if (res) {
        steps.value[index] = formatCandyStepResult(index, challenge, res);
      } else if (steps.value[index].state === "working") {
        steps.value[index] = createFailedCandyStep(
          index,
          challenge,
          isRetry ? "重试中断或未获取到结果" : "请求中断或未获取到结果",
          isRetry ? "重试失败" : "请求失败"
        );
      }
    } finally {
      if (stepAbortControllers.get(index) === stepCtrl) {
        stepAbortControllers.delete(index);
      }
    }
  }

  async function startTest(config: ClientConfig, configName?: string): Promise<void> {
    const options = resolveCandyOptions(config, selectedTemplate.value);
    if (!options) return;

    sessionId += 1;
    const currentSessionId = sessionId;

    for (const ctrl of stepAbortControllers.values()) {
      ctrl.abort();
    }
    stepAbortControllers.clear();
    stepTickets.clear();

    lastUsedConfig = { ...config };
    lastUsedConfigName = configName;

    hasStarted.value = true;
    hasResult.value = false;
    isRunning.value = true;
    testedModel.value = options.model;
    progressPercent.value = 0;
    completedCount.value = 0;
    statusTitle.value = "测试进行中";
    statusDesc.value = `已发起 ${totalCount.value} 题测试请求...`;
    currentCandyHistoryItem.value = null;
    statusAlert.value = null;
    analysisResult.value = null;

    const challenges = currentChallenges.value;
    steps.value = createInitialCandySteps(challenges).map(step => ({
      ...step, state: "working", stateText: "请求中",
    }));

    const tasks = challenges.map(async (challenge, i) => {
      const ticket = 1;
      stepTickets.set(i, ticket);

      await runStepExecution(i, challenge, options, ticket, currentSessionId, false);

      if (sessionId === currentSessionId && stepTickets.get(i) === ticket) {
        updateProgressState();
        if (steps.value.some((s) => s.state === "working")) {
          statusDesc.value = `已完成 ${completedCount.value}/${totalCount.value} 题，正在等待剩余响应...`;
          updateStatusAlert();
        }
      }
    });

    await Promise.all(tasks);
    if (sessionId !== currentSessionId) return;

    if (!steps.value.some((s) => s.state === "working")) {
      finalizeTestEvaluation({
        ...options,
        configName: getResolvedConfigName(configName),
        sessionId: currentSessionId,
      });
    }
  }

  async function retrySingleQuestion(
    index: number,
    config?: ClientConfig,
    configName?: string
  ): Promise<void> {
    if (index < 0 || index >= totalCount.value) return;
    if (steps.value[index]?.state === "working") return;

    const challenge = currentChallenges.value[index];
    const options = resolveCandyOptions(config, challenge.template ?? selectedTemplate.value);
    if (!options) return;

    stepAbortControllers.get(index)?.abort();
    const ticket = (stepTickets.get(index) || 0) + 1;
    stepTickets.set(index, ticket);
    const currentSessionId = sessionId;

    const rawReasoningEffort =
      config?.reasoningEffort ??
      useConfigStore().candyConfig.reasoningEffort ??
      lastUsedConfig?.reasoningEffort;
    lastUsedConfig = {
      baseUrl: options.baseUrl,
      apiKey: options.apiKey,
      modelName: options.model,
      apiFormat: options.apiFormat,
      reasoningEffort: rawReasoningEffort,
      stream: options.isStream,
    };
    if (configName) lastUsedConfigName = configName;

    hasStarted.value = true;
    isRunning.value = true;
    testedModel.value = options.model;

    hasResult.value = false;
    analysisResult.value = null;
    currentCandyHistoryItem.value = null;
    steps.value[index] = {
      ...createInitialCandySteps([challenge])[0],
      id: index,
      state: "working",
      stateText: "重试中",
    };

    updateProgressState();
    statusTitle.value = "测试进行中";
    updateRunningStatusDesc();
    updateStatusAlert();

    await runStepExecution(index, challenge, options, ticket, currentSessionId, true);

    if (sessionId !== currentSessionId || stepTickets.get(index) !== ticket) {
      return;
    }

    updateProgressState();

    if (steps.value.some((s) => s.state === "working")) {
      updateRunningStatusDesc();
      updateStatusAlert();
    } else {
      finalizeTestEvaluation({
        ...options,
        configName: getResolvedConfigName(configName),
        sessionId: currentSessionId,
      });
    }
  }

  return {
    isRunning,
    hasStarted,
    hasResult,
    progressPercent,
    completedCount,
    totalCount,
    selectedTemplate,
    dotMatrixCustomEffort,
    setDotMatrixCustomEffort,
    setQuestionCount,
    setTemplate,
    statusTitle,
    statusDesc,
    steps,
    currentChallenges,
    statusAlert,
    analysisResult,
    currentCandyHistoryItem,
    candyHistoryList,
    testedModel,
    isDetailModalOpen,
    selectedDetailIndex,
    openDetailModal,
    closeDetailModal,
    initCandyChallenges,
    startTest,
    cancelTest,
    resetTest,
    refreshQuestions,
    refreshSingleQuestion,
    retrySingleQuestion,
    deleteCandyHistoryItem,
    clearCandyHistory,
    importCandyHistory,
    applyHistoryItem,
  };
});

