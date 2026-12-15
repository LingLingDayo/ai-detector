import { afterEach, describe, expect, it, vi } from "vitest";
import * as Vue from "vue";
import * as icons from "@lucide/vue";
import { compileScript, parse } from "@vue/compiler-sfc";
import { ModuleKind, ScriptTarget, transpileModule } from "typescript";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import * as configHelpers from "../../utils/configHelpers";

const componentPath = fileURLToPath(new URL("./ConfigCredentialFields.vue", import.meta.url));
const descriptor = parse(readFileSync(componentPath, "utf8"), { filename: componentPath }).descriptor;
const compiled = compileScript(descriptor, { id: "config-credential-fields-test", inlineTemplate: true });
const output = transpileModule(compiled.content, {
  compilerOptions: { module: ModuleKind.CommonJS, target: ScriptTarget.ES2022 },
}).outputText;
const componentModule = { exports: {} as { default: Vue.Component } };
const dependencies: Record<string, unknown> = {
  vue: Vue,
  "@lucide/vue": icons,
  "../../utils/configHelpers": configHelpers,
};
new Function("require", "module", "exports", output)(
  (name: string) => dependencies[name],
  componentModule,
  componentModule.exports
);
const ConfigCredentialFields = componentModule.exports.default;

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
}

let app: Vue.App | undefined;
let rootElement: TestElement | undefined;

function mountFields(props: {
  baseUrl: string;
  apiKey: string;
  baseUrlVisible: boolean;
  passwordVisible: boolean;
  disabled: boolean;
  baseUrlCopied: boolean;
  keyCopied: boolean;
  onCopyBaseUrl?: () => void;
  onToggleBaseUrlVisibility?: () => void;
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
      node.props[key] = value;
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
      return idx >= 0 && idx + 1 < node.parent.children.length ? node.parent.children[idx + 1] : null;
    },
  });

  app = renderer.createApp(ConfigCredentialFields, props);
  app.mount(rootElement);
  return rootElement;
}

afterEach(() => {
  app?.unmount();
  app = undefined;
  rootElement = undefined;
});

describe("ConfigCredentialFields Base URL 操作按钮测试", () => {
  it("baseUrlVisible 为 true 时输入框 type 为 url，且点击右侧按钮可触发复制与显隐切换事件", () => {
    const onCopyBaseUrl = vi.fn();
    const onToggleBaseUrlVisibility = vi.fn();

    const root = mountFields({
      baseUrl: "https://api.example.com/v1",
      apiKey: "sk-test",
      baseUrlVisible: true,
      passwordVisible: false,
      disabled: false,
      baseUrlCopied: false,
      keyCopied: false,
      onCopyBaseUrl,
      onToggleBaseUrlVisibility,
    });

    const baseUrlInput = root.findById("base-url");
    expect(baseUrlInput).not.toBeNull();
    expect(baseUrlInput?.props.type).toBe("url");

    const copyBtn = root.findById("copy-base-url");
    expect(copyBtn).not.toBeNull();
    expect(Boolean(copyBtn?.props.disabled)).toBe(false);
    expect(copyBtn?.props.title).toBe("复制 Base URL");
    (copyBtn?.props.onClick as (() => void) | undefined)?.();
    expect(onCopyBaseUrl).toHaveBeenCalledTimes(1);

    const toggleBtn = root.findById("toggle-base-url-visibility");
    expect(toggleBtn).not.toBeNull();
    (toggleBtn?.props.onClick as (() => void) | undefined)?.();
    expect(onToggleBaseUrlVisibility).toHaveBeenCalledTimes(1);
  });

  it("baseUrlVisible 为 false 时输入框 type 为 password", () => {
    const root = mountFields({
      baseUrl: "https://api.example.com/v1",
      apiKey: "sk-test",
      baseUrlVisible: false,
      passwordVisible: false,
      disabled: false,
      baseUrlCopied: false,
      keyCopied: false,
    });

    const baseUrlInput = root.findById("base-url");
    expect(baseUrlInput?.props.type).toBe("password");
  });

  it("baseUrl 为空时禁用复制按钮，baseUrlCopied 为 true 时切换 tooltip 文案", () => {
    const emptyRoot = mountFields({
      baseUrl: "",
      apiKey: "",
      baseUrlVisible: true,
      passwordVisible: false,
      disabled: false,
      baseUrlCopied: false,
      keyCopied: false,
    });
    expect(Boolean(emptyRoot.findById("copy-base-url")?.props.disabled)).toBe(true);

    app?.unmount();
    const copiedRoot = mountFields({
      baseUrl: "https://api.example.com/v1",
      apiKey: "sk-test",
      baseUrlVisible: true,
      passwordVisible: false,
      disabled: false,
      baseUrlCopied: true,
      keyCopied: false,
    });
    const copiedBtn = copiedRoot.findById("copy-base-url");
    expect(Boolean(copiedBtn?.props.disabled)).toBe(false);
    expect(copiedBtn?.props.title).toBe("已复制 URL");
  });
});

describe("ConfigCredentialFields API Key 悬停提示测试", () => {
  it("apiKey 为空或仅空白字符时显示本地保存提示且不包含 localStorage", () => {
    const emptyRoot = mountFields({
      baseUrl: "https://api.example.com/v1",
      apiKey: "",
      baseUrlVisible: true,
      passwordVisible: false,
      disabled: false,
      baseUrlCopied: false,
      keyCopied: false,
    });
    const emptyTitle = String(emptyRoot.findById("api-key")?.props.title ?? "");
    expect(emptyTitle).toBe("API Key 访问凭据，仅保存在本地");
    expect(emptyTitle.toLowerCase()).not.toContain("localstorage");

    app?.unmount();
    const blankRoot = mountFields({
      baseUrl: "https://api.example.com/v1",
      apiKey: "   ",
      baseUrlVisible: true,
      passwordVisible: false,
      disabled: false,
      baseUrlCopied: false,
      keyCopied: false,
    });
    const blankTitle = String(blankRoot.findById("api-key")?.props.title ?? "");
    expect(blankTitle).toBe("API Key 访问凭据，仅保存在本地");
    expect(blankTitle.toLowerCase()).not.toContain("localstorage");
  });

  it("apiKey 已填写时悬停显示前 5 后 4 明文与中间圆点脱敏预览", () => {
    const cases: Array<[string, string]> = [
      ["abcd", "a••••"],
      ["sk-test", "sk••••st"],
      ["sk-123456789", "sk-12••••••6789"],
      ["sk-proj-1234567890abcdef", "sk-pr••••••cdef"],
    ];

    for (const [apiKey, expected] of cases) {
      app?.unmount();
      const root = mountFields({
        baseUrl: "https://api.example.com/v1",
        apiKey,
        baseUrlVisible: true,
        passwordVisible: false,
        disabled: false,
        baseUrlCopied: false,
        keyCopied: false,
      });
      expect(root.findById("api-key")?.props.title).toBe(expected);
    }
  });
});
