import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as Vue from "vue";
import { compileScript, parse } from "@vue/compiler-sfc";
import { ModuleKind, ScriptTarget, transpileModule } from "typescript";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const componentPath = fileURLToPath(new URL("./ModelRouteBadge.vue", import.meta.url));
const descriptor = parse(readFileSync(componentPath, "utf8"), { filename: componentPath }).descriptor;
const compiled = compileScript(descriptor, { id: "model-route-badge-test", inlineTemplate: true });
const output = transpileModule(compiled.content, {
  compilerOptions: { module: ModuleKind.CommonJS, target: ScriptTarget.ES2022 },
}).outputText;

const IconStub = Vue.defineComponent({
  name: "IconStub",
  render: () => Vue.h("svg"),
});

const TransitionStub = Vue.defineComponent({
  name: "Transition",
  props: { name: { type: String, default: "" } },
  setup(_props, { slots }) {
    return () => slots.default?.() ?? null;
  },
});

const componentModule = { exports: {} as { default: Vue.Component } };
new Function("require", "module", "exports", output)(
  (name: string) => {
    if (name === "vue") return { ...Vue, Transition: TransitionStub };
    if (name === "@lucide/vue") return new Proxy({}, { get: () => IconStub });
    if (name === "../../utils/modelRouting") {
      return { getModelRoutingStatus: () => "match" };
    }
    return undefined;
  },
  componentModule,
  componentModule.exports,
);
const ModelRouteBadge = componentModule.exports.default;

class TestElement {
  readonly __v_skip = true;
  children: TestElement[] = [];
  parent: TestElement | null = null;
  props: Record<string, unknown> = {};
  text = "";
  rect = { left: 600, right: 616, top: 450, bottom: 466, width: 16, height: 16 };
  offsetHeight = 128;

  constructor(readonly tag: string) {}

  getBoundingClientRect() {
    return this.rect;
  }
}

function hasClass(el: TestElement, name: string): boolean {
  return String(el.props.class ?? "").split(/\s+/).includes(name);
}

function findAll(root: TestElement, predicate: (node: TestElement) => boolean): TestElement[] {
  const result: TestElement[] = [];
  const walk = (node: TestElement) => {
    if (predicate(node)) result.push(node);
    node.children.forEach(walk);
  };
  walk(root);
  return result;
}

function createTestRenderer(bodyEl: TestElement) {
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
    querySelector: (selector) => (selector === "body" ? bodyEl : null),
    patchProp: (el, key, _prev, next) => {
      if (next === undefined || next === null) delete el.props[key];
      else el.props[key] = next;
    },
  });
}

describe("ModelRouteBadge 浮层定位", () => {
  let bodyEl: TestElement;

  beforeEach(() => {
    bodyEl = new TestElement("body");
    vi.stubGlobal("document", {
      documentElement: { clientWidth: 769, clientHeight: 588 },
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    });
    vi.stubGlobal("window", {
      innerWidth: 780,
      innerHeight: 600,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("出现滚动条时按 clientWidth 与 clientHeight 定位并向上展开", async () => {
    const root = new TestElement("div");
    const app = createTestRenderer(bodyEl).createApp({
      render: () => Vue.h(ModelRouteBadge, { requestedModel: "a", actualModel: "a" }),
    });
    app.mount(root);

    const badge = findAll(root, (n) => hasClass(n, "route-badge"))[0];
    // 纵向空间：588 - 466 = 122 <= 128 + 16（向上展开）
    // 横向夹紧：769 - 270 - 8 = 491px（不含 11px 滚动条，而非 780 - 270 - 8 = 502px）
    // bottom：588 - 450 + 7 = 145px（不含 12px 横向滚动条，而非 600 - 450 + 7 = 157px）
    (badge.props.onFocus as () => void)();
    await Vue.nextTick();
    await Vue.nextTick();

    const tooltip = findAll(bodyEl, (n) => n.props.role === "tooltip")[0];
    const style = tooltip.props.style as Record<string, string>;
    expect(style.left).toBe("491px");
    expect(style.bottom).toBe("145px");
    expect(style.top).toBe("auto");

    app.unmount();
  });
});
