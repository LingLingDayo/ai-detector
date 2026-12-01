import { describe, expect, it } from "vitest";
import * as Vue from "vue";
import { compileScript, parse } from "@vue/compiler-sfc";
import { ModuleKind, ScriptTarget, transpileModule } from "typescript";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const componentPath = fileURLToPath(new URL("./SegmentedControl.vue", import.meta.url));
const descriptor = parse(readFileSync(componentPath, "utf8"), { filename: componentPath }).descriptor;
const compiled = compileScript(descriptor, { id: "segmented-control-test", inlineTemplate: true });
const output = transpileModule(compiled.content, {
  compilerOptions: { module: ModuleKind.CommonJS, target: ScriptTarget.ES2022 },
}).outputText;

const componentModule = { exports: {} as { default: Vue.Component } };
new Function("require", "module", "exports", output)(
  (name: string) => (name === "vue" ? Vue : undefined),
  componentModule,
  componentModule.exports,
);
const SegmentedControl = componentModule.exports.default;

class TestElement {
  readonly __v_skip = true;
  children: TestElement[] = [];
  parent: TestElement | null = null;
  props: Record<string, unknown> = {};
  text = "";

  constructor(readonly tag: string) {}
}

function createTestRenderer() {
  return Vue.createRenderer<TestElement, TestElement>({
    createElement: (tag) => new TestElement(tag),
    createText: (text) => {
      const el = new TestElement("#text");
      el.text = text;
      return el;
    },
    createComment: () => new TestElement("#comment"),
    setText: (el, text) => {
      el.text = text;
    },
    setElementText: (el, text) => {
      el.text = text;
    },
    insert: (el, parent, anchor) => {
      el.parent = parent;
      const idx = anchor ? parent.children.indexOf(anchor) : -1;
      if (idx >= 0) parent.children.splice(idx, 0, el);
      else parent.children.push(el);
    },
    remove: (el) => {
      if (!el.parent) return;
      const idx = el.parent.children.indexOf(el);
      if (idx >= 0) el.parent.children.splice(idx, 1);
      el.parent = null;
    },
    parentNode: (el) => el.parent,
    nextSibling: (el) => {
      if (!el.parent) return null;
      const idx = el.parent.children.indexOf(el);
      return idx >= 0 ? el.parent.children[idx + 1] ?? null : null;
    },
    patchProp: (el, key, _prev, next) => {
      if (next === undefined || next === null) delete el.props[key];
      else el.props[key] = next;
    },
  });
}

function collectDividers(root: TestElement): TestElement[] {
  const result: TestElement[] = [];
  const walk = (node: TestElement) => {
    const classes = String(node.props.class ?? "").split(/\s+/);
    if (classes.includes("segment-divider")) result.push(node);
    node.children.forEach(walk);
  };
  walk(root);
  return result;
}

function hasClass(el: TestElement, name: string): boolean {
  return String(el.props.class ?? "").split(/\s+/).includes(name);
}

describe("SegmentedControl 分隔线显隐逻辑", () => {
  const options = [
    { value: "probe", label: "模型测试" },
    { value: "pelican", label: "鹈鹕测试" },
    { value: "candy", label: "糖果测试" },
    { value: "connection", label: "连接测试" },
  ];

  it("选中项紧邻的分隔线应保持占位并标记为 is-hidden", async () => {
    const active = Vue.ref("probe");
    const root = new TestElement("div");
    const app = createTestRenderer().createApp({
      render: () =>
        Vue.h(SegmentedControl, {
          modelValue: active.value,
          options,
          showDividers: true,
        }),
    });
    app.mount(root);

    let dividers = collectDividers(root);
    expect(dividers).toHaveLength(3);
    expect(dividers.map((d) => hasClass(d, "is-hidden"))).toEqual([true, false, false]);

    active.value = "pelican";
    await Vue.nextTick();
    dividers = collectDividers(root);
    expect(dividers).toHaveLength(3);
    expect(dividers.map((d) => hasClass(d, "is-hidden"))).toEqual([true, true, false]);

    active.value = "connection";
    await Vue.nextTick();
    dividers = collectDividers(root);
    expect(dividers).toHaveLength(3);
    expect(dividers.map((d) => hasClass(d, "is-hidden"))).toEqual([false, false, true]);

    app.unmount();
  });
});
