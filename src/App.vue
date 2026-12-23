<script setup lang="ts">
import { ref, watch, nextTick, onMounted, onUnmounted } from "vue";
import {
  useConfigStore,
  useProbeTestStore,
  usePelicanTestStore,
  useCandyTestStore,
  useConnectionTestStore,
  useAppStore,
  useSettingsStore,
  useUpdaterStore,
} from "./stores";
import AppHeader from "./components/AppHeader.vue";
import ConfigCard from "./components/ConfigCard.vue";
import ConfigListModal from "./components/ConfigListModal.vue";
import ConfigEditModal from "./components/ConfigEditModal.vue";
import AppToast from "./components/common/AppToast.vue";
import ConfirmModal from "./components/common/ConfirmModal.vue";
import ProgressCard from "./components/ProgressCard.vue";
import ResultCard from "./components/ResultCard.vue";
import CandyResultCard from "./components/CandyResultCard.vue";
import CandyQuestionControls from "./components/candy/CandyQuestionControls.vue";
import PelicanTestCard from "./components/PelicanTestCard.vue";
import ConnectionTestCard from "./components/connection/ConnectionTestCard.vue";
import TestHistoryModal from "./components/history/TestHistoryModal.vue";
import SettingsModal from "./components/settings/SettingsModal.vue";
import DiagnosticsModal from "./components/diagnostics/DiagnosticsModal.vue";
import UpdateDialog from "./components/updater/UpdateDialog.vue";
import { APP_VERSION, GITHUB_REPO_URL } from "./constants";
import { openExternalUrl } from "./services/api";
import { useToast } from "./composables/useToast";

const configStore = useConfigStore();
const probeStore = useProbeTestStore();
const pelicanStore = usePelicanTestStore();
const candyStore = useCandyTestStore();
const connectionStore = useConnectionTestStore();
const appStore = useAppStore();
const updaterStore = useUpdaterStore();
const { showToast } = useToast();
useSettingsStore();

const isDev = import.meta.env.DEV;

onMounted(() => {
  configStore.loadConfig();
  probeStore.initStartupFingerprintCheck();
  void candyStore.initCandyChallenges();
  updaterStore.initAutoCheck();
  if (isDev) {
    document.addEventListener("keydown", handleGlobalKeydown);
  }
});

let scrollRafId: number | null = null;
const scrollTimers: number[] = [];

function cancelScroll(): void {
  if (scrollRafId !== null) {
    cancelAnimationFrame(scrollRafId);
    scrollRafId = null;
  }
  while (scrollTimers.length > 0) {
    const tid = scrollTimers.pop();
    if (tid !== undefined) {
      clearTimeout(tid);
    }
  }
}

function scrollToElement(selector: string, offsetTop: number = 10): void {
  cancelScroll();
  nextTick(() => {
    let attempts = 0;
    const maxAttempts = 15;
    let lastTargetTop: number | null = null;

    const performScroll = () => {
      const el = document.querySelector(selector) as HTMLElement | null;
      if (!el) {
        if (attempts < maxAttempts) {
          attempts++;
          scrollRafId = requestAnimationFrame(performScroll);
        }
        return;
      }

      const rect = el.getBoundingClientRect();
      const currentScrollTop =
        window.scrollY ||
        document.documentElement.scrollTop ||
        document.body.scrollTop ||
        0;
      const targetScrollTop = Math.max(0, Math.round(rect.top + currentScrollTop - offsetTop));

      if (lastTargetTop === null || Math.abs(targetScrollTop - lastTargetTop) > 2) {
        lastTargetTop = targetScrollTop;
        window.scrollTo({
          top: targetScrollTop,
          behavior: "smooth",
        });
        if (document.documentElement && document.documentElement.scrollTop !== undefined) {
          document.documentElement.scrollTo?.({
            top: targetScrollTop,
            behavior: "smooth",
          });
        }
        if (document.body && document.body.scrollTop !== undefined) {
          document.body.scrollTo?.({
            top: targetScrollTop,
            behavior: "smooth",
          });
        }
      }
    };

    scrollRafId = requestAnimationFrame(() => {
      performScroll();
      scrollTimers.push(window.setTimeout(performScroll, 120));
      scrollTimers.push(window.setTimeout(performScroll, 260));
    });
  });
}

// 模型测试结束自动滚动到 result-section（使其顶部距离页面顶部 10px）
watch(
  () => probeStore.isRunning,
  (running, wasRunning) => {
    if (wasRunning && !running) {
      if (appStore.isProbeCancelled) {
        appStore.isProbeCancelled = false;
        return;
      }
      if (probeStore.hasResult && appStore.activeMode === "probe") {
        scrollToElement("#result-section", 10);
      }
    }
  }
);

// 鹈鹕测试开始后立即自动滚动到 status-summary-bar；生成结束后再次触发自动滚动，使其顶部距离页面顶部均为 10px
watch(
  () => pelicanStore.isPelicanRunning,
  (running, wasRunning) => {
    if (appStore.activeMode === "pelican" && running !== wasRunning) {
      if (wasRunning && !running && appStore.isPelicanCancelled) {
        appStore.isPelicanCancelled = false;
        return;
      }
      scrollToElement("#status-summary-bar", 10);
    }
  }
);

// 糖果测试结束自动滚动到 candy-result-section（使其顶部距离页面顶部 10px）
watch(
  () => candyStore.isRunning,
  (running, wasRunning) => {
    if (wasRunning && !running) {
      if (appStore.isCandyCancelled) {
        appStore.isCandyCancelled = false;
        return;
      }
      if (candyStore.hasResult && appStore.activeMode === "candy") {
        scrollToElement("#candy-result-section", 10);
      }
    }
  }
);

onUnmounted(() => {
  cancelScroll();
  updaterStore.disposeAutoCheck();
  if (isDev) {
    document.removeEventListener("keydown", handleGlobalKeydown);
  }
});

function handleOpenGithub(): void {
  openExternalUrl(GITHUB_REPO_URL);
}

// 诊断能力仅面向开发者，不提供可见入口；打开方式见 docs/diagnostics.md
function handleGlobalKeydown(event: KeyboardEvent): void {
  if (!isDev) return;
  if (event.ctrlKey && event.shiftKey && event.key.toLowerCase() === "d") {
    event.preventDefault();
    if (appStore.isDiagnosticsModalOpen) {
      appStore.closeDiagnosticsModal();
    } else {
      appStore.openDiagnosticsModal();
    }
  }
}
</script>

<template>
  <div class="app-container">
    <!-- 顶部标题栏 -->
    <AppHeader />

    <!-- 主体区域 -->
    <main class="app-main">
      <!-- 参数配置卡片 -->
      <ConfigCard />

      <!-- 常规探测题目与测试进度卡片（常规模式展示） -->
      <div v-show="appStore.activeMode === 'probe'" class="mode-view-group">
        <ProgressCard
          :visible="true"
          :title="probeStore.statusTitle"
          :desc="probeStore.statusDesc"
          :percent="probeStore.progressPercent"
          :completed-count="probeStore.completedCount"
          :total-count="probeStore.totalCount"
          :steps="probeStore.steps"
          :status-alert="probeStore.statusAlert"
          :is-running="probeStore.isRunning"
          :has-started="probeStore.hasStarted"
          :has-fingerprint-update="probeStore.hasFingerprintUpdate"
          :is-updating-fingerprint="probeStore.isUpdatingFingerprint"
          @refresh-questions="probeStore.refreshQuestions"
          @refresh-single-question="probeStore.refreshSingleQuestion"
          @retry-single-question="probeStore.retrySingleQuestion"
          @update-fingerprint="probeStore.performFingerprintUpdate"
        />

        <!-- 探测诊断报告卡片 -->
        <ResultCard
          :analysis="probeStore.analysisResult"
          :history-item="probeStore.currentProbeHistoryItem"
          :model-name="probeStore.testedModel || configStore.probeConfig.modelName"
        />
      </div>

      <!-- 鹈鹕测试模式卡片（点击鹈鹕测试后切换展示） -->
      <div v-show="appStore.activeMode === 'pelican'" class="mode-view-group">
        <PelicanTestCard
          :is-running="pelicanStore.isPelicanRunning"
          :is-generating="pelicanStore.isPelicanGenerating"
          :svg="pelicanStore.pelicanSvg"
          :content="pelicanStore.pelicanContent"
          :content-type="pelicanStore.pelicanContentType"
          :raw-text="pelicanStore.rawResponseText"
          :streamed-char-count="pelicanStore.streamedCharCount"
          :streamed-text-tail="pelicanStore.streamedTextTail"
          :duration-ms="pelicanStore.durationMs"
          :tested-at="pelicanStore.testedAt"
          :thinking-ms="pelicanStore.thinkingMs"
          :retry-attempt="pelicanStore.retryAttempt"
          :model-name="pelicanStore.testedModel || configStore.pelicanConfig.modelName"
          :error-message="pelicanStore.errorMsg"
          :has-tested="pelicanStore.hasTested"
          :prompt="pelicanStore.pelicanPrompt"
          :custom-presets="pelicanStore.pelicanCustomPresets"
          @update:prompt="pelicanStore.setPelicanPrompt"
          @reset-prompt="pelicanStore.resetPelicanPrompt"
          @rename-custom-preset="pelicanStore.renamePelicanCustomPreset"
          @delete-custom-preset="pelicanStore.deletePelicanCustomPreset"
        />
      </div>

      <!-- 糖果测试模式卡片（复用题目进度卡片与详情弹窗组件） -->
      <div v-show="appStore.activeMode === 'candy'" class="mode-view-group">
        <ProgressCard
          :visible="true"
          :title="candyStore.statusTitle"
          :desc="candyStore.statusDesc"
          :percent="candyStore.progressPercent"
          :completed-count="candyStore.completedCount"
          :total-count="candyStore.totalCount"
          :steps="candyStore.steps"
          :status-alert="candyStore.statusAlert"
          :is-running="candyStore.isRunning"
          :has-started="candyStore.hasStarted"
          :detail-modal-open="candyStore.isDetailModalOpen"
          :detail-modal-index="candyStore.selectedDetailIndex"
          modal-title="题目与模型回答详情"
          :refresh-button-title="candyStore.selectedTemplate === 'candy' ? '重新生成随机糖果题' : ''"
          @refresh-questions="candyStore.refreshQuestions"
          @refresh-single-question="candyStore.refreshSingleQuestion"
          @retry-single-question="candyStore.retrySingleQuestion"
          @open-detail="candyStore.openDetailModal"
          @close-detail="candyStore.closeDetailModal"
        >
          <template #controls>
            <CandyQuestionControls />
          </template>
        </ProgressCard>

        <!-- 糖果测试诊断报告卡片 -->
        <CandyResultCard
          :analysis="candyStore.analysisResult"
          :history-item="candyStore.currentCandyHistoryItem"
          :model-name="candyStore.testedModel || configStore.candyConfig.modelName"
        />
      </div>

      <!-- 连接测试模式卡片（仅对话模式展示，精简模式通过顶部提示反馈结果） -->
      <div
        v-show="appStore.activeMode === 'connection' && connectionStore.connectionMode === 'chat'"
        class="mode-view-group"
      >
        <ConnectionTestCard />
      </div>
    </main>

    <!-- 配置列表弹窗 -->
    <ConfigListModal
      :is-open="configStore.isConfigListModalOpen"
      :configs="configStore.configList"
      :groups="configStore.configGroups"
      :root-order="configStore.configRootOrder"
      :active-config-id="configStore.activeConfigId"
      :can-save-current="configStore.canSaveCurrent"
      :is-current-running="appStore.isCurrentRunning"
      @close="configStore.closeConfigListModal"
      @apply="(item) => {
        if (appStore.isCurrentRunning) {
          showToast({
            type: 'warning',
            title: '当前测试正在进行中，无法切换配置',
            message: '请等待当前测试完成或停止后再切换配置。',
            duration: 3000,
          });
          return;
        }
        if (!probeStore.isRunning) probeStore.resetTest();
        if (!pelicanStore.isPelicanRunning) pelicanStore.resetPelicanTest();
        if (!candyStore.isRunning) candyStore.resetTest();
        if (!connectionStore.isConnectionRunning) connectionStore.clearConnectionContext();
        configStore.applyConfig(item);
      }"
      @open-create="configStore.openCreateConfigModal"
      @open-edit="configStore.openEditConfigModal"
      @open-save-current="configStore.openSaveCurrentModal"
      @duplicate="configStore.duplicateConfigItem"
      @delete="configStore.deleteConfigItem"
      @reorder="({ sourceId, targetId, position }) => configStore.moveConfigItem(sourceId, targetId, position)"
      @create-group="configStore.createConfigGroup"
      @rename-group="({ groupId, name }) => configStore.renameConfigGroup(groupId, name)"
      @delete-group="configStore.deleteConfigGroup"
      @toggle-group="configStore.toggleConfigGroupCollapsed"
      @set-group-collapsed="({ groupId, collapsed }) => configStore.setConfigGroupCollapsed(groupId, collapsed)"
      @toggle-all-groups="configStore.setAllConfigGroupsCollapsed"
      @move-to-group="({ configId, groupId }) => configStore.moveConfigToGroup(configId, groupId)"
      @reorder-group="({ sourceId, targetId, position }) => configStore.moveConfigGroup(sourceId, targetId, position)"
      @reorder-root="({ source, target, position }) => configStore.moveConfigRootEntry(source, target, position)"
    />

    <!-- 添加 / 编辑 / 保存当前配置弹窗 -->
    <ConfigEditModal
      :is-open="configStore.isConfigEditModalOpen"
      :mode="configStore.configEditModalMode"
      :initial-data="configStore.editingConfigItem"
      :groups="configStore.configGroups"
      @close="configStore.closeConfigEditModal"
      @save="configStore.handleSaveConfigItem"
    />

    <!-- 统一测试历史记录弹窗（包含模型测试、鹈鹕测试、糖果测试与连接测试 Tab 架构） -->
    <TestHistoryModal
      :is-open="appStore.isHistoryModalOpen"
      :initial-tab="appStore.historyActiveTab"
      :pelican-list="pelicanStore.pelicanHistoryList"
      :probe-list="probeStore.probeHistoryList"
      :candy-list="candyStore.candyHistoryList"
      :connection-list="connectionStore.connectionHistoryList"
      :connection-active-id="connectionStore.activeSessionHistoryId"
      :probe-running="probeStore.isRunning"
      :pelican-running="pelicanStore.isPelicanRunning"
      :candy-running="candyStore.isRunning"
      @close="appStore.closeHistoryModal"
      @delete-pelican="pelicanStore.deletePelicanHistoryItem"
      @clear-pelican="pelicanStore.clearPelicanHistory"
      @apply-pelican="appStore.applyPelicanHistory"
      @delete-probe="probeStore.deleteProbeHistoryItem"
      @clear-probe="probeStore.clearProbeHistory"
      @apply-probe="(item) => { appStore.applyProbeHistory(item); scrollToElement('#result-section', 10); }"
      @delete-candy="candyStore.deleteCandyHistoryItem"
      @clear-candy="candyStore.clearCandyHistory"
      @apply-candy="(item) => { appStore.applyCandyHistory(item); scrollToElement('#candy-result-section', 10); }"
      @delete-connection="connectionStore.deleteConnectionHistoryItem"
      @clear-connection="connectionStore.clearConnectionHistory"
    />

    <!-- 设置弹窗 -->
    <SettingsModal
      :is-open="appStore.isSettingsModalOpen"
      @close="appStore.closeSettingsModal"
    />

    <!-- 应用更新弹窗 -->
    <UpdateDialog />

    <!-- 开发者诊断弹窗：仅在开发环境由隐藏快捷键唤起，日志只存内存 -->
    <DiagnosticsModal
      v-if="isDev"
      :is-open="appStore.isDiagnosticsModalOpen"
      @close="appStore.closeDiagnosticsModal"
    />

    <!-- 全局公共顶部提示 -->
    <AppToast />

    <!-- 全局通用公共确认弹窗 -->
    <ConfirmModal />

    <!-- 页面右下角版本号（浅色小字，点击跳转至 GitHub 仓库） -->
    <aside class="app-version-badge">
      <a
        :href="GITHUB_REPO_URL"
        class="version-link"
        :title="`访问 GitHub 仓库 (${GITHUB_REPO_URL})`"
        target="_blank"
        rel="noopener noreferrer"
        @click.prevent="handleOpenGithub"
      >
        <svg class="version-icon" viewBox="0 0 24 24" width="12" height="12" fill="currentColor" aria-hidden="true">
          <path d="M12 0C5.37 0 0 5.37 0 12c0 5.31 3.435 9.795 8.205 11.385.6.105.825-.255.825-.57 0-.285-.015-1.23-.015-2.235-3.015.555-3.795-.735-4.035-1.41-.135-.345-.72-1.41-1.23-1.695-.42-.225-1.02-.78-.015-.795.945-.015 1.62.87 1.845 1.23 1.08 1.815 2.805 1.305 3.495.99.105-.78.42-1.305.765-1.605-2.67-.3-5.46-1.335-5.46-5.925 0-1.305.465-2.385 1.23-3.225-.12-.3-.54-1.53.12-3.18 0 0 1.005-.315 3.3 1.23.96-.27 1.98-.405 3-.405s2.04.135 3 .405c2.295-1.56 3.3-1.23 3.3-1.23.66 1.65.24 2.88.12 3.18.765.84 1.23 1.905 1.23 3.225 0 4.605-2.805 5.625-5.475 5.925.435.375.81 1.095.81 2.22 0 1.605-.015 2.895-.015 3.3 0 .315.225.69.825.57A12.02 12.02 0 0024 12c0-6.63-5.37-12-12-12z"/>
        </svg>
        <span class="version-text">{{ APP_VERSION }}</span>
      </a>
    </aside>
  </div>
</template>

<style lang="scss" scoped>
.app-container {
  max-width: 900px;
  margin: 0 auto;
  padding: 12px 16px 22px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.app-main {
  display: flex;
  flex-direction: column;
  gap: 10px;
  position: relative;
}

.mode-view-group {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.app-version-badge {
  height: 20px;
  position: fixed;
  right: 10px;
  bottom: 4px;
  z-index: 50;
  display: flex;
  align-items: center;
  pointer-events: auto;

  .version-link {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    font-size: 12px;
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace;
    color: var(--text-muted);
    opacity: 0.65;
    text-decoration: none;
    padding: 2px 6px;
    border-radius: var(--radius-sm);
    transition: all var(--transition-fast);
    cursor: pointer;
    user-select: none;
    letter-spacing: 0.02em;

    .version-icon {
      display: inline-block;
      flex-shrink: 0;
      opacity: 0.8;
      transition: transform var(--transition-fast);
    }

    &:hover {
      opacity: 1;
      color: var(--text-secondary);
      background: var(--overlay-soft);

      .version-icon {
        transform: scale(1.1);
        opacity: 1;
      }
    }

    &:active {
      transform: scale(0.96);
    }
  }
}
</style>


