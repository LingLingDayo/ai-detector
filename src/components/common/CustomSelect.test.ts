import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as Vue from "vue";
import { compileScript, parse } from "@vue/compiler-sfc";
import { ModuleKind, ScriptTarget, transpileModule } from "typescript";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const componentPath = fileURLToPath(new URL("./CustomSelect.vue", import.meta.url));
const descriptor = parse(readFileSync(componentPath, "utf8"), { filename: componentPath }).descriptor;
const compiled = compileScript(descriptor, { id: "custom-select-test", inlineTemplate: true });
const output = transpileModule(compiled.content, {
  compilerOptions: { module: ModuleKind.CommonJS, target: ScriptTarget.ES2022 },
}).outputText;

const IconStub = Vue.defineComponent({
  name: "IconStub",
  render: () => Vue.h("svg"),
});

const TransitionStub = Vue.defineComponent({
  name: "Transition",
  props: {
    name: { type: String, default: "" },
  },
  setup(_props, { slots }) {
    return () => slots.default?.() ?? null;
  },
});

const componentModule = { exports: {} as { default: Vue.Component } };
new Function("require", "module", "exports", output)(
  (name: string) => {
    if (name === "vue") return { ...Vue, Transition: TransitionStub };
    if (name === "@lucide/vue") return { ChevronDown: IconStub, Check: IconStub };
    return undefined;
  },
  componentModule,
  componentModule.exports,
);
const CustomSelect = componentModule.exports.default;

class TestElement {
  readonly __v_skip = true;
  children: TestElement[] = [];
  parent: TestElement | null = null;
  props: Record<string, unknown> = {};
  text = "";
  rect = { left: 700, right: 794, top: 300, bottom: 328, width: 94, height: 28 };
  customRect: { left: number; right: number; top: number; bottom: number; width: number; height: number } | null = null;
  offsetHeight = 30;

  constructor(readonly tag: string) {}

  get parentElement(): TestElement | null {
    return this.parent;
  }

  getBoundingClientRect() {
    if (this.customRect) return this.customRect;
    if (hasClass(this, "custom-select-dropdown")) {
      return { left: 696, right: 798, top: 296, bottom: 390, width: 102, height: 94 };
    }
    return this.rect;
  }

  scrollIntoView() {}

  querySelectorAll(selector: string): TestElement[] {
    const className = selector.startsWith(".") ? selector.slice(1) : "";
    const result: TestElement[] = [];
    const walk = (node: TestElement) => {
      if (className && hasClass(node, className)) result.push(node);
      node.children.forEach(walk);
    };
    this.children.forEach(walk);
    return result;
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

function textContent(node: TestElement): string {
  return node.text + node.children.map(textContent).join("");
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

describe("CustomSelect descriptionMode", () => {
  const options = [
    { value: "candy", label: "糖果", description: "糖果题原版" },
    { value: "badge", label: "徽章", description: "糖果题变体，可绕过通过关键词匹配的作弊" },
    { value: "dot_matrix", label: "点阵", description: "这是一种专门用来测试 6.3astra 的测试方案" },
  ];

  let bodyEl: TestElement;
  let winAddListener: ReturnType<typeof vi.fn>;
  let winRemoveListener: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    bodyEl = new TestElement("body");
    winAddListener = vi.fn();
    winRemoveListener = vi.fn();
    vi.stubGlobal("document", {
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    });
    vi.stubGlobal("window", {
      innerWidth: 960,
      innerHeight: 720,
      addEventListener: winAddListener,
      removeEventListener: winRemoveListener,
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("默认 inline 模式在触发器和下拉项中内联显示说明且不渲染 tooltip", async () => {
    const root = new TestElement("div");
    const app = createTestRenderer(bodyEl).createApp({
      render: () => Vue.h(CustomSelect, { modelValue: "badge", options }),
    });
    app.mount(root);

    expect(findAll(root, (n) => hasClass(n, "option-desc"))).toHaveLength(1);
    const trigger = findAll(root, (n) => hasClass(n, "custom-select-trigger"))[0];
    (trigger.props.onClick as () => void)();
    await Vue.nextTick();

    expect(findAll(root, (n) => hasClass(n, "option-text-desc"))).toHaveLength(3);
    const optionEls = findAll(root, (n) => hasClass(n, "custom-select-option"));
    (optionEls[0].props.onMouseenter as (e: unknown) => void)({ currentTarget: optionEls[0] });
    await Vue.nextTick();

    expect(findAll(bodyEl, (n) => n.props.role === "tooltip")).toHaveLength(0);
    app.unmount();
  });

  it("tooltip 模式隐藏内联说明，悬停显示对应浮层并在移出或收起时隐藏", async () => {
    const root = new TestElement("div");
    const app = createTestRenderer(bodyEl).createApp({
      render: () =>
        Vue.h(CustomSelect, {
          modelValue: "badge",
          options,
          descriptionMode: "tooltip",
        }),
    });
    app.mount(root);

    expect(findAll(root, (n) => hasClass(n, "option-desc"))).toHaveLength(0);
    const trigger = findAll(root, (n) => hasClass(n, "custom-select-trigger"))[0];
    expect(trigger.props.title).toBe("徽章：糖果题变体，可绕过通过关键词匹配的作弊");

    (trigger.props.onClick as () => void)();
    await Vue.nextTick();

    expect(findAll(root, (n) => hasClass(n, "option-text-desc"))).toHaveLength(0);
    expect(findAll(bodyEl, (n) => n.props.role === "tooltip")).toHaveLength(0);

    const optionEls = findAll(root, (n) => hasClass(n, "custom-select-option"));
    (optionEls[2].props.onMouseenter as (e: unknown) => void)({ currentTarget: optionEls[2] });
    await Vue.nextTick();

    const tooltips = findAll(bodyEl, (n) => n.props.role === "tooltip");
    expect(tooltips).toHaveLength(1);
    expect(textContent(tooltips[0])).toContain("这是一种专门用来测试 6.3astra 的测试方案");
    expect(hasClass(tooltips[0], "is-left")).toBe(true);
    expect((tooltips[0].props.style as Record<string, string>).right).toBe("272px");
    expect(winAddListener).toHaveBeenCalledTimes(2);

    (optionEls[2].props.onMouseleave as () => void)();
    await Vue.nextTick();
    expect(findAll(bodyEl, (n) => n.props.role === "tooltip")).toHaveLength(0);
    expect(winRemoveListener).toHaveBeenCalledTimes(2);

    // 悬停后直接按 Escape 收起下拉时应同步清除浮层与监听
    (optionEls[0].props.onMouseenter as (e: unknown) => void)({ currentTarget: optionEls[0] });
    await Vue.nextTick();
    expect(findAll(bodyEl, (n) => n.props.role === "tooltip")).toHaveLength(1);

    const wrapper = findAll(root, (n) => hasClass(n, "custom-select-wrapper"))[0];
    (wrapper.props.onKeydown as (e: { key: string; preventDefault: () => void }) => void)({
      key: "Escape",
      preventDefault: vi.fn(),
    });
    await Vue.nextTick();
    expect(findAll(bodyEl, (n) => n.props.role === "tooltip")).toHaveLength(0);
    expect(winRemoveListener).toHaveBeenCalledTimes(4);

    app.unmount();
  });

  it("右侧空间更宽时 tooltip 向右弹出", async () => {
    const root = new TestElement("div");
    const app = createTestRenderer(bodyEl).createApp({
      render: () =>
        Vue.h(CustomSelect, {
          modelValue: "candy",
          options,
          descriptionMode: "tooltip",
        }),
    });
    app.mount(root);

    const trigger = findAll(root, (n) => hasClass(n, "custom-select-trigger"))[0];
    (trigger.props.onClick as () => void)();
    await Vue.nextTick();

    const dropdown = findAll(root, (n) => hasClass(n, "custom-select-dropdown"))[0];
    dropdown.customRect = { left: 36, right: 138, top: 196, bottom: 290, width: 102, height: 94 };
    const optionEls = findAll(root, (n) => hasClass(n, "custom-select-option"));
    optionEls[1].rect = { left: 40, right: 134, top: 200, bottom: 228, width: 94, height: 28 };
    (optionEls[1].props.onMouseenter as (e: unknown) => void)({ currentTarget: optionEls[1] });
    await Vue.nextTick();

    const tooltip = findAll(bodyEl, (n) => n.props.role === "tooltip")[0];
    expect(hasClass(tooltip, "is-right")).toBe(true);
    expect((tooltip.props.style as Record<string, string>).left).toBe("146px");
    expect(textContent(tooltip)).toContain("糖果题变体，可绕过通过关键词匹配的作弊");

    app.unmount();
    expect(winRemoveListener).toHaveBeenCalledTimes(2);
  });

  it("出现纵向滚动条时按 clientWidth 定位，避免 tooltip 向左偏移", async () => {
    vi.stubGlobal("document", {
      documentElement: { clientWidth: 949, clientHeight: 720 },
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    });
    const root = new TestElement("div");
    const app = createTestRenderer(bodyEl).createApp({
      render: () =>
        Vue.h(CustomSelect, {
          modelValue: "dot_matrix",
          options,
          descriptionMode: "tooltip",
        }),
    });
    app.mount(root);

    const trigger = findAll(root, (n) => hasClass(n, "custom-select-trigger"))[0];
    (trigger.props.onClick as () => void)();
    await Vue.nextTick();

    const optionEls = findAll(root, (n) => hasClass(n, "custom-select-option"));
    (optionEls[2].props.onMouseenter as (e: unknown) => void)({ currentTarget: optionEls[2] });
    await Vue.nextTick();

    const tooltip = findAll(bodyEl, (n) => n.props.role === "tooltip")[0];
    // 949 - 696 + 8 = 261px（而不是包含 11px 滚动条的 960 - 696 + 8 = 272px）
    expect((tooltip.props.style as Record<string, string>).right).toBe("261px");

    app.unmount();
  });

  it("出现横向滚动条时按 clientHeight 判断下拉上下展开方向", async () => {
    vi.stubGlobal("document", {
      documentElement: { clientWidth: 960, clientHeight: 550 },
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    });
    const root = new TestElement("div");
    const app = createTestRenderer(bodyEl).createApp({
      render: () => Vue.h(CustomSelect, { modelValue: "badge", options }),
    });
    app.mount(root);

    const wrapper = findAll(root, (n) => hasClass(n, "custom-select-wrapper"))[0];
    // window.innerHeight(720) - 328 = 392 >= 230（向下），但 clientHeight(550) - 328 = 222 < 230（应向上）
    wrapper.rect = { left: 700, right: 794, top: 300, bottom: 328, width: 94, height: 28 };
    const trigger = findAll(root, (n) => hasClass(n, "custom-select-trigger"))[0];
    (trigger.props.onClick as () => void)();
    await Vue.nextTick();

    expect(hasClass(wrapper, "placement-top")).toBe(true);
    app.unmount();
  });
});
