import { afterEach, describe, expect, it, vi } from "vitest";
import * as Vue from "vue";
import * as icons from "@lucide/vue";
import { compileScript, parse } from "@vue/compiler-sfc";
import { ModuleKind, ScriptTarget, transpileModule } from "typescript";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const componentPath = fileURLToPath(new URL("./ConfigCardHeader.vue", import.meta.url));
const descriptor = parse(readFileSync(componentPath, "utf8"), { filename: componentPath }).descriptor;
const compiled = compileScript(descriptor, { id: "config-card-header-test", inlineTemplate: true });
const output = transpileModule(compiled.content, {
  compilerOptions: { module: ModuleKind.CommonJS, target: ScriptTarget.ES2022 },
}).outputText;
const componentModule = { exports: {} as { default: Vue.Component } };
const dependencies: Record<string, unknown> = {
  vue: Vue,
  "@lucide/vue": icons,
};
new Function("require", "module", "exports", output)(
  (name: string) => dependencies[name],
  componentModule,
  componentModule.exports
);
const ConfigCardHeader = componentModule.exports.default;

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
    if (String(this.props.class ?? "").split(/\s+/).includes(className)) return this;
    for (const child of this.children) {
      const found = child.findByClass(className);
      if (found) return found;
    }
    return null;
  }

  getText(): string {
    if (this.tag === "#text") return this.text;
    return this.text + this.children.map((child) => child.getText()).join("");
  }
}

let app: Vue.App | undefined;
let rootElement: TestElement | undefined;

function mountHeader(props: {
  activeConfigName?: string;
  isCurrentConfigSaved: boolean;
  isConfigModified: boolean;
  isJustUpdated: boolean;
  onSave?: () => void;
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

  app = renderer.createApp(ConfigCardHeader, props);
  app.mount(rootElement);
  return rootElement;
}

afterEach(() => {
  app?.unmount();
  app = undefined;
  rootElement = undefined;
});

describe("ConfigCardHeader 保存/更新按钮交互测试", () => {
  it("未保存状态下渲染「保存」按钮且可点击触发 save 事件", () => {
    const onSave = vi.fn();
    const root = mountHeader({
      isCurrentConfigSaved: false,
      isConfigModified: false,
      isJustUpdated: false,
      onSave,
    });

    const saveBtn = root.findById("btn-save-config");
    expect(saveBtn).not.toBeNull();
    expect(saveBtn?.getText()).toContain("保存");
    expect(Boolean(saveBtn?.props.disabled)).toBe(false);

    (saveBtn?.props.onClick as (() => void) | undefined)?.();
    expect(onSave).toHaveBeenCalledTimes(1);
  });

  it("已修改状态下渲染「更新」按钮且可点击触发 save 事件", () => {
    const onSave = vi.fn();
    const root = mountHeader({
      activeConfigName: "配置A",
      isCurrentConfigSaved: false,
      isConfigModified: true,
      isJustUpdated: false,
      onSave,
    });

    const saveBtn = root.findById("btn-save-config");
    expect(saveBtn).not.toBeNull();
    expect(saveBtn?.getText()).toContain("更新");
    expect(Boolean(saveBtn?.props.disabled)).toBe(false);

    (saveBtn?.props.onClick as (() => void) | undefined)?.();
    expect(onSave).toHaveBeenCalledTimes(1);
  });

  it("刚更新成功反馈态下渲染「已更新」且禁用按钮", () => {
    const root = mountHeader({
      activeConfigName: "配置A",
      isCurrentConfigSaved: true,
      isConfigModified: false,
      isJustUpdated: true,
    });

    const saveBtn = root.findById("btn-save-config");
    expect(saveBtn).not.toBeNull();
    expect(saveBtn?.getText()).toContain("已更新");
    expect(Boolean(saveBtn?.props.disabled)).toBe(true);
  });
});

describe("ConfigCardHeader 当前配置标签名称展示测试", () => {
  const longName = "fa_不降智-降智号焚诀-00-超长配置名称";

  it("长名称单独成元素渲染，且 hover 提示保留完整名称", () => {
    const root = mountHeader({
      activeConfigName: longName,
      isCurrentConfigSaved: true,
      isConfigModified: false,
      isJustUpdated: false,
    });

    const tag = root.findByClass("active-config-tag");
    expect(tag).not.toBeNull();
    expect(tag?.props.title).toContain(longName);

    const name = root.findByClass("active-config-name");
    expect(name).not.toBeNull();
    expect(name?.getText()).toBe(longName);
    expect(tag?.children.includes(name!)).toBe(true);
  });

  it("名称元素声明省略与可收缩规则，避免 flex 容器吞掉省略号", () => {
    // 单测环境不渲染 CSS，直接校验源码规则防止省略逻辑回退到 flex 容器
    const source = readFileSync(componentPath, "utf8");
    const nameRule = source.match(/\.active-config-name\s*\{([^}]*)\}/)?.[1] ?? "";
    expect(nameRule).toContain("min-width: 0");
    expect(nameRule).toContain("overflow: hidden");
    expect(nameRule).toContain("text-overflow: ellipsis");
    expect(nameRule).toContain("white-space: nowrap");
  });
});
