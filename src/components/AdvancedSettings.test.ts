import { afterEach, describe, expect, it, vi } from "vitest";
import * as Vue from "vue";
import * as icons from "@lucide/vue";
import { compileScript, parse } from "@vue/compiler-sfc";
import { ModuleKind, ScriptTarget, transpileModule } from "typescript";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

function compileSfc(relativePath: string, id: string, deps: Record<string, unknown>): Vue.Component {
  const componentPath = fileURLToPath(new URL(relativePath, import.meta.url));
  const descriptor = parse(readFileSync(componentPath, "utf8"), { filename: componentPath }).descriptor;
  const compiled = compileScript(descriptor, { id, inlineTemplate: true });
  const output = transpileModule(compiled.content, {
    compilerOptions: { module: ModuleKind.CommonJS, target: ScriptTarget.ES2022 },
  }).outputText;

  const componentModule = { exports: {} as { default: Vue.Component } };
  new Function("require", "module", "exports", output)(
    (name: string) => deps[name],
    componentModule,
    componentModule.exports
  );
  return componentModule.exports.default;
}

const SegmentedControl = compileSfc("./common/SegmentedControl.vue", "segmented-control-dep", {
  vue: Vue,
});
const AdvancedSettings = compileSfc("./AdvancedSettings.vue", "advanced-settings-test", {
  vue: Vue,
  "@lucide/vue": icons,
  "./common": { SegmentedControl },
});

class TestElement {
  readonly __v_skip = true;
  children: TestElement[] = [];
  parent: TestElement | null = null;
  props: Record<string, unknown> = {};
  text = "";

  constructor(readonly tag: string) {}

  findById(id: string): TestElement | null {
    if (this.props.id === id) return this;
    for (const child of this.children) {
      const found = child.findById(id);
      if (found) return found;
    }
    return null;
  }

  findByClass(className: string): TestElement | null {
    if (this.hasClass(className)) return this;
    for (const child of this.children) {
      const found = child.findByClass(className);
      if (found) return found;
    }
    return null;
  }

  findAllByClass(className: string): TestElement[] {
    const result: TestElement[] = [];
    if (this.hasClass(className)) result.push(this);
    for (const child of this.children) {
      result.push(...child.findAllByClass(className));
    }
    return result;
  }

  hasClass(className: string): boolean {
    return String(this.props.class ?? "")
      .split(/\s+/)
      .filter(Boolean)
      .includes(className);
  }

  getText(): string {
    if (this.tag === "#text") return this.text;
    return this.text + this.children.map((child) => child.getText()).join("");
  }
}

let app: Vue.App | undefined;
let rootElement: TestElement | undefined;

function mountAdvancedSettings(props: {
  isOpen: boolean;
  apiFormat: string;
  stream?: boolean;
  disabled?: boolean;
  summary?: string;
  "onUpdate:isOpen"?: (value: boolean) => void;
  "onUpdate:apiFormat"?: (value: string) => void;
  "onUpdate:stream"?: (value: boolean) => void;
}): TestElement {
  rootElement = new TestElement("div");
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
    patchProp: (node, key, _prev, value) => {
      if (value === undefined || value === null) delete node.props[key];
      else node.props[key] = value;
    },
    insert: (node, parent, anchor = null) => {
      if (node.parent) {
        const idx = node.parent.children.indexOf(node);
        if (idx !== -1) node.parent.children.splice(idx, 1);
      }
      const index = anchor ? parent.children.indexOf(anchor) : -1;
      parent.children.splice(index < 0 ? parent.children.length : index, 0, node);
      node.parent = parent;
    },
    remove: (node) => {
      if (node.parent) {
        const idx = node.parent.children.indexOf(node);
        if (idx !== -1) node.parent.children.splice(idx, 1);
      }
      node.parent = null;
    },
    parentNode: (node) => node.parent,
    nextSibling: (node) => {
      if (!node.parent) return null;
      const idx = node.parent.children.indexOf(node);
      return idx >= 0 && idx + 1 < node.parent.children.length
        ? node.parent.children[idx + 1]
        : null;
    },
  });

  app = renderer.createApp(AdvancedSettings, props);
  app.mount(rootElement);
  return rootElement;
}

afterEach(() => {
  app?.unmount();
  app = undefined;
  rootElement = undefined;
});

describe("AdvancedSettings 组件交互与状态渲染测试", () => {
  it("收起状态下正确设置无障碍属性与摘要标签，同步模式高亮 is-accent", () => {
    const root = mountAdvancedSettings({
      isOpen: false,
      apiFormat: "responses",
      stream: false,
    });

    const trigger = root.findById("toggle-advanced");
    const panel = root.findById("advanced-panel");
    const summary = root.findById("settings-summary");
    const endpointChip = root.findByClass("summary-endpoint");
    const modeChip = root.findByClass("summary-mode");

    expect(trigger?.props["aria-expanded"]).toBe(false);
    expect(trigger?.hasClass("is-open")).toBe(false);
    expect(panel?.hasClass("is-open")).toBe(false);
    expect(panel?.props["aria-hidden"]).toBe(true);
    expect(summary?.hasClass("is-muted")).toBe(false);
    expect(endpointChip?.getText()).toBe("/v1/responses");
    expect(modeChip?.getText()).toBe("同步请求");
    expect(modeChip?.hasClass("is-accent")).toBe(true);
  });

  it("点击触发按钮可切换展开状态并触发 update:isOpen", () => {
    const onToggle = vi.fn();
    const closedRoot = mountAdvancedSettings({
      isOpen: false,
      apiFormat: "chat_completions",
      stream: true,
      "onUpdate:isOpen": onToggle,
    });

    (closedRoot.findById("toggle-advanced")?.props.onClick as (() => void) | undefined)?.();
    expect(onToggle).toHaveBeenNthCalledWith(1, true);

    app?.unmount();

    const openRoot = mountAdvancedSettings({
      isOpen: true,
      apiFormat: "chat_completions",
      stream: true,
      "onUpdate:isOpen": onToggle,
    });
    expect(openRoot.findById("toggle-advanced")?.props["aria-expanded"]).toBe(true);
    expect(openRoot.findById("advanced-panel")?.hasClass("is-open")).toBe(true);
    expect(openRoot.findById("settings-summary")?.hasClass("is-muted")).toBe(true);

    (openRoot.findById("toggle-advanced")?.props.onClick as (() => void) | undefined)?.();
    expect(onToggle).toHaveBeenNthCalledWith(2, false);
  });

  it("展开状态下正确展示各接口协议提示与超时提示", () => {
    const cases = [
      { apiFormat: "responses", stream: true, formatHint: "OpenAI Responses", timeoutHint: "首包超时 90s" },
      { apiFormat: "chat_completions", stream: false, formatHint: "OpenAI Chat", timeoutHint: "全量超时 240s" },
      { apiFormat: "anthropic", stream: true, formatHint: "Anthropic Messages", timeoutHint: "首包超时 90s" },
    ];

    for (const item of cases) {
      const root = mountAdvancedSettings({
        isOpen: true,
        apiFormat: item.apiFormat,
        stream: item.stream,
      });

      const hints = root.findAllByClass("field-hint").map((node) => node.getText().trim());
      expect(hints).toEqual([item.formatHint, item.timeoutHint]);

      app?.unmount();
    }
  });

  it("点击请求接口与请求模式分段选项触发对应事件，禁用态下不触发", () => {
    const onApiFormat = vi.fn();
    const onStream = vi.fn();

    const root = mountAdvancedSettings({
      isOpen: true,
      apiFormat: "chat_completions",
      stream: true,
      "onUpdate:apiFormat": onApiFormat,
      "onUpdate:stream": onStream,
    });

    const segments = root.findAllByClass("segment");
    expect(segments).toHaveLength(5);

    const anthropicSegment = segments.find((s) => s.getText().includes("/v1/messages"));
    const syncSegment = segments.find((s) => s.getText().includes("同步请求"));

    (anthropicSegment?.props.onClick as (() => void) | undefined)?.();
    (syncSegment?.props.onClick as (() => void) | undefined)?.();

    expect(onApiFormat).toHaveBeenCalledWith("anthropic");
    expect(onStream).toHaveBeenCalledWith(false);

    app?.unmount();

    const disabledRoot = mountAdvancedSettings({
      isOpen: true,
      apiFormat: "chat_completions",
      stream: true,
      disabled: true,
      "onUpdate:apiFormat": onApiFormat,
      "onUpdate:stream": onStream,
    });

    const disabledSegments = disabledRoot.findAllByClass("segment");
    const disabledResponses = disabledSegments.find((s) => s.getText().includes("/v1/responses"));
    const disabledSync = disabledSegments.find((s) => s.getText().includes("同步请求"));

    (disabledResponses?.props.onClick as (() => void) | undefined)?.();
    (disabledSync?.props.onClick as (() => void) | undefined)?.();

    expect(onApiFormat).toHaveBeenCalledTimes(1);
    expect(onStream).toHaveBeenCalledTimes(1);
  });
});
