<script setup lang="ts">
import { computed } from "vue";
import { Copy, Check, Info } from "@lucide/vue";
import type { GlobalAnalysisResult } from "../utils/fingerprint";
import type { ProbeHistoryItem } from "../types";
import { useClipboard } from "../composables/useClipboard";
import {
  describeProbeDecision,
  formatProbeCopySummary,
  formatProbePercent,
} from "../utils/probeEvaluation";
import { useProbeTestStore } from "../stores";

const probeStore = useProbeTestStore();

const props = defineProps<{
  analysis: GlobalAnalysisResult | null;
  historyItem?: ProbeHistoryItem | null;
  modelName?: string;
}>();

const { copied, copy } = useClipboard();

const decisionView = computed(() =>
  props.analysis ? describeProbeDecision(props.analysis) : null
);

function handleCopyResult(): void {
  if (!props.analysis) return;
  copy(formatProbeCopySummary(props.analysis, props.historyItem, props.modelName));
}
</script>

<template>
  <section
    v-if="analysis && decisionView"
    class="card result-card"
    id="result-section"
  >
    <div class="card-header">
      <div class="header-title-group">
        <h2
          :title="
            decisionView.isV6
              ? '开放集判定：仅当通过全部显著优势阈值时才会给出具体型号'
              : '仅匹配候选库内已收录模型，未收录模型仍会被归到最相似的现有候选'
          "
        >
          探测诊断报告
        </h2>
        <span
          v-if="!decisionView.isV6"
          class="candidate-scope-badge"
          title="仅匹配候选库内已收录模型，未收录模型仍会被归到最相似的现有候选"
        >
          <Info :size="11" class="badge-icon" />
          <span>仅匹配库内候选</span>
        </span>
        <span
          v-else
          class="candidate-scope-badge"
          :class="{ 'is-rejected': !decisionView.accepted }"
          :title="
            decisionView.accepted
              ? '已通过开放集显著优势阈值校验'
              : decisionView.rejectReason || '未通过开放集显著优势阈值，暂不给出具体型号'
          "
        >
          <Info :size="11" class="badge-icon" />
          <span>{{ decisionView.operatingPointLabel || "开放集判定" }}</span>
        </span>
      </div>
      <button
        type="button"
        class="btn-copy-result"
        :class="{ copied }"
        :title="copied ? '已复制诊断结果' : '复制诊断结果'"
        @click="handleCopyResult"
      >
        <Check v-if="copied" :size="13" />
        <Copy v-else :size="13" />
      </button>
    </div>

    <!-- v6 开放集概览卡片 -->
    <div
      v-if="decisionView.isV6"
      class="winner-hero is-v6"
      id="winner-hero"
    >
      <div
        class="hero-item"
        :class="decisionView.accepted ? 'primary' : 'rejected-hero'"
        :title="
          decisionView.accepted
            ? '通过全部开放集显著优势阈值校验的归因模型'
            : decisionView.rejectReason || '未达到归因阈值，暂不归因'
        "
      >
        <span class="hero-label">归因结论</span>
        <strong class="hero-val" id="winner-name">
          {{ decisionView.conclusionTitle }}
        </strong>
        <div class="hero-prob-bar">
          <span
            v-if="decisionView.accepted"
            class="hero-prob-text"
            id="winner-prob"
          >
            {{ formatProbePercent(decisionView.topProbability) }} ·
            {{ analysis.family_prediction_name || analysis.family_prediction }}
          </span>
          <span
            v-else
            class="hero-reject-text"
            id="winner-prob"
          >
            {{
              decisionView.failedGateNames.length > 0
                ? `未通过：${decisionView.failedGateNames.join("、")}`
                : "未达显著优势阈值"
            }}
          </span>
        </div>
      </div>

      <div
        v-if="!decisionView.accepted"
        class="hero-item"
        title="库内后验概率最高的候选模型（仅供参考，未通过归因阈值）"
      >
        <span class="hero-label">库内首选</span>
        <strong class="hero-val hero-val-compact">
          {{ decisionView.topModelName }}
        </strong>
        <span class="hero-sub">
          概率 {{ formatProbePercent(decisionView.topProbability) }}
        </span>
      </div>

      <div
        class="hero-item"
        title="库内第二高概率候选模型"
      >
        <span class="hero-label">库内次选</span>
        <strong class="hero-val hero-val-compact">
          {{ decisionView.runnerUpName }}
        </strong>
        <span class="hero-sub">
          {{
            decisionView.runnerUpProbability !== null
              ? `概率 ${formatProbePercent(decisionView.runnerUpProbability)}`
              : "—"
          }}
        </span>
      </div>

      <div
        class="hero-item"
        title="开放集下模型不属于当前指纹库（或分布不兼容）的后验概率"
      >
        <span class="hero-label">未知来源</span>
        <strong class="hero-val">
          {{
            decisionView.unknownProbability !== null
              ? formatProbePercent(decisionView.unknownProbability)
              : "—"
          }}
        </strong>
        <span class="hero-sub">
          {{
            decisionView.knownTotalProbability !== null
              ? `库内合计 ${formatProbePercent(decisionView.knownTotalProbability)}`
              : `有效样本 ${analysis.used_outputs}/3`
          }}
        </span>
      </div>

      <div
        v-if="decisionView.accepted"
        class="hero-item"
        title="通过长度与有效性阈值校验的有效样本数"
      >
        <span class="hero-label">有效探针样本</span>
        <strong class="hero-val" id="valid-samples">
          {{ analysis.used_outputs }} / 3
        </strong>
        <span class="hero-sub" id="family-prob">
          家族 {{ formatProbePercent(analysis.family_probability) }}
        </span>
      </div>
    </div>

    <!-- 旧版历史记录闭集概览卡片（完全保持原样） -->
    <div
      v-else
      class="winner-hero"
      id="winner-hero"
    >
      <div
        class="hero-item primary"
        title="当前候选库中后验概率最高的匹配模型。仅匹配候选库内已收录模型，未收录模型仍会被归到最相似的现有候选。"
      >
        <span class="hero-label">最可能模型预测</span>
        <strong class="hero-val" id="winner-name">
          {{ analysis.prediction_name || analysis.prediction }}
        </strong>
        <div class="hero-prob-bar">
          <span class="hero-prob-text" id="winner-prob">
            全局概率 {{ formatProbePercent(analysis.probability) }}
          </span>
        </div>
      </div>
      <div class="hero-item" title="所属模型家族（GPT 系列或 Claude 系列）及综合概率">
        <span class="hero-label">识别模型家族</span>
        <strong class="hero-val" id="family-name">
          {{ analysis.family_prediction_name || analysis.family_prediction }}
        </strong>
        <span class="hero-sub" id="family-prob">
          家族综合 {{ formatProbePercent(analysis.family_probability) }}
        </span>
      </div>
      <div class="hero-item" title="通过长度与有效性阈值校验的有效样本数">
        <span class="hero-label">有效探针样本</span>
        <strong class="hero-val" id="valid-samples">
          {{ analysis.used_outputs }} / 3
        </strong>
        <span class="hero-sub">共 3 题测试</span>
      </div>
    </div>

    <!-- v6 拒判原因与阈值校验条 -->
    <div
      v-if="decisionView.isV6 && (decisionView.gates.length > 0 || decisionView.rejectReason)"
      class="decision-strip"
    >
      <span
        v-for="gate in decisionView.gates"
        :key="gate.key"
        class="gate-pill"
        :class="gate.passed ? 'passed' : 'failed'"
        :title="`阈值要求 ≥ ${gate.minimumText}（判定使用未四舍五入原始数值）`"
      >
        <span>{{ gate.name }} {{ gate.actualText }}</span>
        <span class="gate-threshold">/ {{ gate.minimumText }}</span>
      </span>
      <span
        v-if="!decisionView.accepted"
        class="sample-meta"
      >
        有效 {{ analysis.used_outputs }}/3
      </span>
      <span
        v-if="decisionView.rejectReason"
        class="reject-reason-text"
        :title="decisionView.rejectReason"
      >
        {{ decisionView.rejectReason }}
      </span>
    </div>

    <!-- 诊断详情药丸条 -->
    <div class="diagnostics-bar" id="diagnostics-bar">
      <span
        v-for="d in analysis.diagnostics"
        :key="d.index"
        class="diag-pill clickable"
        :class="d.accepted ? 'accepted' : 'rejected'"
        :title="`预期基准: 需至少 ${d.minimum_numbers} 个有效整数 (点击查看该题诊断详情)`"
        @click="probeStore.openDetailModal(d.index)"
      >
        测试 {{ d.index + 1 }}: {{ d.parsed_numbers }} 个数字 · {{ d.accepted ? "计入" : "忽略" }}
      </span>
    </div>

    <!-- 结果表格 -->
    <div class="table-container">
      <table class="results-table">
        <thead>
          <tr>
            <th style="width: 60px">排序</th>
            <th
              :title="
                decisionView.isV6
                  ? '仅当通过全部显著优势阈值时才会标记已归因模型'
                  : '仅匹配候选库内已收录模型，未收录模型仍会被归到最相似的现有候选'
              "
              class="th-candidate"
            >
              <div class="th-content">
                <span>候选模型</span>
                <Info :size="11" class="th-hint-icon" />
              </div>
            </th>
            <th style="width: 130px">家族分类</th>
            <th
              style="width: 220px"
              :title="
                decisionView.isV6
                  ? '开放集归一化概率（含未知来源）'
                  : '全局归一化后的闭集归因概率'
              "
            >
              归因概率
            </th>
            <th style="width: 110px" title="特征分布与模型中心相似度">分布相似度</th>
          </tr>
        </thead>
        <tbody id="results-tbody">
          <tr
            v-for="(item, idx) in decisionView.candidateRows"
            :key="item.key"
            :class="{
              'winner-row': item.isAcceptedWinner,
              'unknown-row': item.isUnknown,
            }"
          >
            <td>
              <span class="rank-pill">{{ idx + 1 }}</span>
            </td>
            <td>
              <strong>{{ item.displayName }}</strong>
              <span
                v-if="item.isAcceptedWinner"
                class="badge badge-success"
                style="margin-left: 6px"
              >
                {{ decisionView.isV6 ? "已归因" : "最佳归因" }}
              </span>
            </td>
            <td>
              <span class="family-tag">{{ item.familyName }}</span>
            </td>
            <td>
              <div class="prob-cell">
                <div class="prob-bar-track">
                  <div
                    class="prob-bar-fill"
                    :class="{ 'is-unknown': item.isUnknown }"
                    :style="{ width: `${Math.min(item.probability * 100, 100).toFixed(1)}%` }"
                  ></div>
                </div>
                <span class="prob-val">{{ formatProbePercent(item.probability) }}</span>
              </div>
            </td>
            <td>
              <span class="similarity-val">
                {{
                  item.profileSimilarity !== null
                    ? formatProbePercent(item.profileSimilarity)
                    : "—"
                }}
              </span>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </section>
</template>

<style lang="scss" scoped>
.result-card {
  position: relative;
  z-index: 10;
  animation: fadeInUp 0.3s cubic-bezier(0.16, 1, 0.3, 1);
  padding: 12px 15px;

  .card-header {
    .header-title-group {
      display: flex;
      align-items: center;
      gap: 8px;

      h2 {
        cursor: help;
      }

      .candidate-scope-badge {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        padding: 2px 7px;
        border-radius: 9999px;
        font-size: 11px;
        font-weight: 500;
        background: rgba(var(--accent-rgb), 0.1);
        border: 1px solid rgba(var(--accent-rgb), 0.25);
        color: var(--accent-text);
        cursor: help;
        line-height: 1;
        transition: all 0.2s ease;

        &:hover {
          background: rgba(var(--accent-rgb), 0.18);
          border-color: rgba(var(--accent-rgb), 0.4);
          color: var(--accent-text-soft);
        }

        &.is-rejected {
          background: var(--warning-bg);
          border-color: rgba(245, 158, 11, 0.35);
          color: var(--warning-text);
        }

        .badge-icon {
          display: block;
          flex-shrink: 0;
          opacity: 0.85;
        }
      }
    }

    .btn-copy-result {
      width: 24px;
      height: 24px;
      padding: 0;
      line-height: 0;
      border-radius: 4px;
      background: var(--overlay-weak);
      border: 1px solid var(--overlay-medium);
      color: var(--text-secondary);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      opacity: 0.75;
      transition: all 0.18s ease;

      :deep(svg) {
        display: block;
        flex-shrink: 0;
      }

      &:hover {
        background: var(--overlay-strong);
        color: var(--text-strong);
        border-color: var(--border-subtle);
        opacity: 1;
      }

      &.copied {
        background: var(--success-bg);
        border-color: var(--success-border);
        color: var(--success-text);
        opacity: 1;
      }
    }
  }

  .winner-hero {
    display: grid;
    grid-template-columns: 1.4fr 1fr 1fr;
    gap: 8px;
    margin-bottom: 10px;

    &.is-v6 {
      grid-template-columns: 1.35fr 1fr 1fr 1fr;
    }

    .hero-item {
      background: var(--bg-panel);
      border: 1px solid var(--border-subtle);
      border-radius: var(--radius-sm);
      padding: 8px 12px;
      display: flex;
      flex-direction: column;
      justify-content: center;
      min-width: 0;

      &.primary {
        background: linear-gradient(135deg, rgba(var(--accent-rgb), 0.15) 0%, rgba(6, 182, 212, 0.08) 100%);
        border-color: rgba(var(--accent-rgb), 0.4);
        box-shadow: 0 4px 12px rgba(var(--accent-rgb), 0.12);

        .hero-val {
          background: var(--accent-gradient);
          background-clip: text;
          -webkit-background-clip: text;
          -webkit-text-fill-color: transparent;
        }
      }

      &.rejected-hero {
        background: var(--warning-bg);
        border-color: rgba(245, 158, 11, 0.35);

        .hero-val {
          color: var(--warning-text);
        }
      }

      .hero-label {
        font-size: 11px;
        color: var(--text-muted);
        margin-bottom: 2px;
        letter-spacing: 0.04em;
      }

      .hero-val {
        font-size: 18px;
        font-weight: 700;
        color: var(--text-strong);
        line-height: 1.2;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;

        &.hero-val-compact {
          font-size: 15px;
        }
      }

      .hero-sub {
        font-size: 12px;
        color: var(--text-secondary);
        margin-top: 2px;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .hero-prob-text {
        font-size: 12px;
        font-weight: 600;
        color: var(--success-text);
      }

      .hero-reject-text {
        font-size: 11.5px;
        font-weight: 500;
        color: var(--warning-text);
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
    }
  }

  .decision-strip {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
    margin-bottom: 8px;

    .gate-pill {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      height: 20px;
      padding: 0 7px;
      border-radius: var(--radius-sm);
      font-size: 11px;
      line-height: 1;
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      border: 1px solid var(--border-subtle);

      &.passed {
        background: var(--success-bg);
        border-color: var(--success-border);
        color: var(--success-text);
      }

      &.failed {
        background: var(--warning-bg);
        border-color: rgba(245, 158, 11, 0.35);
        color: var(--warning-text);
      }

      .gate-threshold {
        opacity: 0.72;
      }
    }

    .sample-meta {
      font-size: 11px;
      color: var(--text-muted);
      line-height: 1;
    }

    .reject-reason-text {
      font-size: 11.5px;
      color: var(--text-secondary);
      line-height: 1.3;
    }
  }

  .diagnostics-bar {
    display: flex;
    gap: 6px;
    flex-wrap: wrap;
    margin-bottom: 10px;

    .diag-pill {
      padding: 0 8px;
      border-radius: 9999px;
      font-size: 11px;
      line-height: 18px;
      gap: 5px;
      transition: all var(--transition-fast);

      &.clickable {
        cursor: pointer;

        &:hover {
          transform: translateY(-1px);
          box-shadow: 0 2px 6px rgba(0, 0, 0, 0.25);
          filter: brightness(1.15);
        }

        &:active {
          transform: translateY(0);
        }
      }

      &.accepted {
        background: var(--success-bg);
        border: 1px solid var(--success-border);
        color: var(--success-text);
      }

      &.rejected {
        background: var(--danger-bg);
        border: 1px solid rgba(239, 68, 68, 0.3);
        color: var(--danger-text);
      }
    }
  }

  .table-container {
    overflow-x: auto;
    border-radius: var(--radius-sm);
    border: 1px solid var(--border-subtle);

    .results-table {
      width: 100%;
      border-collapse: collapse;
      text-align: left;
      font-size: 13px;

      th {
        background: var(--bg-elevated-strong);
        color: var(--text-secondary);
        padding: 6px 10px;
        font-weight: 600;
        border-bottom: 1px solid var(--border-subtle);
        font-size: 12px;

        &.th-candidate {
          cursor: help;

          .th-content {
            display: inline-flex;
            align-items: center;
            gap: 4px;

            .th-hint-icon {
              display: block;
              flex-shrink: 0;
              opacity: 0.55;
              transition: opacity 0.15s ease, color 0.15s ease;
            }
          }

          &:hover .th-hint-icon {
            opacity: 1;
            color: var(--accent-primary);
          }
        }
      }

      td {
        padding: 6px 10px;
        border-bottom: 1px solid var(--border-subtle);
        color: var(--text-primary);
        vertical-align: middle;
      }

      tbody tr {
        &:hover {
          background: var(--bg-control);
        }

        &.winner-row {
          background: rgba(var(--accent-rgb), 0.08);

          .rank-pill {
            background: var(--accent-gradient);
            color: var(--accent-contrast);
          }

          .prob-val {
            color: var(--success-text);
          }
        }

        &.unknown-row {
          background: var(--overlay-weak);
          color: var(--text-secondary);

          td {
            color: var(--text-secondary);
          }

          .prob-val {
            color: var(--warning-text);
          }
        }
      }

      .rank-pill {
        display: inline-flex;
        width: 18px;
        height: 18px;
        align-items: center;
        justify-content: center;
        border-radius: 50%;
        font-size: 11px;
        font-weight: 700;
        background: var(--bg-control-strong);
        color: var(--text-muted);
      }

      .family-tag {
        font-size: 11px;
        padding: 1px 5px;
        border-radius: var(--radius-sm);
        background: var(--bg-control);
        border: 1px solid var(--border-subtle);
        color: var(--text-secondary);
      }

      .prob-cell {
        display: flex;
        align-items: center;
        gap: 8px;

        .prob-bar-track {
          flex: 1;
          height: 5px;
          background: var(--bg-inset-strong);
          border-radius: 9999px;
          overflow: hidden;

          .prob-bar-fill {
            height: 100%;
            border-radius: 9999px;
            background: var(--accent-gradient);

            &.is-unknown {
              background: var(--warning);
              opacity: 0.78;
            }
          }
        }

        .prob-val {
          min-width: 42px;
          text-align: right;
          font-weight: 600;
          font-size: 12px;
        }
      }

      .similarity-val {
        color: var(--text-secondary);
        font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
        font-size: 12px;
      }
    }
  }
}

@media (max-width: 680px) {
  .result-card .winner-hero.is-v6 {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
</style>
