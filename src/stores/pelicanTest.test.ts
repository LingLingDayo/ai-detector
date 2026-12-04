import { afterAll, afterEach, describe, expect, it, vi } from "vitest";
import { createPinia, setActivePinia } from "pinia";
import { nextTick } from "vue";
import {
  PELICAN_PROMPT_STORAGE_KEY,
  PELICAN_CUSTOM_PROMPT_STORAGE_KEY,
  PELICAN_CUSTOM_PRESETS_STORAGE_KEY,
} from "../constants";
import { PELICAN_PRESETS } from "../data/pelicanPresets";
import {
  DEFAULT_PELICAN_PROMPT,
  usePelicanTestStore,
  hasExtraneousText,
  stripXmlProlog,
  extractRenderableContent,
} from "./pelicanTest";
import { useSettingsStore } from "./settings";
import * as api from "../services/api";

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

afterEach(() => {
  vi.restoreAllMocks();
});

const CUSTOM_PROMPT = "Generate an SVG of a pelican riding a skateboard.";
const CUSTOM_PROMPT_2 = "Generate an SVG of a pelican surfing.";
const CUSTOM_PROMPT_3 = "Generate an SVG of a pelican flying a kite.";

function newStore() {
  setActivePinia(createPinia());
  return usePelicanTestStore();
}

describe("鹈鹕测试自定义提示词预设测试套件", () => {
  it("默认提示词属于内置预设时，自定义列表初始为空", () => {
    storage.clear();
    const store = newStore();
    expect(store.pelicanCustomPresets).toEqual([]);
  });

  it("依次保存多个不同自定义提示词时，按「自定义」「自定义2」「自定义3」追加并持久化", () => {
    storage.clear();
    const store = newStore();

    store.setPelicanPrompt(CUSTOM_PROMPT);
    store.setPelicanPrompt(CUSTOM_PROMPT_2);
    store.setPelicanPrompt(CUSTOM_PROMPT_3);

    expect(store.pelicanCustomPresets.map((item) => item.name)).toEqual([
      "自定义",
      "自定义2",
      "自定义3",
    ]);
    expect(store.pelicanCustomPresets.map((item) => item.prompt)).toEqual([
      CUSTOM_PROMPT,
      CUSTOM_PROMPT_2,
      CUSTOM_PROMPT_3,
    ]);

    const storedRaw = storage.get(PELICAN_CUSTOM_PRESETS_STORAGE_KEY);
    expect(storedRaw).toBeDefined();
    expect(JSON.parse(storedRaw!)).toHaveLength(3);
  });

  it("保存内置预设或已存在的自定义提示词不会重复添加或覆盖", () => {
    storage.clear();
    const store = newStore();

    store.setPelicanPrompt(CUSTOM_PROMPT);
    store.setPelicanPrompt(PELICAN_PRESETS[1].prompt);
    store.setPelicanPrompt(CUSTOM_PROMPT);

    expect(store.pelicanPrompt).toBe(CUSTOM_PROMPT);
    expect(store.pelicanCustomPresets).toHaveLength(1);
    expect(store.pelicanCustomPresets[0].name).toBe("自定义");
    expect(store.pelicanCustomPresets[0].prompt).toBe(CUSTOM_PROMPT);
  });

  it("自定义预设列表与重命名在重新加载后仍可保留", () => {
    storage.clear();
    const first = newStore();
    first.setPelicanPrompt(CUSTOM_PROMPT);
    first.setPelicanPrompt(CUSTOM_PROMPT_2);
    const id = first.pelicanCustomPresets[0].id;
    first.renamePelicanCustomPreset(id, "滑板鹈鹕");
    first.setPelicanPrompt(DEFAULT_PELICAN_PROMPT);

    const reloaded = newStore();
    expect(reloaded.pelicanCustomPresets).toHaveLength(2);
    expect(reloaded.pelicanCustomPresets[0].name).toBe("滑板鹈鹕");
    expect(reloaded.pelicanCustomPresets[0].prompt).toBe(CUSTOM_PROMPT);
    expect(reloaded.pelicanCustomPresets[1].name).toBe("自定义2");
    expect(reloaded.pelicanCustomPresets[1].prompt).toBe(CUSTOM_PROMPT_2);
  });

  it("旧版单条 PELICAN_CUSTOM_PROMPT_STORAGE_KEY 自动迁移为「自定义」条目", () => {
    storage.clear();
    storage.set(PELICAN_CUSTOM_PROMPT_STORAGE_KEY, CUSTOM_PROMPT);
    const store = newStore();
    expect(store.pelicanCustomPresets).toHaveLength(1);
    expect(store.pelicanCustomPresets[0].name).toBe("自定义");
    expect(store.pelicanCustomPresets[0].prompt).toBe(CUSTOM_PROMPT);
  });

  it("更旧版仅持久化了非预设 PELICAN_PROMPT_STORAGE_KEY 时迁移为「自定义」条目", () => {
    storage.clear();
    storage.set(PELICAN_PROMPT_STORAGE_KEY, CUSTOM_PROMPT);
    const store = newStore();
    expect(store.pelicanCustomPresets).toHaveLength(1);
    expect(store.pelicanCustomPresets[0].name).toBe("自定义");
    expect(store.pelicanCustomPresets[0].prompt).toBe(CUSTOM_PROMPT);
  });

  it("重命名自定义预设会持久化，空白名称与内置预设 ID 均被拒绝", () => {
    storage.clear();
    const store = newStore();
    store.setPelicanPrompt(CUSTOM_PROMPT);
    const id = store.pelicanCustomPresets[0].id;

    expect(store.renamePelicanCustomPreset(id, "   ")).toBe(false);
    expect(store.renamePelicanCustomPreset(PELICAN_PRESETS[0].id, "改名内置")).toBe(false);
    expect(store.renamePelicanCustomPreset(id, "  滑板模式  ")).toBe(true);
    expect(store.pelicanCustomPresets[0].name).toBe("滑板模式");

    const reloaded = newStore();
    expect(reloaded.pelicanCustomPresets[0].name).toBe("滑板模式");
  });

  it("删除自定义预设：内置 ID 被拒绝，全部删空后重载不复活旧键，再新建重新从「自定义」开始", () => {
    storage.clear();
    storage.set(PELICAN_CUSTOM_PROMPT_STORAGE_KEY, CUSTOM_PROMPT);
    const store = newStore();
    expect(store.pelicanCustomPresets).toHaveLength(1);

    // 默认 5 个内置模板不可删除
    for (const builtIn of PELICAN_PRESETS) {
      expect(store.deletePelicanCustomPreset(builtIn.id)).toBe(false);
    }

    const customId = store.pelicanCustomPresets[0].id;
    expect(store.deletePelicanCustomPreset(customId)).toBe(true);
    expect(store.pelicanCustomPresets).toEqual([]);
    expect(storage.get(PELICAN_CUSTOM_PRESETS_STORAGE_KEY)).toBe("[]");
    expect(storage.get(PELICAN_CUSTOM_PROMPT_STORAGE_KEY)).toBeUndefined();

    // 重载后应保持为空，不会复活旧键
    const reloaded = newStore();
    expect(reloaded.pelicanCustomPresets).toEqual([]);

    // 删空后再新建，没有任何自定义项时命名为「自定义」
    reloaded.setPelicanPrompt(CUSTOM_PROMPT_2);
    expect(reloaded.pelicanCustomPresets).toHaveLength(1);
    expect(reloaded.pelicanCustomPresets[0].name).toBe("自定义");
  });

  it("删除中间项或存在自定义2时自动编号避开冲突", () => {
    storage.clear();
    const store = newStore();
    store.setPelicanPrompt(CUSTOM_PROMPT);
    store.setPelicanPrompt(CUSTOM_PROMPT_2);
    store.setPelicanPrompt(CUSTOM_PROMPT_3);

    // 删除 自定义2
    const secondId = store.pelicanCustomPresets[1].id;
    expect(store.deletePelicanCustomPreset(secondId)).toBe(true);
    expect(store.pelicanCustomPresets.map((item) => item.name)).toEqual(["自定义", "自定义3"]);

    // 新建时优先补齐 自定义2，再新建则跳过 自定义3 生成 自定义4
    store.setPelicanPrompt("Generate an SVG of a pelican riding a unicycle.");
    store.setPelicanPrompt("Generate an SVG of a pelican riding a scooter.");
    expect(store.pelicanCustomPresets.map((item) => item.name)).toEqual([
      "自定义",
      "自定义3",
      "自定义2",
      "自定义4",
    ]);
  });

  it("回填历史自定义提示词不会新增或覆盖自定义列表且不持久化", () => {
    storage.clear();
    const store = newStore();
    store.setPelicanPrompt(CUSTOM_PROMPT);

    const historyPrompt = "Generate an SVG of a pelican riding a rocket.";
    store.applyHistoryItem({
      id: "hist_2",
      createdAt: Date.now(),
      baseUrl: "https://api.test.com",
      apiKey: "sk-***",
      modelName: "test-model",
      reasoningEffort: "high",
      contentType: "svg",
      content: "<svg></svg>",
      prompt: historyPrompt,
    });

    expect(store.pelicanPrompt).toBe(historyPrompt);
    expect(store.pelicanCustomPresets).toHaveLength(1);
    expect(store.pelicanCustomPresets[0].prompt).toBe(CUSTOM_PROMPT);
    expect(storage.get(PELICAN_PROMPT_STORAGE_KEY)).toBe(CUSTOM_PROMPT);

    const reloaded = newStore();
    expect(reloaded.pelicanPrompt).toBe(CUSTOM_PROMPT);
    expect(reloaded.pelicanCustomPresets).toHaveLength(1);
  });

  it("当前无自定义提示词时回填历史非预设提示词不会写入自定义列表或持久化", () => {
    storage.clear();
    const store = newStore();
    const historyPrompt = "Generate an SVG of a pelican surfing.";

    store.applyHistoryItem({
      id: "hist_3",
      createdAt: Date.now(),
      baseUrl: "https://api.test.com",
      apiKey: "sk-***",
      modelName: "test-model",
      reasoningEffort: "high",
      contentType: "svg",
      content: "<svg></svg>",
      prompt: historyPrompt,
    });

    expect(store.pelicanPrompt).toBe(historyPrompt);
    expect(store.pelicanCustomPresets).toEqual([]);
    expect(storage.get(PELICAN_CUSTOM_PRESETS_STORAGE_KEY)).toBeUndefined();
    expect(storage.get(PELICAN_PROMPT_STORAGE_KEY)).toBeUndefined();
  });

  it("回填历史提示词后开始生成会使用该临时提示词且不覆盖自定义列表", async () => {
    storage.clear();
    const store = newStore();
    store.setPelicanPrompt(CUSTOM_PROMPT);

    const historyPrompt = "Generate an SVG of a pelican playing guitar.";
    store.applyHistoryItem({
      id: "hist_4",
      createdAt: Date.now(),
      baseUrl: "https://api.test.com",
      apiKey: "sk-***",
      modelName: "test-model",
      reasoningEffort: "high",
      contentType: "svg",
      content: "<svg></svg>",
      prompt: historyPrompt,
    });

    const spy = vi.spyOn(api, "sendProbe").mockResolvedValue({
      text: "<svg><circle cx='10' cy='10' r='5' /></svg>",
      raw_status: 200,
      duration_ms: 15,
    });

    await store.startPelicanTest({
      baseUrl: "https://api.test.com",
      apiKey: "sk-test-123456",
      apiFormat: "openai",
      modelName: "test-model",
      reasoningEffort: "high",
      stream: false,
    });

    expect(spy).toHaveBeenCalledWith(
      expect.objectContaining({
        prompt: historyPrompt,
      })
    );
    expect(store.pelicanCustomPresets).toHaveLength(1);
    expect(store.pelicanCustomPresets[0].prompt).toBe(CUSTOM_PROMPT);
    expect(storage.get(PELICAN_PROMPT_STORAGE_KEY)).toBe(CUSTOM_PROMPT);
  });
});

describe("鹈鹕测试流式输出进度测试套件", () => {
  it("流式回调会更新实时字符数与输出尾段", async () => {
    storage.clear();
    const store = newStore();
    const firstPreview = "<svg><rect ";
    const lastPreview = '<svg><rect width="10" />';

    vi.spyOn(api, "sendProbe").mockImplementation(async (options) => {
      options.onStreamStart?.();
      options.onStreamProgress?.(firstPreview);
      options.onStreamProgress?.(lastPreview);
      return {
        text: '<svg><rect width="10" /></svg>',
        raw_status: 200,
        duration_ms: 10,
      };
    });

    await store.startPelicanTest({
      baseUrl: "https://api.test.com",
      apiKey: "sk-test",
      apiFormat: "openai",
      modelName: "test-model",
      reasoningEffort: "high",
      stream: true,
    });

    expect(store.streamedCharCount).toBe(lastPreview.length);
    expect(store.streamedTextTail).toBe(lastPreview);
    expect(store.isPelicanGenerating).toBe(false);
  });
});

describe("鹈鹕测试思考耗时与重试计时测试套件", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  const config = {
    baseUrl: "https://api.test.com",
    apiKey: "sk-test",
    apiFormat: "openai" as const,
    modelName: "test-model",
    reasoningEffort: "high" as const,
    stream: true,
  };

  it("重试后总计时继续累加，思考耗时按重试请求重新计量", async () => {
    vi.useFakeTimers();
    storage.clear();
    const store = newStore();
    let call = 0;

    vi.spyOn(api, "sendProbe").mockImplementation(async (options) => {
      call += 1;
      if (call === 1) {
        await new Promise((resolve) => setTimeout(resolve, 2000));
        throw new Error("上游接口返回错误 (HTTP 500)");
      }
      await new Promise((resolve) => setTimeout(resolve, 1000));
      options.onStreamStart?.();
      await new Promise((resolve) => setTimeout(resolve, 2000));
      options.onStreamProgress?.("<svg>");
      await new Promise((resolve) => setTimeout(resolve, 1000));
      return { text: "<svg></svg>", raw_status: 200, duration_ms: 4000 };
    });

    const run = store.startPelicanTest(config);

    // 首次请求失败后进入重试间隔，此时尚未发出重试请求
    await vi.advanceTimersByTimeAsync(2000);
    expect(store.retryAttempt).toBe(0);

    // 重试请求发出后、模型尚未响应：显示重试进度，总计时没有清零
    await vi.advanceTimersByTimeAsync(5000);
    expect(store.retryAttempt).toBe(1);
    expect(store.isPelicanGenerating).toBe(false);
    expect(store.durationMs).toBeGreaterThanOrEqual(7000);

    // 模型响应后回到正常的思考状态，此时思考计时刚从 0 开始
    await vi.advanceTimersByTimeAsync(1000);
    expect(store.isPelicanGenerating).toBe(true);
    expect(store.streamedCharCount).toBe(0);
    expect(store.thinkingMs).toBe(0);

    // 首个正文字符到达，思考耗时定格为从开始思考到首字输出的耗时（不含等待首包的 1000ms）
    await vi.advanceTimersByTimeAsync(2000);
    expect(store.thinkingMs).toBe(2000);

    await vi.advanceTimersByTimeAsync(1000);
    await run;

    expect(store.thinkingMs).toBe(2000);
    // 总耗时为端到端累计值，不会被最后一次请求的 duration_ms 覆盖而倒退
    expect(store.durationMs).toBe(11000);
    expect(store.isPelicanRunning).toBe(false);
  });

  it("非流式请求没有可区分的思考阶段，思考耗时保持为 0", async () => {
    storage.clear();
    const store = newStore();

    vi.spyOn(api, "sendProbe").mockResolvedValue({
      text: "<svg></svg>",
      raw_status: 200,
      duration_ms: 10,
    });

    await store.startPelicanTest({ ...config, stream: false });

    expect(store.thinkingMs).toBe(0);
    expect(store.retryAttempt).toBe(0);
  });

  it("首包已含正文时不再产生 1ms 伪思考耗时", async () => {
    vi.useFakeTimers();
    storage.clear();
    const store = newStore();

    vi.spyOn(api, "sendProbe").mockImplementation(async (options) => {
      options.onStreamStart?.({ hasText: true, hasReasoning: false });
      await new Promise((resolve) => setTimeout(resolve, 1));
      options.onStreamProgress?.("<svg>", { thinkingMs: null });
      return {
        text: "<svg></svg>",
        raw_status: 200,
        duration_ms: 15,
        thinking_ms: null,
      };
    });

    const run = store.startPelicanTest(config);
    await vi.advanceTimersByTimeAsync(1);
    await run;

    expect(store.thinkingMs).toBe(0);
  });

  it("优先采用后端精确返回的 thinkingMs", async () => {
    vi.useFakeTimers();
    storage.clear();
    const store = newStore();

    vi.spyOn(api, "sendProbe").mockImplementation(async (options) => {
      options.onStreamStart?.({ hasText: false, hasReasoning: true });
      await new Promise((resolve) => setTimeout(resolve, 3600));
      options.onStreamProgress?.("<svg>", { thinkingMs: 3456 });
      return {
        text: "<svg></svg>",
        raw_status: 200,
        duration_ms: 4000,
        thinking_ms: 3456,
      };
    });

    const run = store.startPelicanTest(config);
    await vi.advanceTimersByTimeAsync(3600);
    await run;

    expect(store.thinkingMs).toBe(3456);
  });

  it("无显式思考的空首包在短于 500ms 内输出正文时过滤为 0", async () => {
    vi.useFakeTimers();
    storage.clear();
    const store = newStore();

    vi.spyOn(api, "sendProbe").mockImplementation(async (options) => {
      options.onStreamStart?.({ hasText: false, hasReasoning: false });
      await new Promise((resolve) => setTimeout(resolve, 40));
      options.onStreamProgress?.("<svg>");
      return {
        text: "<svg></svg>",
        raw_status: 200,
        duration_ms: 50,
      };
    });

    const run = store.startPelicanTest(config);
    await vi.advanceTimersByTimeAsync(40);
    await run;

    expect(store.thinkingMs).toBe(0);
  });

  it("显式思考即使仅 200ms 也保留真实思考耗时", async () => {
    vi.useFakeTimers();
    storage.clear();
    const store = newStore();

    vi.spyOn(api, "sendProbe").mockImplementation(async (options) => {
      options.onStreamStart?.({ hasText: false, hasReasoning: true });
      await new Promise((resolve) => setTimeout(resolve, 200));
      options.onStreamProgress?.("<svg>");
      return {
        text: "<svg></svg>",
        raw_status: 200,
        duration_ms: 250,
      };
    });

    const run = store.startPelicanTest(config);
    await vi.advanceTimersByTimeAsync(200);
    await run;

    expect(store.thinkingMs).toBe(200);
  });
});

describe("鹈鹕测试原始响应额外文本判断测试套件 (hasExtraneousText)", () => {
  const sampleSvg = `<svg viewBox="0 0 400 300" xmlns="http://www.w3.org/2000/svg">\n  <rect width="100" height="100" fill="red" />\n</svg>`;

  it("当原始文本与 SVG 内容完全一致时，返回 false（不展示按钮）", () => {
    expect(hasExtraneousText(sampleSvg, sampleSvg)).toBe(false);
    expect(hasExtraneousText(`\n  ${sampleSvg}  \n`, sampleSvg)).toBe(false);
  });

  it("当仅使用了 ```svg ... ``` 包裹且无额外文本时，返回 false", () => {
    const raw = "```svg\n" + sampleSvg + "\n```";
    expect(hasExtraneousText(raw, sampleSvg)).toBe(false);
  });

  it("当仅使用了 ``` ... ``` 无语言标识包裹且无额外文本时，返回 false", () => {
    const raw = "```\n" + sampleSvg + "\n```";
    expect(hasExtraneousText(raw, sampleSvg)).toBe(false);
  });

  it("当仅使用了 ```xml 或 ~~~svg 包裹且无额外文本时，返回 false", () => {
    const rawXml = "```xml\n" + sampleSvg + "\n```";
    expect(hasExtraneousText(rawXml, sampleSvg)).toBe(false);

    const rawTilde = "~~~svg\n" + sampleSvg + "\n~~~";
    expect(hasExtraneousText(rawTilde, sampleSvg)).toBe(false);
  });

  it("当仅包含标准 XML 声明或 SVG DOCTYPE 时，返回 false", () => {
    const rawWithXmlProlog = `<?xml version="1.0" encoding="UTF-8"?>\n${sampleSvg}`;
    expect(hasExtraneousText(rawWithXmlProlog, sampleSvg)).toBe(false);

    const rawWrappedXmlProlog = `\`\`\`xml\n<?xml version="1.0" encoding="UTF-8"?>\n${sampleSvg}\n\`\`\``;
    expect(hasExtraneousText(rawWrappedXmlProlog, sampleSvg)).toBe(false);
  });

  it("当在代码块前方出现了说明或寒暄文本时，返回 true（展示按钮）", () => {
    const raw = `好的，这是为您绘制的鹈鹕矢量图：\n\`\`\`svg\n${sampleSvg}\n\`\`\``;
    expect(hasExtraneousText(raw, sampleSvg)).toBe(true);
  });

  it("当在代码块后方出现了总结或补充说明时，返回 true（展示按钮）", () => {
    const raw = `\`\`\`svg\n${sampleSvg}\n\`\`\`\n希望你喜欢这幅画！`;
    expect(hasExtraneousText(raw, sampleSvg)).toBe(true);
  });

  it("当在代码块内部出现了 SVG 之外的文本时，返回 true（展示按钮）", () => {
    const raw = `\`\`\`svg\n这是说明文字：\n${sampleSvg}\n\`\`\``;
    expect(hasExtraneousText(raw, sampleSvg)).toBe(true);
  });

  it("当未包含代码块但前后出现了说明文本时，返回 true（展示按钮）", () => {
    const raw = `请查收：\n${sampleSvg}`;
    expect(hasExtraneousText(raw, sampleSvg)).toBe(true);
  });

  it("空文本或未生成内容时返回 false", () => {
    expect(hasExtraneousText("", sampleSvg)).toBe(false);
    expect(hasExtraneousText(sampleSvg, "")).toBe(false);
    expect(hasExtraneousText("", "")).toBe(false);
  });
});

describe("鹈鹕测试背景亮暗色跟随主题与自定义覆盖测试套件", () => {
  it("默认初始化跟随全局主题风格", () => {
    storage.clear();
    const pinia = createPinia();
    setActivePinia(pinia);
    const settingsStore = useSettingsStore();
    settingsStore.setValue("theme", "light");

    const pelicanStore = usePelicanTestStore();
    expect(pelicanStore.bgTheme).toBe("light");
  });

  it("当全局主题风格切换时，bgTheme 自动随之切换为对应风格", async () => {
    storage.clear();
    const pinia = createPinia();
    setActivePinia(pinia);
    const settingsStore = useSettingsStore();
    const pelicanStore = usePelicanTestStore();

    expect(pelicanStore.bgTheme).toBe("light");

    settingsStore.setValue("theme", "default");
    await nextTick();
    expect(pelicanStore.bgTheme).toBe("dark");

    settingsStore.setValue("theme", "light");
    await nextTick();
    expect(pelicanStore.bgTheme).toBe("light");
  });

  it("当前主题下用户手动修改后优先使用用户的设置，但全局主题切换时依然自动变化", async () => {
    storage.clear();
    const pinia = createPinia();
    setActivePinia(pinia);
    const settingsStore = useSettingsStore();
    const pelicanStore = usePelicanTestStore();

    // 1. 全局默认为 light，初始为 light
    expect(pelicanStore.bgTheme).toBe("light");

    // 2. 用户在 light 下手动修改为 dark
    pelicanStore.setBgTheme("dark");
    expect(pelicanStore.bgTheme).toBe("dark");

    // 3. 用户切换全局主题风格为 default -> 触发自动切换到 dark
    settingsStore.setValue("theme", "default");
    await nextTick();
    expect(pelicanStore.bgTheme).toBe("dark");

    // 4. 用户在 default 下手动修改为 light
    pelicanStore.setBgTheme("light");
    expect(pelicanStore.bgTheme).toBe("light");

    // 5. 再次切换全局主题风格为 light -> 触发自动变化，切换为 light
    settingsStore.setValue("theme", "light");
    await nextTick();
    expect(pelicanStore.bgTheme).toBe("light");

    // 6. 再次切换全局主题风格为 default -> 触发自动变化，切换为 dark
    settingsStore.setValue("theme", "default");
    await nextTick();
    expect(pelicanStore.bgTheme).toBe("dark");
  });

  it("新增的暗色皮肤归入深色画布，切回亮色仍正常联动", async () => {
    storage.clear();
    const pinia = createPinia();
    setActivePinia(pinia);
    const settingsStore = useSettingsStore();
    const pelicanStore = usePelicanTestStore();

    expect(pelicanStore.bgTheme).toBe("light");

    settingsStore.setValue("theme", "midnight");
    await nextTick();
    expect(pelicanStore.bgTheme).toBe("dark");

    settingsStore.setValue("theme", "light");
    await nextTick();
    expect(pelicanStore.bgTheme).toBe("light");
  });
});

describe("鹈鹕测试嵌套 SVG 提取回归套件", () => {
  const nestedSvg =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 900 620">' +
    '<rect width="900" height="620" fill="#e2ecda"/>' +
    '<svg x="75" y="487" width="750" height="18" overflow="hidden"><rect width="1080" height="18"/></svg>' +
    '<g id="crane"><circle cx="400" cy="300" r="80" fill="#fff"/></g>' +
    "</svg>";

  it("裸返回含嵌套 svg 时保留内层闭合之后的主体，不在第一个 </svg> 截断", () => {
    const res = extractRenderableContent(nestedSvg);
    expect(res.hasContent).toBe(true);
    expect(res.contentType).toBe("svg");
    expect(res.content).toBe(nestedSvg);
    expect(res.content).toContain('id="crane"');
  });

  it("markdown 代码块包裹的嵌套 svg 同样完整保留", () => {
    const res = extractRenderableContent("```svg\n" + nestedSvg + "\n```");
    expect(res.hasContent).toBe(true);
    expect(res.content).toBe(nestedSvg);
    expect(res.content).toContain('id="crane"');
  });

  it("带前导说明文本的嵌套 svg 仍提取完整外层块", () => {
    const res = extractRenderableContent("好的，这是代码：\n" + nestedSvg);
    expect(res.hasContent).toBe(true);
    expect(res.content).toBe(nestedSvg);
  });
});

describe("鹈鹕测试历史记录提示词归档套件", () => {
  it("成功生成后将当时使用的自定义提示词记录到历史条目", async () => {
    storage.clear();
    const store = newStore();
    store.setPelicanPrompt(CUSTOM_PROMPT);

    vi.spyOn(api, "sendProbe").mockResolvedValue({
      text: "<svg><circle cx='10' cy='10' r='5' /></svg>",
      raw_status: 200,
      duration_ms: 20,
    });

    await store.startPelicanTest({
      baseUrl: "https://api.test.com",
      apiKey: "sk-test-123456",
      apiFormat: "openai",
      modelName: "test-model",
      reasoningEffort: "high",
      stream: false,
    });

    expect(store.pelicanHistoryList).toHaveLength(1);
    expect(store.pelicanHistoryList[0].prompt).toBe(CUSTOM_PROMPT);
  });

  it("使用默认提示词测试成功时同样完整记录该提示词", async () => {
    storage.clear();
    const store = newStore();

    vi.spyOn(api, "sendProbe").mockResolvedValue({
      text: "<svg><rect width='10' height='10' /></svg>",
      raw_status: 200,
      duration_ms: 15,
    });

    await store.startPelicanTest({
      baseUrl: "https://api.test.com",
      apiKey: "sk-test-123456",
      apiFormat: "openai",
      modelName: "test-model",
      reasoningEffort: "medium",
      stream: false,
    });

    expect(store.pelicanHistoryList).toHaveLength(1);
    expect(store.pelicanHistoryList[0].prompt).toBe(DEFAULT_PELICAN_PROMPT);
    expect(store.testedAt).toBe(store.pelicanHistoryList[0].createdAt);
    expect(store.testedAt).toBeGreaterThan(0);
  });

  it("回填历史记录与重置测试时会正确同步或清空 testedAt", () => {
    storage.clear();
    const store = newStore();

    store.applyHistoryItem({
      id: "hist_time_1",
      createdAt: 1796365380000,
      baseUrl: "https://api.test.com",
      apiKey: "sk-***",
      modelName: "test-model",
      reasoningEffort: "high",
      contentType: "svg",
      content: "<svg></svg>",
    });

    expect(store.testedAt).toBe(1796365380000);

    store.resetPelicanTest();
    expect(store.testedAt).toBe(0);
  });
});


