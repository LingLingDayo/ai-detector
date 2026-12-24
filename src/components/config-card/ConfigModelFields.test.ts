import { describe, expect, it, vi } from "vitest";
import * as Vue from "vue";
import { compileScript, parse } from "@vue/compiler-sfc";
import { ModuleKind, ScriptTarget, transpileModule } from "typescript";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import * as constants from "../../constants";

const componentPath = fileURLToPath(new URL("./ConfigModelFields.vue", import.meta.url));
const descriptor = parse(readFileSync(componentPath, "utf8"), { filename: componentPath }).descriptor;
const compiled = compileScript(descriptor, { id: "config-model-fields-test", inlineTemplate: true });
const output = transpileModule(compiled.content, {
  compilerOptions: { module: ModuleKind.CommonJS, target: ScriptTarget.ES2022 },
}).outputText;

const ModelComboboxStub = Vue.defineComponent({
  name: "ModelCombobox",
  props: {
    modelValue: { type: String, default: "" },
  },
  render: () => Vue.h("div", { class: "model-combobox-stub" }),
});

const CustomSelectStub = Vue.defineComponent({
  name: "CustomSelect",
  props: {
    id: { type: String, default: "" },
    modelValue: { type: String, default: "" },
    options: { type: Array, default: () => [] },
    disabled: { type: Boolean, default: false },
  },
  emits: ["update:modelValue"],
  setup(props, { emit }) {
    return () =>
      Vue.h("button", {
        class: "custom-select-stub",
        "data-value": props.modelValue,
        disabled: props.disabled,
        onClick: () => emit("update:modelValue", "high"),
      });
  },
});

const componentModule = { exports: {} as { default: Vue.Component } };
new Function("require", "module", "exports", output)(
  (name: string) => {
    if (name === "vue") return Vue;
    if (name === "../../constants") return constants;
    if (name === "../ModelCombobox.vue") return { default: ModelComboboxStub };
    if (name === "../common") return { CustomSelect: CustomSelectStub };
    return undefined;
  },
  componentModule,
  componentModule.exports
);
const ConfigModelFields = componentModule.exports.default;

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

function findByClass(root: TestElement, className: string): TestElement | undefined {
  if (String(root.props.class ?? "").split(/\s+/).includes(className)) return root;
  for (const child of root.children) {
    const found = findByClass(child, className);
    if (found) return found;
  }
  return undefined;
}

describe("ConfigModelFields 强制锁定与覆写思考强度", () => {
  it("锁定时展示目标档位、禁用下拉、拦截更新并在点击时通知", async () => {
    const onUpdateEffort = vi.fn();
    const onUpdateOverride = vi.fn();
    const onLockedClick = vi.fn();
    const root = new TestElement("div");

    const app = createTestRenderer().createApp({
      render: () =>
        Vue.h(ConfigModelFields, {
          modelName: "gpt-6.3-astra",
          apiFormat: "chat_completions",
          reasoningEffort: "high",
          baseUrl: "https://api.example.com",
          apiKey: "sk-test",
          disabled: false,
          reasoningEffortOverride: "medium",
          reasoningEffortLocked: true,
          reasoningEffortHint: "点阵测试强制使用 medium，期间不可调整",
          "onUpdate:reasoningEffort": onUpdateEffort,
          "onUpdate:reasoningEffortOverride": onUpdateOverride,
          onReasoningLockedClick: onLockedClick,
        }),
    });
    app.mount(root);

    const group = findByClass(root, "reasoning-select-group")!;
    const select = findByClass(root, "custom-select-stub")!;

    expect(String(group.props.class)).toContain("is-reasoning-locked");
    expect(group.props.title).toBe("点阵测试强制使用 medium，期间不可调整");
    expect(select.props["data-value"]).toBe("medium");
    expect(select.props.disabled).toBe(true);

    (group.props.onClick as () => void)();
    expect(onLockedClick).toHaveBeenCalledTimes(1);

    (select.props.onClick as () => void)();
    expect(onUpdateEffort).not.toHaveBeenCalled();
    expect(onUpdateOverride).not.toHaveBeenCalled();
    expect(onLockedClick).toHaveBeenCalledTimes(2);

    app.unmount();
  });

  it("未锁定但存在覆写时允许自定义并仅触发覆写更新事件", () => {
    const onUpdateEffort = vi.fn();
    const onUpdateOverride = vi.fn();
    const onLockedClick = vi.fn();
    const root = new TestElement("div");

    const app = createTestRenderer().createApp({
      render: () =>
        Vue.h(ConfigModelFields, {
          modelName: "glm-5.3",
          apiFormat: "chat_completions",
          reasoningEffort: "max",
          baseUrl: "https://api.example.com",
          apiKey: "sk-test",
          disabled: false,
          reasoningEffortOverride: "low",
          reasoningEffortLocked: false,
          reasoningEffortHint: "glm-5.3 不支持 medium，已选为 low，可自定义调整",
          "onUpdate:reasoningEffort": onUpdateEffort,
          "onUpdate:reasoningEffortOverride": onUpdateOverride,
          onReasoningLockedClick: onLockedClick,
        }),
    });
    app.mount(root);

    const group = findByClass(root, "reasoning-select-group")!;
    const select = findByClass(root, "custom-select-stub")!;

    expect(String(group.props.class)).not.toContain("is-reasoning-locked");
    expect(group.props.title).toBe("glm-5.3 不支持 medium，已选为 low，可自定义调整");
    expect(select.props["data-value"]).toBe("low");
    expect(select.props.disabled).toBe(false);

    (group.props.onClick as () => void)();
    expect(onLockedClick).not.toHaveBeenCalled();

    (select.props.onClick as () => void)();
    expect(onUpdateOverride).toHaveBeenCalledWith("high");
    expect(onUpdateEffort).not.toHaveBeenCalled();

    app.unmount();
  });

  it("未锁定时正常回传思考强度更新", () => {
    const onUpdateEffort = vi.fn();
    const onLockedClick = vi.fn();
    const root = new TestElement("div");

    const app = createTestRenderer().createApp({
      render: () =>
        Vue.h(ConfigModelFields, {
          modelName: "gpt-6.3-astra",
          apiFormat: "chat_completions",
          reasoningEffort: "medium",
          baseUrl: "https://api.example.com",
          apiKey: "sk-test",
          disabled: false,
          "onUpdate:reasoningEffort": onUpdateEffort,
          onReasoningLockedClick: onLockedClick,
        }),
    });
    app.mount(root);

    const select = findByClass(root, "custom-select-stub")!;
    expect(select.props["data-value"]).toBe("medium");
    expect(select.props.disabled).toBe(false);

    (select.props.onClick as () => void)();
    expect(onUpdateEffort).toHaveBeenCalledWith("high");
    expect(onLockedClick).not.toHaveBeenCalled();

    app.unmount();
  });
});
