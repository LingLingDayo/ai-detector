import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createPinia, setActivePinia } from "pinia";
import { nextTick } from "vue";
import {
  STORAGE_KEY,
  CONFIG_LIST_STORAGE_KEY,
  CONFIG_GROUPS_STORAGE_KEY,
  ACTIVE_CONFIG_ID_KEY,
} from "../constants";
import { useConfigStore } from "./config";
import { useProbeTestStore } from "./probeTest";
import { usePelicanTestStore } from "./pelicanTest";
import { useConnectionTestStore } from "./connectionTest";
import { useConfirmStore } from "./confirm";
import type { ConfigItem } from "../types";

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

describe("配置凭据修改与 active-config-tag 自动清空测试套件", () => {
  const mockItemA: ConfigItem = {
    id: "cfg_a_123",
    name: "配置A",
    baseUrl: "https://api.test-a.com",
    apiKey: "sk-key-a",
    apiFormat: "chat_completions",
    modelName: "gpt-4o",
    reasoningEffort: "high",
    stream: true,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };

  let store: ReturnType<typeof useConfigStore>;

  beforeAll(() => {
    storage.clear();
    setActivePinia(createPinia());
    store = useConfigStore();
    store.loadConfig();
    store.configList = [mockItemA];
  });

  it("应用配置A后，activeConfigId 与 activeConfigName 正确展示", () => {
    store.applyConfig(mockItemA);
    expect(store.activeConfigId).toBe("cfg_a_123");
    expect(store.activeConfigName).toBe("配置A");
    expect(store.config.baseUrl).toBe("https://api.test-a.com");
    expect(store.config.apiKey).toBe("sk-key-a");
  });

  it("仅修改 modelName 时，activeConfigName 保持不变", async () => {
    store.config.modelName = "deepseek-chat";
    await nextTick();
    expect(store.activeConfigId).toBe("cfg_a_123");
    expect(store.activeConfigName).toBe("配置A");
  });

  it("修改 Base URL 后，active-config-tag (activeConfigName) 立即清空，activeConfigId 置空", async () => {
    store.config.baseUrl = "https://api.modified-url.com";
    await nextTick();
    // 计算属性即时清空
    expect(store.activeConfigName).toBe("");
    // watch 侦听器清空 activeConfigId
    expect(store.activeConfigId).toBeNull();
  });

  it("在凭据修改状态下打开保存弹窗，配置名称必须同步是空字符串", () => {
    store.openSaveCurrentModal();
    expect(store.isConfigEditModalOpen).toBe(true);
    expect(store.editingConfigItem?.name).toBe("");
    expect(store.editingConfigItem?.id).toBe("");
    expect(store.editingConfigItem?.baseUrl).toBe("https://api.modified-url.com");
    store.closeConfigEditModal();
  });

  it("将修改后的 Base URL 改回原配置地址时，active-config-tag (activeConfigName) 与 activeConfigId 自动恢复", async () => {
    store.config.baseUrl = "https://api.test-a.com";
    await nextTick();
    expect(store.activeConfigName).toBe("配置A");
    expect(store.activeConfigId).toBe("cfg_a_123");
  });

  it('重新应用配置A后，修改 API Key，同样清空 activeConfigName 并重置保存弹窗名称为 ""', async () => {
    store.applyConfig(mockItemA);
    expect(store.activeConfigId).toBe("cfg_a_123");
    expect(store.activeConfigName).toBe("配置A");

    store.config.apiKey = "sk-new-key-123456";
    await nextTick();
    expect(store.activeConfigName).toBe("");
    expect(store.activeConfigId).toBeNull();

    store.openSaveCurrentModal();
    expect(store.editingConfigItem?.name).toBe("");
    expect(store.editingConfigItem?.id).toBe("");
    expect(store.editingConfigItem?.apiKey).toBe("sk-new-key-123456");
    store.closeConfigEditModal();
  });

  it("将修改后的 API Key 改回原密钥时，active-config-tag (activeConfigName) 与 activeConfigId 自动恢复", async () => {
    store.config.apiKey = "sk-key-a";
    await nextTick();
    expect(store.activeConfigName).toBe("配置A");
    expect(store.activeConfigId).toBe("cfg_a_123");
  });

  it("在 pelican 模式下修改 Base URL，同样清空 activeConfigName 与 activeConfigId", async () => {
    store.applyConfig(mockItemA);
    store.setActiveMode("pelican");
    expect(store.activeConfigId).toBe("cfg_a_123");
    expect(store.activeConfigName).toBe("配置A");

    store.pelicanConfig.baseUrl = "https://api.pelican-custom.com";
    await nextTick();
    expect(store.activeConfigName).toBe("");
    expect(store.activeConfigId).toBeNull();

    store.openSaveCurrentModal();
    expect(store.editingConfigItem?.name).toBe("");
    store.closeConfigEditModal();
  });

  it("在 pelican 模式下改回原 Base URL，activeConfigName 与 activeConfigId 自动恢复", async () => {
    store.pelicanConfig.baseUrl = "https://api.test-a.com";
    await nextTick();
    expect(store.activeConfigName).toBe("配置A");
    expect(store.activeConfigId).toBe("cfg_a_123");
    store.setActiveMode("probe");
  });

  it("修改 url 后保存为新配置「配置B」，activeConfigId 自动成为新配置 ID 并更新 activeConfigName", async () => {
    store.config.baseUrl = "https://api.pelican-custom.com";
    await nextTick();

    store.handleSaveConfigItem(
      {
        name: "配置B",
        baseUrl: "https://api.pelican-custom.com",
        apiKey: "sk-key-a",
        apiFormat: "chat_completions",
        modelName: "gpt-4o",
        reasoningEffort: "high",
        stream: true,
      },
      undefined,
      false
    );

    expect(store.activeConfigName).toBe("配置B");
    expect(store.activeConfigId).not.toBeNull();
    expect(store.activeConfigId).not.toBe("cfg_a_123");
  });

  it("切换回「配置A」的凭据后，activeConfigName 与 activeConfigId 自动切回「配置A」", async () => {
    store.config.baseUrl = "https://api.test-a.com";
    await nextTick();
    expect(store.activeConfigName).toBe("配置A");
    expect(store.activeConfigId).toBe("cfg_a_123");
  });

  it("loadConfig 启动校验：若缓存表单凭据与缓存 activeConfigId 不一致，清空 activeConfigId", () => {
    // 模拟写入持久化数据：activeConfigId 记录为 cfg_a_123，但表单实际存储的是被修改过的 url
    storage.set(CONFIG_LIST_STORAGE_KEY, JSON.stringify([mockItemA]));
    storage.set(ACTIVE_CONFIG_ID_KEY, "cfg_a_123");
    storage.set(
      STORAGE_KEY,
      JSON.stringify({
        baseUrl: "https://api.some-other-domain.com",
        apiKey: "sk-key-a",
      })
    );

    setActivePinia(createPinia());
    const freshStore = useConfigStore();
    freshStore.loadConfig();

    expect(freshStore.activeConfigId).toBeNull();
    expect(freshStore.activeConfigName).toBe("");
  });
});

describe("切换不同测试时(test-mode-tabs)配置同步与保持规则测试", () => {
  it("未运行时从 probe 切换到 pelican，顺延继承 probe 配置", () => {
    storage.clear();
    setActivePinia(createPinia());

    const configStore = useConfigStore();
    const probeStore = useProbeTestStore();
    const pelicanStore = usePelicanTestStore();

    expect(configStore.activeMode).toBe("probe");
    expect(probeStore.isRunning).toBe(false);
    expect(pelicanStore.isPelicanRunning).toBe(false);

    // 用户在 probe 模式下输入配置
    configStore.probeConfig.baseUrl = "https://api.openai.com";
    configStore.probeConfig.apiKey = "sk-test-key-123";
    configStore.probeConfig.modelName = "gpt-4o";
    configStore.probeConfig.apiFormat = "chat_completions";
    configStore.probeConfig.reasoningEffort = "medium";
    configStore.probeConfig.stream = false;

    // 切换到鹈鹕测试
    configStore.setActiveMode("pelican");

    expect(configStore.activeMode).toBe("pelican");
    expect(configStore.pelicanConfig.baseUrl).toBe("https://api.openai.com");
    expect(configStore.pelicanConfig.apiKey).toBe("sk-test-key-123");
    expect(configStore.pelicanConfig.modelName).toBe("gpt-4o");
    expect(configStore.pelicanConfig.apiFormat).toBe("chat_completions");
    expect(configStore.pelicanConfig.reasoningEffort).toBe("medium");
    expect(configStore.pelicanConfig.stream).toBe(false);

    // 动态代理 config 也同步指向 pelicanConfig 且内容一致
    expect(configStore.config.modelName).toBe("gpt-4o");
    expect(configStore.config.stream).toBe(false);
  });

  it("未运行时从 pelican 切换回 probe，顺延继承 pelican 配置", () => {
    storage.clear();
    setActivePinia(createPinia());

    const configStore = useConfigStore();
    configStore.activeMode = "pelican";

    configStore.pelicanConfig.baseUrl = "https://api.anthropic.com";
    configStore.pelicanConfig.apiKey = "sk-ant-test-456";
    configStore.pelicanConfig.modelName = "claude-3-7-sonnet";
    configStore.pelicanConfig.apiFormat = "anthropic";
    configStore.pelicanConfig.reasoningEffort = "high";
    configStore.pelicanConfig.stream = true;

    // 切换回模型测试
    configStore.setActiveMode("probe");

    expect(configStore.activeMode).toBe("probe");
    expect(configStore.probeConfig.baseUrl).toBe("https://api.anthropic.com");
    expect(configStore.probeConfig.apiKey).toBe("sk-ant-test-456");
    expect(configStore.probeConfig.modelName).toBe("claude-3-7-sonnet");
    expect(configStore.probeConfig.apiFormat).toBe("anthropic");
    expect(configStore.probeConfig.reasoningEffort).toBe("high");
    expect(configStore.probeConfig.stream).toBe(true);
  });

  it("当切换后的测试正在进行中时，不应同步覆盖该测试的配置", () => {
    storage.clear();
    setActivePinia(createPinia());

    const configStore = useConfigStore();
    const probeStore = useProbeTestStore();
    const pelicanStore = usePelicanTestStore();

    // 1. 假设 probe 正在进行测试，拥有专属配置
    configStore.probeConfig.baseUrl = "https://probe-api.com";
    configStore.probeConfig.apiKey = "sk-probe-run";
    configStore.probeConfig.modelName = "deepseek-reasoner";
    configStore.probeConfig.reasoningEffort = "high";
    probeStore.isRunning = true;

    // 此时用户在 pelican 模式下，修改了配置
    configStore.activeMode = "pelican";
    configStore.pelicanConfig.baseUrl = "https://pelican-different.com";
    configStore.pelicanConfig.apiKey = "sk-pelican-edit";
    configStore.pelicanConfig.modelName = "gpt-4o-mini";
    configStore.pelicanConfig.reasoningEffort = "low";

    // 用户在此时点击 tab 切换回 probe 模式（注意：probe 正在进行中！）
    configStore.setActiveMode("probe");

    expect(configStore.activeMode).toBe("probe");
    // probe 的配置必须保留正在运行的内容，不能被 pelican 覆盖
    expect(configStore.probeConfig.baseUrl).toBe("https://probe-api.com");
    expect(configStore.probeConfig.apiKey).toBe("sk-probe-run");
    expect(configStore.probeConfig.modelName).toBe("deepseek-reasoner");
    expect(configStore.probeConfig.reasoningEffort).toBe("high");

    // 2. 反向测试：pelican 正在进行中，probe 切换到 pelican
    probeStore.isRunning = false;
    pelicanStore.isPelicanRunning = true;
    configStore.probeConfig.modelName = "modified-probe-model";

    configStore.setActiveMode("pelican");
    expect(configStore.activeMode).toBe("pelican");
    // pelican 正在进行中，其配置不能被 probe 覆盖
    expect(configStore.pelicanConfig.modelName).toBe("gpt-4o-mini");
    expect(configStore.pelicanConfig.modelName).not.toBe("modified-probe-model");
  });

  it("测试运行结束后，再次切换可恢复平滑顺延", () => {
    storage.clear();
    setActivePinia(createPinia());

    const configStore = useConfigStore();
    const probeStore = useProbeTestStore();
    const pelicanStore = usePelicanTestStore();

    // 测试均已结束
    probeStore.isRunning = false;
    pelicanStore.isPelicanRunning = false;

    configStore.activeMode = "probe";
    configStore.probeConfig.modelName = "new-final-model";
    configStore.probeConfig.stream = false;

    configStore.setActiveMode("pelican");
    expect(configStore.pelicanConfig.modelName).toBe("new-final-model");
    expect(configStore.pelicanConfig.stream).toBe(false);
  });
});

describe("重置当前配置的作用范围", () => {
  it("只清空主页面配置，不删除或修改已保存的配置预设", async () => {
    storage.clear();
    setActivePinia(createPinia());

    const savedItem: ConfigItem = {
      id: "cfg_saved_001",
      name: "已保存配置",
      baseUrl: "https://api.saved.com",
      apiKey: "sk-saved-key",
      apiFormat: "chat_completions",
      modelName: "gpt-4o",
      reasoningEffort: "high",
      stream: true,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };

    storage.set(CONFIG_LIST_STORAGE_KEY, JSON.stringify([savedItem]));
    storage.set(ACTIVE_CONFIG_ID_KEY, savedItem.id);
    storage.set(
      STORAGE_KEY,
      JSON.stringify({
        baseUrl: savedItem.baseUrl,
        apiKey: savedItem.apiKey,
        apiFormat: savedItem.apiFormat,
        modelName: savedItem.modelName,
        reasoningEffort: savedItem.reasoningEffort,
        stream: savedItem.stream,
      })
    );

    const store = useConfigStore();
    const confirmStore = useConfirmStore();
    store.loadConfig();

    expect(store.activeConfigId).toBe(savedItem.id);
    const savedListSnapshot = storage.get(CONFIG_LIST_STORAGE_KEY);

    const resetPromise = store.resetConfig();
    expect(confirmStore.confirmState.isOpen).toBe(true);
    confirmStore.handleConfirm();

    await expect(resetPromise).resolves.toBe(true);

    expect(store.config.baseUrl).toBe("");
    expect(store.config.apiKey).toBe("");
    expect(store.config.modelName).toBe("");
    expect(store.probeConfig.baseUrl).toBe("");
    expect(store.pelicanConfig.baseUrl).toBe("");
    expect(store.connectionConfig.baseUrl).toBe("");

    expect(store.activeConfigId).toBeNull();
    expect(storage.get(ACTIVE_CONFIG_ID_KEY)).toBeUndefined();

    expect(store.configList).toHaveLength(1);
    expect(store.configList[0]).toEqual(savedItem);
    expect(storage.get(CONFIG_LIST_STORAGE_KEY)).toBe(savedListSnapshot);
  });
});

describe("连接测试作为第三模式时的配置同步规则", () => {
  it("未运行时从 probe 切换到 connection，完整继承当前配置", () => {
    storage.clear();
    setActivePinia(createPinia());

    const configStore = useConfigStore();
    configStore.probeConfig.baseUrl = "https://api.connection-test.com";
    configStore.probeConfig.apiKey = "sk-connection-key";
    configStore.probeConfig.modelName = "gemini-4-argon";
    configStore.probeConfig.apiFormat = "anthropic";
    configStore.probeConfig.reasoningEffort = "medium";
    configStore.probeConfig.stream = false;

    configStore.setActiveMode("connection");

    expect(configStore.activeMode).toBe("connection");
    expect(configStore.connectionConfig.baseUrl).toBe("https://api.connection-test.com");
    expect(configStore.connectionConfig.apiKey).toBe("sk-connection-key");
    expect(configStore.connectionConfig.modelName).toBe("gemini-4-argon");
    expect(configStore.connectionConfig.apiFormat).toBe("anthropic");
    expect(configStore.connectionConfig.reasoningEffort).toBe("medium");
    expect(configStore.connectionConfig.stream).toBe(false);
    expect(configStore.config.modelName).toBe("gemini-4-argon");
  });

  it("connection 模式修改凭据会同步到其他未运行模式", async () => {
    storage.clear();
    setActivePinia(createPinia());

    const configStore = useConfigStore();
    configStore.setActiveMode("connection");
    configStore.connectionConfig.baseUrl = "https://api.shared.com";
    configStore.connectionConfig.apiKey = "sk-shared";
    await nextTick();

    expect(configStore.probeConfig.baseUrl).toBe("https://api.shared.com");
    expect(configStore.probeConfig.apiKey).toBe("sk-shared");
    expect(configStore.pelicanConfig.baseUrl).toBe("https://api.shared.com");
    expect(configStore.pelicanConfig.apiKey).toBe("sk-shared");
  });

  it("connection 正在运行时切换模式不会覆盖其配置", () => {
    storage.clear();
    setActivePinia(createPinia());

    const configStore = useConfigStore();
    const connectionStore = useConnectionTestStore();
    configStore.connectionConfig.modelName = "connection-running-model";
    connectionStore.isConnectionRunning = true;

    configStore.activeMode = "probe";
    configStore.probeConfig.modelName = "probe-model";
    configStore.setActiveMode("connection");

    expect(configStore.connectionConfig.modelName).toBe("connection-running-model");
  });
});

describe("配置列表拖动插入排序 moveConfigItem 测试套件", () => {
  function createMockConfig(id: string, name: string): ConfigItem {
    return {
      id,
      name,
      baseUrl: `https://api.${id}.com`,
      apiKey: `key-${id}`,
      apiFormat: "chat_completions",
      modelName: "test-model",
      reasoningEffort: "off",
      stream: true,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
  }

  it("支持向前拖动插入到目标项上方（before）与下方（after）", () => {
    storage.clear();
    setActivePinia(createPinia());
    const store = useConfigStore();

    store.configList = [
      createMockConfig("c1", "配置1"),
      createMockConfig("c2", "配置2"),
      createMockConfig("c3", "配置3"),
      createMockConfig("c4", "配置4"),
    ];

    // 将 c4 插入到 c2 之前 (before) -> [c1, c4, c2, c3]
    store.moveConfigItem("c4", "c2", "before");
    expect(store.configList.map((c) => c.id)).toEqual(["c1", "c4", "c2", "c3"]);

    // 将 c3 插入到 c1 之后 (after) -> [c1, c3, c4, c2]
    store.moveConfigItem("c3", "c1", "after");
    expect(store.configList.map((c) => c.id)).toEqual(["c1", "c3", "c4", "c2"]);
  });

  it("支持向后拖动插入到目标项上方（before）与下方（after）", () => {
    storage.clear();
    setActivePinia(createPinia());
    const store = useConfigStore();

    store.configList = [
      createMockConfig("c1", "配置1"),
      createMockConfig("c2", "配置2"),
      createMockConfig("c3", "配置3"),
      createMockConfig("c4", "配置4"),
    ];

    // 将 c1 插入到 c3 之前 (before) -> [c2, c1, c3, c4]
    store.moveConfigItem("c1", "c3", "before");
    expect(store.configList.map((c) => c.id)).toEqual(["c2", "c1", "c3", "c4"]);

    // 将 c2 插入到 c4 之后 (after) -> [c1, c3, c4, c2]
    store.moveConfigItem("c2", "c4", "after");
    expect(store.configList.map((c) => c.id)).toEqual(["c1", "c3", "c4", "c2"]);
  });

  it("拖动自身或传入无效 ID 时列表保持原样且不报错", () => {
    storage.clear();
    setActivePinia(createPinia());
    const store = useConfigStore();

    const initial = [
      createMockConfig("c1", "配置1"),
      createMockConfig("c2", "配置2"),
    ];
    store.configList = [...initial];

    store.moveConfigItem("c1", "c1", "before");
    expect(store.configList.map((c) => c.id)).toEqual(["c1", "c2"]);

    store.moveConfigItem("non-exist", "c1", "before");
    expect(store.configList.map((c) => c.id)).toEqual(["c1", "c2"]);

    store.moveConfigItem("c1", "non-exist", "after");
    expect(store.configList.map((c) => c.id)).toEqual(["c1", "c2"]);
  });

  it("拖动插入后自动同步并保存至 localStorage", () => {
    storage.clear();
    setActivePinia(createPinia());
    const store = useConfigStore();

    store.configList = [
      createMockConfig("c1", "配置1"),
      createMockConfig("c2", "配置2"),
    ];

    store.moveConfigItem("c2", "c1", "before");
    const raw = storage.get(CONFIG_LIST_STORAGE_KEY);
    expect(raw).toBeTruthy();
    const parsed = JSON.parse(raw!);
    expect(parsed.map((item: ConfigItem) => item.id)).toEqual(["c2", "c1"]);
  });
});

describe("自定义模型来源标记的配置持久化", () => {
  const customItem: ConfigItem = {
    id: "cfg_custom_001",
    name: "自定义模型配置",
    baseUrl: "https://api.custom-model.com",
    apiKey: "sk-custom-key",
    apiFormat: "chat_completions",
    modelName: "my-private-model",
    reasoningEffort: "high",
    stream: true,
    isCustomModel: true,
  };

  it("应用配置预设时，四种测试模式均恢复自定义模型标记", () => {
    storage.clear();
    setActivePinia(createPinia());
    const store = useConfigStore();
    store.loadConfig();
    store.configList = [customItem];
    store.applyConfig(customItem);

    expect(store.config.modelName).toBe("my-private-model");
    expect(store.probeConfig.isCustomModel).toBe(true);
    expect(store.pelicanConfig.isCustomModel).toBe(true);
    expect(store.candyConfig.isCustomModel).toBe(true);
    expect(store.connectionConfig.isCustomModel).toBe(true);
  });

  it("手动输入后切换测试模式，自定义模型标记随配置顺延", () => {
    storage.clear();
    setActivePinia(createPinia());
    const store = useConfigStore();
    store.loadConfig();
    store.probeConfig.modelName = "my-private-model";
    store.probeConfig.isCustomModel = true;

    store.setActiveMode("pelican");

    expect(store.pelicanConfig.modelName).toBe("my-private-model");
    expect(store.pelicanConfig.isCustomModel).toBe(true);
  });

  it("更新配置预设时，自定义模型标记随预设一起持久化", () => {
    storage.clear();
    setActivePinia(createPinia());
    const store = useConfigStore();
    store.loadConfig();
    store.configList = [customItem];
    store.applyConfig(customItem);

    store.config.modelName = "my-private-model-v2";
    expect(store.updateCurrentConfig()).toBe(true);
    expect(store.configList[0].isCustomModel).toBe(true);
    const persisted = JSON.parse(storage.get(CONFIG_LIST_STORAGE_KEY)!);
    expect(persisted[0].isCustomModel).toBe(true);
  });

  it("保存后重新加载页面，仍能从缓存恢复自定义模型标记", () => {
    storage.clear();
    setActivePinia(createPinia());
    const store = useConfigStore();
    store.loadConfig();
    store.configList = [customItem];

    store.config.baseUrl = customItem.baseUrl;
    store.config.apiKey = customItem.apiKey;
    store.config.modelName = "my-private-model";
    store.config.isCustomModel = true;
    store.saveConfig();

    expect(JSON.parse(storage.get(STORAGE_KEY)!).isCustomModel).toBe(true);

    setActivePinia(createPinia());
    const freshStore = useConfigStore();
    freshStore.loadConfig();

    expect(freshStore.config.modelName).toBe("my-private-model");
    expect(freshStore.config.isCustomModel).toBe(true);
  });

  it("旧预设没有来源标记时，默认按列表选中的模型处理", () => {
    storage.clear();
    setActivePinia(createPinia());
    const store = useConfigStore();
    store.loadConfig();
    const listItem: ConfigItem = {
      id: "cfg_list_001",
      name: "列表模型配置",
      baseUrl: "https://api.custom-model.com",
      apiKey: "sk-custom-key",
      modelName: "gpt-4o",
    };
    store.configList = [listItem];
    store.applyConfig(listItem);

    expect(store.config.isCustomModel).toBe(false);
  });
});

describe("配置分组管理、拖拽归组与级联删除测试套件", () => {
  function createMockConfig(
    id: string,
    name: string,
    groupId?: string
  ): ConfigItem {
    const item: ConfigItem = {
      id,
      name,
      baseUrl: `https://api.${id}.com`,
      apiKey: `key-${id}`,
      apiFormat: "chat_completions",
      modelName: "test-model",
      reasoningEffort: "high",
      stream: true,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    if (groupId) {
      item.groupId = groupId;
    }
    return item;
  }

  it("支持新建分组、重命名、折叠展开以及持久化恢复", () => {
    storage.clear();
    setActivePinia(createPinia());
    const store = useConfigStore();
    store.loadConfig();

    expect(store.createConfigGroup("   ")).toBeNull();

    const group = store.createConfigGroup("  生产环境  ");
    expect(group).not.toBeNull();
    expect(group!.name).toBe("生产环境");
    expect(group!.collapsed).toBe(true);
    expect(store.configGroups).toHaveLength(1);

    expect(store.renameConfigGroup(group!.id, "  ")).toBe(false);
    expect(store.renameConfigGroup(group!.id, "正式环境")).toBe(true);
    expect(store.configGroups[0].name).toBe("正式环境");

    store.toggleConfigGroupCollapsed(group!.id);
    expect(store.configGroups[0].collapsed).toBe(false);

    store.setAllConfigGroupsCollapsed(true);
    expect(store.configGroups[0].collapsed).toBe(true);

    // 新建空分组后，展开全部仅展开含配置的分组
    const emptyGroup = store.createConfigGroup("空分组")!;
    const cfg = createMockConfig("cfg1", "配置A");
    store.configList = [cfg];
    store.moveConfigToGroup(cfg.id, group!.id);

    store.setAllConfigGroupsCollapsed(false);
    expect(store.configGroups.find((g) => g.id === group!.id)?.collapsed).toBe(false);
    expect(store.configGroups.find((g) => g.id === emptyGroup.id)?.collapsed).toBe(true);

    store.setAllConfigGroupsCollapsed(true);
    expect(store.configGroups[0].collapsed).toBe(true);

    // 重新创建 store 从 localStorage 恢复
    setActivePinia(createPinia());
    const freshStore = useConfigStore();
    freshStore.loadConfig();
    expect(freshStore.configGroups).toHaveLength(2);
    expect(freshStore.configGroups[0].name).toBe("正式环境");
    expect(freshStore.configGroups[0].collapsed).toBe(true);
  });

  it("支持将配置移入分组与移出至未分组", () => {
    storage.clear();
    setActivePinia(createPinia());
    const store = useConfigStore();
    store.loadConfig();

    const group = store.createConfigGroup("常用节点")!;
    const c1 = createMockConfig("c1", "配置1");
    store.configList = [c1];

    expect(store.moveConfigToGroup("c1", "not_exist")).toBe(false);
    expect(store.moveConfigToGroup("c1", group.id)).toBe(true);
    expect(store.configList[0].groupId).toBe(group.id);

    expect(store.moveConfigToGroup("c1", null)).toBe(true);
    expect(store.configList[0].groupId).toBeUndefined();
  });

  it("moveConfigItem 跨分组拖动时同步目标项的 groupId 并保持准确顺序", () => {
    storage.clear();
    setActivePinia(createPinia());
    const store = useConfigStore();
    store.loadConfig();

    const g1 = store.createConfigGroup("分组1")!;
    const g2 = store.createConfigGroup("分组2")!;

    store.configList = [
      createMockConfig("c1", "配置1", g1.id),
      createMockConfig("c2", "配置2", g2.id),
      createMockConfig("c3", "配置3"),
    ];

    // 将未分组 c3 拖到分组1的 c1 之后
    store.moveConfigItem("c3", "c1", "after");
    expect(store.configList.map((c) => c.id)).toEqual(["c1", "c3", "c2"]);
    expect(store.configList[1].groupId).toBe(g1.id);

    // 将分组2的 c2 拖到未分组（假设先恢复一个未分组项 c4）
    store.configList.push(createMockConfig("c4", "配置4"));
    store.moveConfigItem("c2", "c4", "before");
    const movedC2 = store.configList.find((c) => c.id === "c2")!;
    expect(movedC2.groupId).toBeUndefined();
  });

  it("删除分组时弹出确认框，确认后级联删除组内所有配置并清理 activeConfigId", async () => {
    storage.clear();
    setActivePinia(createPinia());
    const store = useConfigStore();
    const confirmStore = useConfirmStore();
    store.loadConfig();

    const g1 = store.createConfigGroup("待删分组")!;
    const g2 = store.createConfigGroup("保留分组")!;
    const c1 = createMockConfig("c1", "组内配置1", g1.id);
    const c2 = createMockConfig("c2", "组内配置2", g1.id);
    const c3 = createMockConfig("c3", "保留配置", g2.id);

    store.configList = [c1, c2, c3];
    store.applyConfig(c1);
    expect(store.activeConfigId).toBe("c1");

    // 1. 取消删除
    const cancelPromise = store.deleteConfigGroup(g1.id);
    expect(confirmStore.confirmState.isOpen).toBe(true);
    expect(confirmStore.confirmState.message).toContain("2 条配置预设也将一并永久删除");
    confirmStore.handleCancel();
    await expect(cancelPromise).resolves.toBe(false);
    expect(store.configGroups).toHaveLength(2);
    expect(store.configList).toHaveLength(3);

    // 2. 确认删除
    const confirmPromise = store.deleteConfigGroup(g1.id);
    expect(confirmStore.confirmState.isOpen).toBe(true);
    confirmStore.handleConfirm();
    await expect(confirmPromise).resolves.toBe(true);

    expect(store.configGroups.map((g) => g.id)).toEqual([g2.id]);
    expect(store.configList.map((c) => c.id)).toEqual(["c3"]);
    expect(store.activeConfigId).toBeNull();
  });

  it("loadConfig 自动清理指向不存在分组的孤立 groupId", () => {
    storage.clear();
    storage.set(CONFIG_GROUPS_STORAGE_KEY, JSON.stringify([{ id: "g_valid", name: "有效组" }]));
    storage.set(
      CONFIG_LIST_STORAGE_KEY,
      JSON.stringify([
        createMockConfig("c1", "正常", "g_valid"),
        createMockConfig("c2", "孤立", "g_deleted"),
      ])
    );

    setActivePinia(createPinia());
    const store = useConfigStore();
    store.loadConfig();

    expect(store.configList[0].groupId).toBe("g_valid");
    expect(store.configList[1].groupId).toBeUndefined();
  });

  it("moveConfigGroup 支持向前/向后拖动排序、边界校验与持久化恢复", () => {
    storage.clear();
    setActivePinia(createPinia());
    const store = useConfigStore();
    store.loadConfig();

    const g1 = store.createConfigGroup("分组1")!;
    const g2 = store.createConfigGroup("分组2")!;
    const g3 = store.createConfigGroup("分组3")!;
    const g4 = store.createConfigGroup("分组4")!;

    expect(store.configGroups.map((g) => g.id)).toEqual([g1.id, g2.id, g3.id, g4.id]);

    // 拖动自身或无效 ID 时返回 false 且顺序不变
    expect(store.moveConfigGroup(g1.id, g1.id, "before")).toBe(false);
    expect(store.moveConfigGroup("", g1.id, "before")).toBe(false);
    expect(store.moveConfigGroup(g1.id, "not_exist", "after")).toBe(false);
    expect(store.moveConfigGroup("not_exist", g1.id, "before")).toBe(false);
    expect(store.configGroups.map((g) => g.id)).toEqual([g1.id, g2.id, g3.id, g4.id]);

    // 向前拖动插入：将 g4 插入到 g2 之前 (before) -> [g1, g4, g2, g3]
    expect(store.moveConfigGroup(g4.id, g2.id, "before")).toBe(true);
    expect(store.configGroups.map((g) => g.id)).toEqual([g1.id, g4.id, g2.id, g3.id]);

    // 向前拖动插入：将 g3 插入到 g1 之后 (after) -> [g1, g3, g4, g2]
    expect(store.moveConfigGroup(g3.id, g1.id, "after")).toBe(true);
    expect(store.configGroups.map((g) => g.id)).toEqual([g1.id, g3.id, g4.id, g2.id]);

    // 向后拖动插入：将 g1 插入到 g4 之前 (before) -> [g3, g1, g4, g2]
    expect(store.moveConfigGroup(g1.id, g4.id, "before")).toBe(true);
    expect(store.configGroups.map((g) => g.id)).toEqual([g3.id, g1.id, g4.id, g2.id]);

    // 向后拖动插入：将 g3 插入到 g2 之后 (after) -> [g1, g4, g2, g3]
    expect(store.moveConfigGroup(g3.id, g2.id, "after")).toBe(true);
    expect(store.configGroups.map((g) => g.id)).toEqual([g1.id, g4.id, g2.id, g3.id]);

    // 持久化恢复验证
    setActivePinia(createPinia());
    const freshStore = useConfigStore();
    freshStore.loadConfig();
    expect(freshStore.configGroups.map((g) => g.id)).toEqual([g1.id, g4.id, g2.id, g3.id]);
  });

  it("importConfigs 支持合并去重（按 ID/同名复用分组）与覆盖替换", () => {
    storage.clear();
    setActivePinia(createPinia());
    const store = useConfigStore();
    store.loadConfig();

    const g1 = store.createConfigGroup("主力")!;
    store.handleSaveConfigItem({
      name: "账号A",
      baseUrl: "https://api.a.com",
      apiKey: "sk-a",
      modelName: "gpt-4o",
      groupId: g1.id,
    });

    // 合并：同名分组复用，重复账号跳过，新账号导入并映射到已有分组
    const mergeRes = store.importConfigs(
      {
        groups: [
          { id: "ext_g1", name: "主力" },
          { id: "ext_g2", name: "备用" },
        ],
        items: [
          {
            id: "dup_item",
            name: "账号A",
            baseUrl: "https://api.a.com",
            apiKey: "sk-a",
            modelName: "gpt-4o",
            groupId: "ext_g1",
          },
          {
            id: "new_item",
            name: "账号B",
            baseUrl: "https://api.b.com",
            apiKey: "sk-b",
            modelName: "claude-3-7-sonnet",
            groupId: "ext_g2",
          },
        ],
      },
      "merge"
    );

    expect(mergeRes).toEqual({ addedGroups: 1, addedItems: 1, skippedItems: 1 });
    expect(store.configGroups.map((g) => g.name)).toEqual(["主力", "备用"]);
    expect(store.configList).toHaveLength(2);

    // 覆盖：完全替换分组与账号
    const overwriteRes = store.importConfigs(
      {
        groups: [{ id: "only_g", name: "全新分组" }],
        items: [
          {
            id: "only_i",
            name: "全新账号",
            baseUrl: "https://api.new.com",
            apiKey: "sk-new",
            groupId: "only_g",
          },
        ],
      },
      "overwrite"
    );
    expect(overwriteRes).toEqual({ addedGroups: 1, addedItems: 1, skippedItems: 0 });
    expect(store.configGroups.map((g) => g.name)).toEqual(["全新分组"]);
    expect(store.configList.map((c) => c.name)).toEqual(["全新账号"]);
  });
});

describe("复制配置项 duplicateConfigItem 测试套件", () => {
  it("复制配置时在原项正下方生成完全相同的副本并在名称末尾添加递增序号", () => {
    storage.clear();
    setActivePinia(createPinia());
    const store = useConfigStore();
    store.loadConfig();

    const group = store.createConfigGroup("主力分组")!;
    const itemA: ConfigItem = {
      id: "cfg_a",
      name: "bl_大概率不降智0039",
      baseUrl: "https://beiluoxi.top",
      apiKey: "sk-c-749d",
      apiFormat: "responses",
      modelName: "gpt-6.2-sol",
      reasoningEffort: "medium",
      stream: false,
      isCustomModel: true,
      groupId: group.id,
      createdAt: 1000,
      updatedAt: 1000,
    };
    const itemB: ConfigItem = {
      id: "cfg_b",
      name: "bl_不降智0055",
      baseUrl: "https://beiluoxi.top",
      apiKey: "sk-d-cb88",
      apiFormat: "chat_completions",
      modelName: "gpt-6.2-sol",
      reasoningEffort: "high",
      stream: true,
      createdAt: 1000,
      updatedAt: 1000,
    };
    store.configList = [itemA, itemB];
    store.applyConfig(itemA);

    // 第一次复制 itemA：插入到 itemA 正下方，名称末尾加 (1)
    const copy1 = store.duplicateConfigItem("cfg_a");
    expect(copy1).not.toBeNull();
    expect(copy1!.id).not.toBe("cfg_a");
    expect(copy1!.name).toBe("bl_大概率不降智0039 (1)");
    expect(copy1!.baseUrl).toBe(itemA.baseUrl);
    expect(copy1!.apiKey).toBe(itemA.apiKey);
    expect(copy1!.apiFormat).toBe(itemA.apiFormat);
    expect(copy1!.modelName).toBe(itemA.modelName);
    expect(copy1!.reasoningEffort).toBe(itemA.reasoningEffort);
    expect(copy1!.stream).toBe(itemA.stream);
    expect(copy1!.isCustomModel).toBe(true);
    expect(copy1!.groupId).toBe(group.id);
    expect(store.configList.map((c) => c.id)).toEqual(["cfg_a", copy1!.id, "cfg_b"]);
    expect(store.activeConfigId).toBe("cfg_a");

    // 再次复制原 itemA：自动跳过 (1) 生成 (2)，插入到 itemA 正下方
    const copy2 = store.duplicateConfigItem("cfg_a");
    expect(copy2).not.toBeNull();
    expect(copy2!.name).toBe("bl_大概率不降智0039 (2)");
    expect(store.configList.map((c) => c.id)).toEqual(["cfg_a", copy2!.id, copy1!.id, "cfg_b"]);

    // 复制已有序号的副本 copy1：自动递增并避开已存在的 (2)，生成 (3)
    const copy3 = store.duplicateConfigItem(copy1!.id);
    expect(copy3).not.toBeNull();
    expect(copy3!.name).toBe("bl_大概率不降智0039 (3)");
    expect(store.configList.map((c) => c.id)).toEqual([
      "cfg_a",
      copy2!.id,
      copy1!.id,
      copy3!.id,
      "cfg_b",
    ]);

    // 持久化校验
    const persisted = JSON.parse(storage.get(CONFIG_LIST_STORAGE_KEY)!) as ConfigItem[];
    expect(persisted.map((c) => c.name)).toEqual([
      "bl_大概率不降智0039",
      "bl_大概率不降智0039 (2)",
      "bl_大概率不降智0039 (1)",
      "bl_大概率不降智0039 (3)",
      "bl_不降智0055",
    ]);

    // 不存在的 ID 返回 null 且列表不变
    expect(store.duplicateConfigItem("non-existent-id")).toBeNull();
    expect(store.configList).toHaveLength(5);
  });
});

describe("根级混合自由排序 moveConfigRootEntry 测试套件", () => {
  it("支持配置项与分组无限制混合换位、跨组拖出并持久化恢复", () => {
    storage.clear();
    setActivePinia(createPinia());
    const store = useConfigStore();
    store.loadConfig();

    const g1 = store.createConfigGroup("分组1")!;
    const g2 = store.createConfigGroup("分组2")!;

    store.handleSaveConfigItem({
      name: "组内1",
      baseUrl: "https://api.in1.com",
      apiKey: "sk-in1",
      modelName: "gpt-4o",
      groupId: g1.id,
    });
    const in1Id = store.configList[0].id;

    store.handleSaveConfigItem({
      name: "根配置A",
      baseUrl: "https://api.a.com",
      apiKey: "sk-a",
      modelName: "gpt-4o",
    });
    const rootAId = store.configList[1].id;

    store.handleSaveConfigItem({
      name: "根配置B",
      baseUrl: "https://api.b.com",
      apiKey: "sk-b",
      modelName: "gpt-4o",
    });
    const rootBId = store.configList[2].id;

    // 初始顺序：g1, g2, rootA, rootB
    expect(store.configRootOrder).toEqual([
      { type: "group", id: g1.id },
      { type: "group", id: g2.id },
      { type: "item", id: rootAId },
      { type: "item", id: rootBId },
    ]);

    // 1. 将 rootB 拖到 g1 上方
    expect(
      store.moveConfigRootEntry(
        { type: "item", id: rootBId },
        { type: "group", id: g1.id },
        "before"
      )
    ).toBe(true);
    expect(store.configRootOrder).toEqual([
      { type: "item", id: rootBId },
      { type: "group", id: g1.id },
      { type: "group", id: g2.id },
      { type: "item", id: rootAId },
    ]);

    // 2. 将 g2 拖到 rootA 下方
    expect(
      store.moveConfigRootEntry(
        { type: "group", id: g2.id },
        { type: "item", id: rootAId },
        "after"
      )
    ).toBe(true);
    expect(store.configRootOrder).toEqual([
      { type: "item", id: rootBId },
      { type: "group", id: g1.id },
      { type: "item", id: rootAId },
      { type: "group", id: g2.id },
    ]);

    // 3. 将组内项 in1 直接拖到 g1 之前（自动移出分组并定位到 g1 上方）
    expect(
      store.moveConfigRootEntry(
        { type: "item", id: in1Id },
        { type: "group", id: g1.id },
        "before"
      )
    ).toBe(true);
    expect(store.configList.find((c) => c.id === in1Id)?.groupId).toBeUndefined();
    expect(store.configRootOrder).toEqual([
      { type: "item", id: rootBId },
      { type: "item", id: in1Id },
      { type: "group", id: g1.id },
      { type: "item", id: rootAId },
      { type: "group", id: g2.id },
    ]);

    // 4. 复制根级配置 rootA，副本紧跟在 rootA 正下方
    const duplicated = store.duplicateConfigItem(rootAId)!;
    expect(store.configRootOrder).toEqual([
      { type: "item", id: rootBId },
      { type: "item", id: in1Id },
      { type: "group", id: g1.id },
      { type: "item", id: rootAId },
      { type: "item", id: duplicated.id },
      { type: "group", id: g2.id },
    ]);

    // 5. 持久化恢复验证
    setActivePinia(createPinia());
    const freshStore = useConfigStore();
    freshStore.loadConfig();
    expect(freshStore.configRootOrder).toEqual([
      { type: "item", id: rootBId },
      { type: "item", id: in1Id },
      { type: "group", id: g1.id },
      { type: "item", id: rootAId },
      { type: "item", id: duplicated.id },
      { type: "group", id: g2.id },
    ]);
  });

  it("importConfigs 支持在覆盖与合并模式下保留自定义 rootOrder", () => {
    storage.clear();
    setActivePinia(createPinia());
    const store = useConfigStore();
    store.loadConfig();

    store.importConfigs(
      {
        groups: [{ id: "g_ext", name: "外部组" }],
        items: [
          {
            id: "i_ext_1",
            name: "外部根配置",
            baseUrl: "https://api.ext1.com",
            apiKey: "sk-ext1",
          },
          {
            id: "i_ext_2",
            name: "外部组内配置",
            baseUrl: "https://api.ext2.com",
            apiKey: "sk-ext2",
            groupId: "g_ext",
          },
        ],
        rootOrder: [
          { type: "item", id: "i_ext_1" },
          { type: "group", id: "g_ext" },
        ],
      },
      "overwrite"
    );

    expect(store.configRootOrder).toEqual([
      { type: "item", id: "i_ext_1" },
      { type: "group", id: "g_ext" },
    ]);
  });
});

describe("测试进行中保存与更新当前配置测试套件", () => {
  it("测试进行中时，未保存配置可通过 save-current 正常保存到配置列表且不影响正在运行的配置", () => {
    storage.clear();
    setActivePinia(createPinia());
    const store = useConfigStore();
    const probeStore = useProbeTestStore();
    store.loadConfig();

    store.probeConfig.baseUrl = "https://api.running.com";
    store.probeConfig.apiKey = "sk-running-123";
    store.probeConfig.modelName = "gpt-4o";
    probeStore.isRunning = true;

    expect(store.canSaveCurrent).toBe(true);
    store.openSaveCurrentModal();
    expect(store.configEditModalMode).toBe("save-current");

    store.handleSaveConfigItem({
      name: "运行中保存的配置",
      baseUrl: "https://api.running.com",
      apiKey: "sk-running-123",
      apiFormat: "chat_completions",
      modelName: "gpt-4o",
      reasoningEffort: "high",
      stream: true,
    });

    expect(store.configList).toHaveLength(1);
    expect(store.configList[0].name).toBe("运行中保存的配置");
    expect(store.activeConfigId).toBe(store.configList[0].id);
    expect(store.activeConfigName).toBe("运行中保存的配置");
    expect(store.probeConfig.baseUrl).toBe("https://api.running.com");
    expect(store.probeConfig.apiKey).toBe("sk-running-123");
    expect(store.probeConfig.modelName).toBe("gpt-4o");
  });

  it("save-current 模式下在弹窗内改用不同凭据新建预设时，成功入库但不误绑定 activeConfigId 且不改动运行中配置", () => {
    storage.clear();
    setActivePinia(createPinia());
    const store = useConfigStore();
    const probeStore = useProbeTestStore();
    store.loadConfig();

    store.probeConfig.baseUrl = "https://api.running.com";
    store.probeConfig.apiKey = "sk-running-123";
    store.probeConfig.modelName = "gpt-4o";
    probeStore.isRunning = true;

    store.openSaveCurrentModal();
    store.handleSaveConfigItem({
      name: "弹窗改凭据后的配置",
      baseUrl: "https://api.other.com",
      apiKey: "sk-other-456",
      apiFormat: "chat_completions",
      modelName: "claude-3-7-sonnet",
      reasoningEffort: "high",
      stream: true,
    });

    expect(store.configList).toHaveLength(1);
    expect(store.configList[0].name).toBe("弹窗改凭据后的配置");
    expect(store.activeConfigId).toBeNull();
    expect(store.activeConfigName).toBe("");
    expect(store.probeConfig.baseUrl).toBe("https://api.running.com");
    expect(store.probeConfig.apiKey).toBe("sk-running-123");
    expect(store.probeConfig.modelName).toBe("gpt-4o");
  });

  it("测试进行中时，已保存配置修改参数后可调用 updateCurrentConfig 直接更新并持久化", () => {
    storage.clear();
    setActivePinia(createPinia());
    const store = useConfigStore();
    const probeStore = useProbeTestStore();
    store.loadConfig();

    const itemA: ConfigItem = {
      id: "cfg_running_update",
      name: "运行中更新测试",
      baseUrl: "https://api.update.com",
      apiKey: "sk-update-123",
      apiFormat: "chat_completions",
      modelName: "gpt-4o",
      reasoningEffort: "high",
      stream: true,
      createdAt: 1000,
      updatedAt: 1000,
    };
    store.configList = [itemA];
    store.applyConfig(itemA);

    store.probeConfig.modelName = "gpt-4.1";
    probeStore.isRunning = true;

    expect(store.isConfigModified).toBe(true);
    expect(store.updateCurrentConfig()).toBe(true);

    expect(store.configList[0].modelName).toBe("gpt-4.1");
    expect(store.probeConfig.modelName).toBe("gpt-4.1");
    const persisted = JSON.parse(storage.get(CONFIG_LIST_STORAGE_KEY)!) as ConfigItem[];
    expect(persisted[0].modelName).toBe("gpt-4.1");
  });
});

describe("Base URL 显隐状态管理", () => {
  it("isBaseUrlVisible 默认为 true，调用 toggleBaseUrlVisibility 后可在 false 与 true 间切换", () => {
    storage.clear();
    setActivePinia(createPinia());
    const store = useConfigStore();

    expect(store.isBaseUrlVisible).toBe(true);

    store.toggleBaseUrlVisibility();
    expect(store.isBaseUrlVisible).toBe(false);

    store.toggleBaseUrlVisibility();
    expect(store.isBaseUrlVisible).toBe(true);
  });
});



