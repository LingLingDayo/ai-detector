# AI 模型检测器 (AI Detector)

<p align="center">
  <strong>基于 Tauri 与 Vue 3 的轻量级大语言模型指纹探测与真实性检测桌面客户端</strong>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Tauri-v2.2-24C8D8?logo=tauri&logoColor=white" alt="Tauri" />
  <img src="https://img.shields.io/badge/Vue-v3.5-4FC08D?logo=vuedotjs&logoColor=white" alt="Vue" />
  <img src="https://img.shields.io/badge/TypeScript-5.x-3178C6?logo=typescript&logoColor=white" alt="TypeScript" />
  <img src="https://img.shields.io/badge/Vite-6.x-646CFF?logo=vite&logoColor=white" alt="Vite" />
  <img src="https://img.shields.io/badge/License-MIT-blue.svg" alt="License" />
</p>

---

## 📖 项目简介

**AI 模型检测器 (AI Detector)** 是一款专为大语言模型（LLM）API 设计的真实性验证桌面客户端。

随着各类大模型 API 中转服务与聚合平台的普及，市场上存在部分服务商为了降低成本，对模型进行“掺水”、“降级”甚至“货不对板”的伪造行为。本项目提供**模型探针测试**、**鹈鹕视觉测试**、**糖果逻辑测试**与**连接测试**四维互补的检测方式，帮助开发者与用户快速识破虚标模型。

<p align="center">
  <img src="./docs/images/model-test-result.png" alt="模型测试完成与诊断报告" width="800" />
</p>

---

## 🧪 四大测试模式

本项目内置四大不同维度的测试能力，兼顾**统计指纹比对**、**直观视觉代码**、**长逻辑链推理**与**真实链路诊断**：

### 1. 🔬 模型测试（探针指纹比对）
- **检测原理**：向目标 API 随机发送 3 道精心构造的测试挑战题，采集模型输出的统计学行为指纹，通过 Hellinger 距离与多维特征频数算法与基准模型库比对。
- **适用场景**：精准识别目标 API 背后真实的模型家族与具体版本。
- **数据支撑**：基于开源项目 ModelTrace 的统一模型题库，支持一键在线同步更新。

### 2. 🚴 鹈鹕测试（SVG 空间视觉检验）
- **检测原理**：请求模型编写“骑自行车的鹈鹕”或“动态丹顶鹤”等纯矢量图形代码。
- **适用场景**：直观检验模型的空间几何构图、坐标系理解与高质量结构化代码能力。顶级模型能呈现出具象协调的画面，而降级模型生成的图形通常严重形变或无法闭合。
- **交互体验**：内置沙箱级安全隔离预览、流式生成进度与耗时感知，并支持测试结果画廊归档。
- **一键下载**：结果工具栏可选择原始 SVG/HTML 或 GIF（Windows 桌面版），自动保存到系统下载目录；完成提示显示真实路径，悬停时不会消失。GIF 生成时会静默采集当前预览，请保持画面可见；较长或脚本驱动的动画不保证首尾完全衔接。

### 3. 🍬 糖果测试（长逻辑链与推理检验）
- 先选**糖果、徽章或点阵**，再选单题或三题。默认保留三道随机糖果题。徽章和点阵使用固定题面，三题模式独立请求同一题三次。
- 糖果和徽章按最终答案判分。点阵针对 GPT-6.3-Astra 设计，去除首尾空白后必须仅回复 `21`，且接口返回的推理用量不超过 210 token。缺失或无效的用量会标为“无法判定”。
- 单题达标即通过，三题至少两题达标即通过。无法判定的题目不计入达标率，若影响最终结论，整组也标为“无法判定”。可在历史记录中查看每次回答、用量与判定原因。

### 4. 💬 连接测试（自由对话与链路诊断）
- **检测原理**：支持自由多轮对话与单轮快速测活，实时比对请求模型标识与响应头路由，采集全链路性能表现。
- **适用场景**：验证接口真实可用性、流式响应稳定性、真实模型路由一致性以及上下文承载能力。
- **交互体验**：提供完整对话与精简测活双视图，实时呈现首字延迟、输出吞吐（Tokens/s）、缓存读写及用量统计。

---

## ✨ 核心特性

- **四维检测体系**：融合统计指纹、SVG 视觉生成、复杂逻辑推理与链路连通性，全方位立体交叉验证。
- **轻量原生跨平台**：基于 Tauri v2 (Rust) 构建，原生 WebView 渲染，毫秒级快速启动，极低系统资源占用。
- **真实链路与路由核对**：实时核验多轮会话真实响应模型路由，全面统计首字耗时、流式速率与 Token 缓存命中。
- **通用设置与个性化体验**：支持明暗双主题无缝切换，提供独立的流式/非流式超时配置、重试策略与记录归档上限调节。
- **多配置管理与保护机制**：支持多套 API 端点管理与拖拽排序，测试运行过程中具备误触保护与状态提示。
- **主流模型思考强度适配**：原生兼容 Gemini、Kimi、GLM 等主流模型推理强度的动态调节与按需映射。
- **集中历史归档管理**：所有测试模块结果独立归档管理，支持结果安全隔离预览、详情复盘与单条清理。
- **上游题库一键在线同步**：内置自动化更新脚本，随时同步上游 ModelTrace 指纹题库最新数据。

---

## 🖼️ 界面预览

<details open>
<summary>展开查看更多界面截图</summary>

<br />

| 模型测试配置 | 鹈鹕测试结果 |
| :---: | :---: |
| <img src="./docs/images/model-test-setup.png" alt="模型测试配置" width="380" /> | <img src="./docs/images/pelican-result.png" alt="鹈鹕 SVG 测试结果" width="380" /> |

| 鹈鹕历史记录 | 鹈鹕历史记录(自定义) |
| :---: | :---: |
| <img src="./docs/images/pelican-history-1.png" alt="鹈鹕测试历史记录" width="380" /> | <img src="./docs/images/pelican-history-2.png" alt="鹈鹕测试历史记录(自定义)" width="380" /> |

</details>

---

## 🤝 鸣谢 (Acknowledgements)

本项目的模型探针题库与指纹算法来源于开源项目 **[ModelTrace](https://github.com/xqy2006/ModelTrace)**（作者：[@xqy2006](https://github.com/xqy2006)）。本项目在其研究成果与数据基础上构建了跨平台桌面端应用，在此向原作者的开源贡献致以诚挚感谢！

---

## 🛠️ 技术栈

- **桌面运行时**：[Tauri v2](https://v2.tauri.app/) (Rust)
- **前端框架**：[Vue 3](https://vuejs.org/) (Composition API, `<script setup>`)
- **状态管理**：[Pinia](https://pinia.vuejs.org/)
- **语言**：[TypeScript](https://www.typescriptlang.org/)
- **构建工具**：[Vite](https://vitejs.dev/) + [Sass](https://sass-lang.com/)
- **测试框架**：[Vitest](https://vitest.dev/)

---

## 🚀 快速上手

### 环境准备

- [Node.js](https://nodejs.org/) (推荐 18.0 或更高版本)
- [Rust 环境](https://www.rust-lang.org/tools/install) (仅在本地编译 Tauri 原生桌面端时需要)

### 安装依赖

```bash
npm install
```

### 启动开发环境

```bash
# 启动前端 Web 界面开发预览
npm run dev

# 启动完整 Tauri 桌面端开发环境（需配置 Rust 环境）
npm run tauri dev
```

### 同步最新指纹题库

本项目内置了题库同步脚本，可直接拉取上游 `ModelTrace` 仓库发布的最新数据：

```bash
# 检查上游题库是否有更新
npm run sync:check

# 同步并覆盖本地数据题库
npm run sync
```

### 运行测试

```bash
# 运行全部单元测试
npm test
```

### 构建打包

```bash
# 构建前端生产资源
npm run build

# 构建桌面端安装包 (输出至 src-tauri/target/release/bundle)
npm run build:app

# 单独将产物归档至 release/ 目录
npm run release:copy
```

---

## ⚠️ 免责声明

1. 本工具的检测结果基于统计学概率与行为特征指纹比对，结果仅供技术研究、测试与参考。
2. 模型的采样参数（如 Temperature、Top-P、Reasoning Effort 思考强度等）以及服务商自定义的前置系统提示词（System Prompt）可能会对输出特征造成一定程度的扰动。

---

## 📄 开源许可证

本项目遵循 [MIT License](LICENSE) 开源协议。
同时请尊重并遵守上游项目 [ModelTrace](https://github.com/xqy2006/ModelTrace) 的开源使用规范与知识产权声明。
