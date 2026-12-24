import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as Vue from "vue";
import { compileScript, parse } from "@vue/compiler-sfc";
import { ModuleKind, ScriptTarget, transpileModule } from "typescript";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const componentPath = fileURLToPath(new URL("./PelicanPromptBox.vue", import.meta.url));
const descriptor = parse(readFileSync(componentPath, "utf8"), { filename: componentPath }).descriptor;
const compiled = compileScript(descriptor, { id: "pelican-prompt-box-test", inlineTemplate: true });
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
    if (name === "@lucide/vue") {
      return new Proxy({}, { get: () => IconStub });
    }
    if (name === "../../composables/useClipboard") {
      return { useClipboard: () => ({ copied: Vue.ref(false), copy: vi.fn() }) };
    }
    if (name === "../../composables/useConfirm") {
      return { useConfirm: () => ({ confirm: vi.fn().mockResolvedValue(false) }) };
    }
    if (name === "../../stores/pelicanTest") {
      return { DEFAULT_PELICAN_PROMPT: "default prompt" };
    }
    if (name === "../../data/pelicanPresets") {
      return { PELICAN_PRESETS: [{ id: "default", name: "默认", prompt: "default prompt" }] };
    }
    return undefined;
  },
  componentModule,
  componentModule.exports,
);
const PelicanPromptBox = componentModule.exports.default;

class TestElement {
  readonly __v_skip = true;
  children: TestElement[] = [];
  parent: TestElement | null = null;
  props: Record<string, unknown> = {};
  text = "";
  rect = { left: 620, right: 680, top: 200, bottom: 222, width: 60, height: 22 };
  offsetHeight = 172;

  constructor(readonly tag: string) {}

  getBoundingClientRect() {
    return this.rect;
  }

  contains(target: unknown): boolean {
    if (target === this) return true;
    return this.children.some((child) => child.contains(target));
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

describe("PelicanPromptBox 预设下拉定位", () => {
  let bodyEl: TestElement;

  beforeEach(() => {
    bodyEl = new TestElement("body");
    vi.stubGlobal("document", {
      documentElement: { clientWidth: 769, clientHeight: 548 },
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    });
    vi.stubGlobal("window", {
      innerWidth: 780,
      innerHeight: 560,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("出现纵向滚动条时按 clientWidth 计算 right，与按钮右侧对齐", async () => {
    const root = new TestElement("div");
    const app = createTestRenderer(bodyEl).createApp({
      render: () => Vue.h(PelicanPromptBox),
    });
    app.mount(root);

    const trigger = findAll(root, (n) => hasClass(n, "preset"))[0];
    (trigger.props.onClick as (e: unknown) => void)({ stopPropagation: vi.fn() });
    await Vue.nextTick();

    const menu = findAll(bodyEl, (n) => hasClass(n, "preset-dropdown-menu"))[0];
    const style = menu.props.style as Record<string, string>;
    // 769 - 680 = 89px（不含 11px 滚动条，而非 780 - 680 = 100px）
    expect(style.right).toBe("89px");
    expect(style.top).toBe("226px");
    expect(style.bottom).toBe("auto");

    app.unmount();
  });

  it("向上展开且存在横向滚动条时按 clientHeight 计算 bottom", async () => {
    const root = new TestElement("div");
    const app = createTestRenderer(bodyEl).createApp({
      render: () => Vue.h(PelicanPromptBox),
    });
    app.mount(root);

    const wrapper = findAll(root, (n) => hasClass(n, "preset-wrapper"))[0];
    wrapper.rect = { left: 620, right: 680, top: 480, bottom: 502, width: 60, height: 22 };

    const trigger = findAll(root, (n) => hasClass(n, "preset"))[0];
    (trigger.props.onClick as (e: unknown) => void)({ stopPropagation: vi.fn() });
    await Vue.nextTick();

    const menu = findAll(bodyEl, (n) => hasClass(n, "preset-dropdown-menu"))[0];
    const style = menu.props.style as Record<string, string>;
    // 548 - 480 + 4 = 72px（不含 12px 横向滚动条，而非 560 - 480 + 4 = 84px）
    expect(style.right).toBe("89px");
    expect(style.bottom).toBe("72px");
    expect(style.top).toBe("auto");

    app.unmount();
  });
});
