import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createPinia, setActivePinia } from "pinia";
import * as Vue from "vue";
import { compileScript, parse } from "@vue/compiler-sfc";
import { ModuleKind, ScriptTarget, transpileModule } from "typescript";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import * as clipboardComposable from "../../composables/useClipboard";
import * as toastComposable from "../../composables/useToast";
import * as pelicanFormatters from "../../utils/pelicanFormatters";
import * as connectionMetrics from "../../utils/connectionMetrics";
import * as probeEvaluation from "../../utils/probeEvaluation";
import { useToastStore } from "../../stores/toast";
import type { PelicanHistoryItem, ProbeHistoryItem } from "../../types";

const componentPath = fileURLToPath(new URL("./HistoryDetailPopover.vue", import.meta.url));
const descriptor = parse(readFileSync(componentPath, "utf8"), { filename: componentPath }).descriptor;
const compiled = compileScript(descriptor, { id: "history-detail-popover-test", inlineTemplate: true });
const output = transpileModule(compiled.content, {
  compilerOptions: { module: ModuleKind.CommonJS, target: ScriptTarget.ES2022 },
}).outputText;
const componentModule = { exports: {} as { default: Vue.Component } };
const dependencies: Record<string, unknown> = {
  vue: Vue,
  "../../composables/useClipboard": clipboardComposable,
  "../../composables/useToast": toastComposable,
  "../../utils/pelicanFormatters": pelicanFormatters,
  "../../utils/connectionMetrics": connectionMetrics,
  "../../utils/probeEvaluation": probeEvaluation,
};
new Function("require", "module", "exports", output)(
  (name: string) => dependencies[name],
  componentModule,
  componentModule.exports
);
const HistoryDetailPopover = componentModule.exports.default;

type TestEvent = {
  target: TestElement;
  currentTarget?: TestElement;
  defaultPrevented: boolean;
  propagationStopped: boolean;
  preventDefault(): void;
  stopPropagation(): void;
};

class TestElement {
  readonly __v_skip = true;
  children: TestElement[] = [];
  parent: TestElement | null = null;
  props: Record<string, unknown> = {};
  text = "";

  constructor(readonly tag: string) {}

  findClass(className: string): TestElement | null {
    const classStr = String(this.props.class ?? "");
    if (classStr.split(/\s+/).includes(className)) return this;
    for (const child of this.children) {
      const found = child.findClass(className);
      if (found) return found;
    }
    return null;
  }

  getTextContent(): string {
    return this.text + this.children.map((child) => child.getTextContent()).join("");
  }
}

function makeEvent(target: TestElement): TestEvent {
  return {
    target,
    currentTarget: target,
    defaultPrevented: false,
    propagationStopped: false,
    preventDefault() {
      this.defaultPrevented = true;
    },
    stopPropagation() {
      this.propagationStopped = true;
    },
  };
}

function createPelicanItem(overrides: Partial<PelicanHistoryItem> = {}): PelicanHistoryItem {
  return {
    id: "pelican-1",
    createdAt: 1700000000000,
    baseUrl: "https://api.example.com/v1",
    apiKey: "sk-***1234",
    modelName: "claude-sonnet",
    reasoningEffort: "medium",
    contentType: "svg",
    content: "<svg></svg>",
    prompt: "Generate an SVG of a pelican riding a bicycle.\nInclude fine details and shadows.",
    ...overrides,
  };
}

function createProbeItem(): ProbeHistoryItem {
  return {
    id: "probe-1",
    createdAt: 1700000000000,
    baseUrl: "https://api.example.com/v1",
    apiKey: "sk-***1234",
    modelName: "gpt-4o",
    reasoningEffort: "low",
    prediction: "gpt-4o",
    predictionName: "GPT-4o",
    probability: 0.95,
    familyPredictionName: "OpenAI",
    familyProbability: 0.98,
    usedOutputs: 3,
    candidates: [],
  };
}

let app: Vue.App | undefined;
let root: TestElement;
let toastStore: ReturnType<typeof useToastStore>;
let writeTextMock: ReturnType<typeof vi.fn>;

function mountPopover(initialItem: PelicanHistoryItem | ProbeHistoryItem) {
  const itemRef = Vue.ref(initialItem);
  const renderer = Vue.createRenderer<TestElement, TestElement>({
    createElement: (tag) => new TestElement(tag),
    createText: (text) => {
      const node = new TestElement("#text");
      node.text = text;
      return node;
    },
    createComment: () => new TestElement("#comment"),
    setText: (node, text) => {
      node.text = text;
    },
    setElementText: (node, text) => {
      node.children = [];
      node.text = text;
    },
    patchProp: (node, key, _previous, value) => {
      node.props[key] = value;
    },
    insert: (node, parent, anchor = null) => {
      if (node.parent) {
        node.parent.children.splice(node.parent.children.indexOf(node), 1);
      }
      const index = anchor ? parent.children.indexOf(anchor) : -1;
      parent.children.splice(index < 0 ? parent.children.length : index, 0, node);
      node.parent = parent;
    },
    remove: (node) => {
      if (node.parent) {
        node.parent.children.splice(node.parent.children.indexOf(node), 1);
      }
      node.parent = null;
    },
    parentNode: (node) => node.parent,
    nextSibling: (node) => node.parent?.children[node.parent.children.indexOf(node) + 1] ?? null,
  });

  root = new TestElement("main");
  app = renderer.createApp(
    Vue.defineComponent(() => () => Vue.h(HistoryDetailPopover, { item: itemRef.value }))
  );
  app.mount(root);
  return { itemRef };
}

async function flushMicrotasks(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
  await Vue.nextTick();
}

describe("历史详情浮层提示词点击复制", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    setActivePinia(createPinia());
    toastStore = useToastStore();
    writeTextMock = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", {
      clipboard: {
        writeText: writeTextMock,
      },
    });
    vi.stubGlobal("window", {
      setTimeout: globalThis.setTimeout.bind(globalThis),
      clearTimeout: globalThis.clearTimeout.bind(globalThis),
    });
  });

  afterEach(() => {
    app?.unmount();
    app = undefined;
    toastStore.$dispose();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("点击提示词按钮后复制完整原始文本、弹出成功提示并在 2 秒后恢复状态", async () => {
    const fullPrompt = "Draw a pelican riding a bicycle with intricate spokes.\nLine 2: sunset sky.";
    mountPopover(createPelicanItem({ prompt: fullPrompt }));

    const copyBtn = root.findClass("copyable-value");
    expect(copyBtn).not.toBeNull();
    expect(copyBtn!.tag).toBe("button");

    const clickEvent = makeEvent(copyBtn!);
    await (copyBtn!.props.onClick as (e: TestEvent) => Promise<void> | void)(clickEvent);
    await flushMicrotasks();

    expect(clickEvent.propagationStopped).toBe(true);
    expect(writeTextMock).toHaveBeenCalledTimes(1);
    expect(writeTextMock).toHaveBeenCalledWith(fullPrompt);
    expect(toastStore.toastState.isOpen).toBe(true);
    expect(toastStore.toastState.type).toBe("success");
    expect(toastStore.toastState.title).toBe("已复制提示词");
    expect(String(copyBtn!.props.class)).toContain("is-copied");

    vi.advanceTimersByTime(2000);
    await Vue.nextTick();
    expect(String(copyBtn!.props.class)).not.toContain("is-copied");
  });

  it("mousedown 阻止默认行为以避免非固定浮层因 focus-within 粘滞", () => {
    mountPopover(createPelicanItem());
    const copyBtn = root.findClass("copyable-value")!;
    const mousedownEvent = makeEvent(copyBtn);
    (copyBtn.props.onMousedown as (e: TestEvent) => void)(mousedownEvent);

    expect(mousedownEvent.defaultPrevented).toBe(true);
  });

  it("剪贴板写入失败时弹出错误提示且不标记已复制", async () => {
    writeTextMock.mockRejectedValueOnce(new Error("Permission denied"));
    const consoleWarnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    mountPopover(createPelicanItem());

    const copyBtn = root.findClass("copyable-value")!;
    await (copyBtn.props.onClick as (e: TestEvent) => Promise<void> | void)(makeEvent(copyBtn));
    await flushMicrotasks();

    expect(toastStore.toastState.isOpen).toBe(true);
    expect(toastStore.toastState.type).toBe("error");
    expect(toastStore.toastState.title).toBe("复制失败");
    expect(String(copyBtn.props.class)).not.toContain("is-copied");

    consoleWarnSpy.mockRestore();
  });

  it("空白提示词或非鹈鹕记录不渲染可复制提示词按钮", () => {
    const { itemRef } = mountPopover(createPelicanItem({ prompt: "   " }));
    expect(root.findClass("copyable-value")).toBeNull();

    itemRef.value = createProbeItem();
    return Vue.nextTick().then(() => {
      expect(root.findClass("copyable-value")).toBeNull();
    });
  });

  it("切换不同提示词记录时立即重置已复制状态", async () => {
    const { itemRef } = mountPopover(createPelicanItem({ id: "p-1", prompt: "Prompt A" }));
    const copyBtn = root.findClass("copyable-value")!;

    await (copyBtn.props.onClick as (e: TestEvent) => Promise<void> | void)(makeEvent(copyBtn));
    await flushMicrotasks();
    expect(String(copyBtn.props.class)).toContain("is-copied");

    itemRef.value = createPelicanItem({ id: "p-2", prompt: "Prompt B" });
    await Vue.nextTick();
    expect(String(root.findClass("copyable-value")!.props.class)).not.toContain("is-copied");
  });
});

describe("历史详情浮层探测记录 v6 开放集展示", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    toastStore = useToastStore();
  });

  afterEach(() => {
    app?.unmount();
    app = undefined;
    toastStore.$dispose();
  });

  it("旧版无 decision 历史记录保持闭集判定模型展示", () => {
    mountPopover(createProbeItem());
    const text = root.getTextContent();

    expect(text).toContain("判定模型");
    expect(text).toContain("GPT-4o (95.0%)");
    expect(text).toContain("模型家族");
    expect(root.findClass("winner-highlight")).not.toBeNull();
    expect(root.findClass("rejected-highlight")).toBeNull();
  });

  it("v6 拒判记录展示暂不归因、库内首选与未知来源且隐藏家族", () => {
    const rejectedProbe: ProbeHistoryItem = {
      ...createProbeItem(),
      prediction: "gpt-6.3-astra",
      predictionName: "GPT-6.3 Astra",
      probability: 0.41,
      familyPredictionName: "GPT",
      fullAnalysis: {
        prediction: "gpt-6.3-astra",
        prediction_name: "GPT-6.3 Astra",
        probability: 0.41,
        used_outputs: 3,
        results: [
          {
            model: "gpt-6.3-astra",
            display_name: "GPT-6.3 Astra",
            probability: 0.41,
            profile_similarity: 0.8,
            score: 1.1,
            family: "gpt",
            family_name: "GPT",
          },
        ],
        diagnostics: [],
        calibration: { queries: "3", beta: 1, cv_accuracy: null },
        family_prediction: "gpt",
        family_prediction_name: "GPT",
        family_probability: 0.65,
        family_probabilities: [],
        method: "Absolute-Dominance v6",
        decision: "reject",
        accepted_model: null,
        accepted_model_name: "拒绝归因（未达显著优势阈值）",
        reject_reason_zh: "首选概率约为 41.0%，未达到 46%",
        unknown_probability: 0.35,
        known_total_probability: 0.65,
      },
    };
    mountPopover(rejectedProbe);
    const text = root.getTextContent();

    expect(text).toContain("归因结论");
    expect(text).toContain("暂不归因");
    expect(text).toContain("库内首选");
    expect(text).toContain("GPT-6.3 Astra (41.0%)");
    expect(text).toContain("未知来源");
    expect(text).toContain("35.0%");
    expect(text).not.toContain("模型家族");
    expect(root.findClass("rejected-highlight")).not.toBeNull();
    expect(root.findClass("winner-highlight")).toBeNull();
  });

  it("v6 采纳记录展示归因结论、未知来源概率与模型家族", () => {
    const acceptedProbe: ProbeHistoryItem = {
      ...createProbeItem(),
      prediction: "gpt-6.3-astra",
      predictionName: "GPT-6.3 Astra",
      probability: 0.72,
      familyPredictionName: "GPT",
      fullAnalysis: {
        prediction: "gpt-6.3-astra",
        prediction_name: "GPT-6.3 Astra",
        probability: 0.72,
        used_outputs: 3,
        results: [
          {
            model: "gpt-6.3-astra",
            display_name: "GPT-6.3 Astra",
            probability: 0.72,
            profile_similarity: 0.88,
            score: 1.9,
            family: "gpt",
            family_name: "GPT",
          },
        ],
        diagnostics: [],
        calibration: { queries: "3", beta: 1, cv_accuracy: null },
        family_prediction: "gpt",
        family_prediction_name: "GPT",
        family_probability: 0.84,
        family_probabilities: [],
        method: "Absolute-Dominance v6",
        decision: "accept",
        accepted_model: "gpt-6.3-astra",
        accepted_model_name: "GPT-6.3 Astra",
        unknown_probability: 0.16,
        known_total_probability: 0.84,
      },
    };
    mountPopover(acceptedProbe);
    const text = root.getTextContent();

    expect(text).toContain("归因结论");
    expect(text).toContain("GPT-6.3 Astra (72.0%)");
    expect(text).toContain("未知来源");
    expect(text).toContain("16.0%");
    expect(text).toContain("模型家族");
    expect(root.findClass("winner-highlight")).not.toBeNull();
    expect(root.findClass("rejected-highlight")).toBeNull();
  });
});
