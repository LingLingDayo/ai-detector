<script setup lang="ts">
import { computed } from "vue";
import type {
  CandyHistoryItem,
  ConnectionHistoryItem,
  HistoryTab,
  PelicanHistoryItem,
  ProbeHistoryItem,
} from "../../types";
import { Candy, History, MessagesSquare, Radar, Trash2, X } from "@lucide/vue";
import { useConfirm } from "../../composables/useConfirm";
import ProbeHistoryList from "./ProbeHistoryList.vue";
import PelicanHistoryGrid from "./PelicanHistoryGrid.vue";
import CandyHistoryList from "./CandyHistoryList.vue";
import ConnectionHistoryList from "./ConnectionHistoryList.vue";

const props = withDefaults(
  defineProps<{
    isOpen: boolean;
    initialTab?: HistoryTab;
    pelicanList: PelicanHistoryItem[];
    probeList?: ProbeHistoryItem[];
    candyList?: CandyHistoryItem[];
    connectionList?: ConnectionHistoryItem[];
    connectionActiveId?: string | null;
    probeRunning?: boolean;
    pelicanRunning?: boolean;
    candyRunning?: boolean;
  }>(),
  {
    isOpen: false,
    initialTab: "probe",
    pelicanList: () => [],
    probeList: () => [],
    candyList: () => [],
    connectionList: () => [],
    connectionActiveId: null,
    probeRunning: false,
    pelicanRunning: false,
    candyRunning: false,
  }
);

const emit = defineEmits<{
  (e: "close"): void;
  (e: "delete-pelican", id: string): void;
  (e: "clear-pelican"): void;
  (e: "apply-pelican", item: PelicanHistoryItem): void;
  (e: "delete-probe", id: string): void;
  (e: "clear-probe"): void;
  (e: "apply-probe", item: ProbeHistoryItem): void;
  (e: "delete-candy", id: string): void;
  (e: "clear-candy"): void;
  (e: "apply-candy", item: CandyHistoryItem): void;
  (e: "delete-connection", id: string): void;
  (e: "clear-connection"): void;
}>();

import { useAppStore } from "../../stores";

const appStore = useAppStore();
const { confirm } = useConfirm();

// 当前选中的 Tab 菜单，优先对齐 Store 的活跃测试模式与记录
const activeTab = computed<HistoryTab>({
  get: () => appStore.historyActiveTab || props.initialTab || "probe",
  set: (tab) => appStore.setHistoryActiveTab(tab),
});

const pelicanTotalCount = computed(() => props.pelicanList.length);
const probeTotalCount = computed(() => (props.probeList || []).length);
const candyTotalCount = computed(() => (props.candyList || []).length);
const connectionTotalCount = computed(
  () => (props.connectionList || []).length
);

const activeTotalCount = computed(() => {
  if (activeTab.value === "probe") return probeTotalCount.value;
  if (activeTab.value === "pelican") return pelicanTotalCount.value;
  if (activeTab.value === "candy") return candyTotalCount.value;
  return connectionTotalCount.value;
});

const clearButtonTitle = computed(() => {
  if (activeTab.value === "probe") return "清空模型测试历史";
  if (activeTab.value === "pelican") return "清空鹈鹕测试历史";
  if (activeTab.value === "candy") return "清空糖果测试历史";
  return "清空连接测试历史";
});

async function handleClearHistory(): Promise<void> {
  const tab = activeTab.value;
  const title =
    tab === "probe"
      ? "确认清空模型测试历史？"
      : tab === "pelican"
      ? "确认清空鹈鹕测试历史？"
      : tab === "candy"
      ? "确认清空糖果测试历史？"
      : "确认清空连接测试历史？";
  const message =
    tab === "probe"
      ? "清空后将永久删除所有模型探测历史记录，数据无法恢复。"
      : tab === "pelican"
      ? "清空后将永久删除所有鹈鹕测试生成的图片历史，数据无法恢复。"
      : tab === "candy"
      ? "清空后将永久删除所有糖果测试的历史记录，数据无法恢复。"
      : "清空后将永久删除所有连接测试的会话汇总记录，数据无法恢复。";

  const confirmed = await confirm({
    type: "danger",
    styleVariant: "spotlight",
    title,
    message,
    confirmText: "确认清空",
    cancelText: "取消",
  });

  if (!confirmed) return;

  if (tab === "probe") {
    emit("clear-probe");
  } else if (tab === "pelican") {
    emit("clear-pelican");
  } else if (tab === "candy") {
    emit("clear-candy");
  } else {
    emit("clear-connection");
  }
}

async function handleDeleteProbe(id: string): Promise<void> {
  const item = props.probeList?.find((entry) => entry.id === id);
  const confirmed = await confirm({
    type: "danger",
    styleVariant: "spotlight",
    title: "确认删除此条模型测试记录？",
    message: `模型 ${item?.modelName || "—"} 的测试记录删除后将无法恢复。`,
    confirmText: "确认删除",
    cancelText: "取消",
  });
  if (confirmed) {
    emit("delete-probe", id);
  }
}

async function handleDeletePelican(id: string): Promise<void> {
  const item = props.pelicanList.find((entry) => entry.id === id);
  const confirmed = await confirm({
    type: "danger",
    styleVariant: "spotlight",
    title: "确认删除此条鹈鹕测试记录？",
    message: `模型 ${item?.modelName || "—"} 生成的图片删除后将无法恢复。`,
    confirmText: "确认删除",
    cancelText: "取消",
  });
  if (confirmed) {
    emit("delete-pelican", id);
  }
}

async function handleDeleteCandy(id: string): Promise<void> {
  const item = props.candyList?.find((entry) => entry.id === id);
  const confirmed = await confirm({
    type: "danger",
    styleVariant: "spotlight",
    title: "确认删除此条糖果测试记录？",
    message: `模型 ${item?.modelName || "—"} 的糖果测试记录删除后将无法恢复。`,
    confirmText: "确认删除",
    cancelText: "取消",
  });
  if (confirmed) {
    emit("delete-candy", id);
  }
}

async function handleDeleteConnection(id: string): Promise<void> {
  const item = props.connectionList?.find((entry) => entry.id === id);
  const confirmed = await confirm({
    type: "danger",
    styleVariant: "spotlight",
    title: "确认删除此条连接测试记录？",
    message: `会话「${item?.title || "—"}」删除后将无法恢复。`,
    confirmText: "确认删除",
    cancelText: "取消",
  });
  if (confirmed) {
    emit("delete-connection", id);
  }
}
</script>

<template>
  <Teleport to="body">
    <div
      v-if="isOpen"
      class="history-modal-backdrop"
      @click.self="emit('close')"
      @keydown.esc="emit('close')"
      tabindex="-1"
    >
      <div
        class="history-modal-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="test-history-title"
      >
        <!-- 弹窗顶栏：标题、Tab 菜单切换栏与操作区 -->
        <header class="modal-header">
          <div class="header-left">
            <div class="header-icon-box">
              <History :size="18" />
            </div>
            <h3 id="test-history-title">历史记录</h3>

            <!-- 扩展性 Tab 切换菜单：模型测试在左边，鹈鹕测试在右边 -->
            <nav class="history-tabs-nav" role="tablist" aria-label="测试类型切换">
              <button
                type="button"
                role="tab"
                class="tab-btn"
                :class="{ active: activeTab === 'probe' }"
                :aria-selected="activeTab === 'probe'"
                @click="activeTab = 'probe'"
              >
                <Radar :size="13" />
                <span>模型测试</span>
              </button>

              <button
                type="button"
                role="tab"
                class="tab-btn"
                :class="{ active: activeTab === 'pelican' }"
                :aria-selected="activeTab === 'pelican'"
                @click="activeTab = 'pelican'"
              >
                <svg
                  viewBox="0 0 24 24"
                  width="13"
                  height="13"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="2"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                >
                  <circle cx="5.5" cy="17.5" r="3.5" />
                  <circle cx="18.5" cy="17.5" r="3.5" />
                  <path d="M15 6a3 3 0 1 0-3-3" />
                  <path d="M12 17.5V14l-3-3 4-3 3 3h3" />
                </svg>
                <span>鹈鹕测试</span>
              </button>

              <button
                type="button"
                role="tab"
                class="tab-btn"
                :class="{ active: activeTab === 'candy' }"
                :aria-selected="activeTab === 'candy'"
                @click="activeTab = 'candy'"
              >
                <Candy :size="13" />
                <span>糖果测试</span>
              </button>

              <button
                type="button"
                role="tab"
                class="tab-btn"
                :class="{ active: activeTab === 'connection' }"
                :aria-selected="activeTab === 'connection'"
                @click="activeTab = 'connection'"
              >
                <MessagesSquare :size="13" />
                <span>连接测试</span>
              </button>
            </nav>
          </div>

          <div class="header-actions">
            <!-- 当前 Tab 的清空按钮 -->
            <button
              v-if="activeTotalCount > 0"
              type="button"
              class="clear-btn"
              :title="clearButtonTitle"
              @click="handleClearHistory"
            >
              <Trash2 :size="13" />
              <span>清空记录</span>
            </button>

            <!-- 关闭弹窗按钮 -->
            <button
              type="button"
              class="close-btn"
              aria-label="关闭弹窗"
              @click="emit('close')"
            >
              <X :size="18" />
            </button>
          </div>
        </header>

        <!-- 弹窗内容主体 -->
        <main class="modal-body">
          <!-- 1. 模型测试历史视图（左侧默认 Tab） -->
          <ProbeHistoryList
            v-if="activeTab === 'probe'"
            :probe-list="probeList"
            :apply-disabled="probeRunning"
            @apply="emit('apply-probe', $event)"
            @delete="handleDeleteProbe"
          />

          <!-- 2. 鹈鹕测试历史视图 -->
          <PelicanHistoryGrid
            v-else-if="activeTab === 'pelican'"
            :pelican-list="pelicanList"
            :apply-disabled="pelicanRunning"
            @apply="emit('apply-pelican', $event)"
            @delete="handleDeletePelican"
          />

          <!-- 3. 糖果测试历史视图 -->
          <CandyHistoryList
            v-else-if="activeTab === 'candy'"
            :candy-list="candyList"
            :apply-disabled="candyRunning"
            @apply="emit('apply-candy', $event)"
            @delete="handleDeleteCandy"
          />

          <!-- 4. 连接测试历史视图 -->
          <ConnectionHistoryList
            v-else-if="activeTab === 'connection'"
            :connection-list="connectionList"
            :active-session-id="connectionActiveId"
            @delete="handleDeleteConnection"
          />
        </main>
      </div>
    </div>
  </Teleport>
</template>

<style lang="scss" scoped>
/* 弹窗遮罩 */
.history-modal-backdrop {
  position: fixed;
  inset: 0;
  background: var(--backdrop-color);
  backdrop-filter: blur(10px);
  -webkit-backdrop-filter: blur(10px);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 9999;
  padding: 20px;
  animation: fadeIn 0.18s cubic-bezier(0.16, 1, 0.3, 1);
}

/* 对话框主体：固定 85vh 高度，最大不超过 780px */
.history-modal-dialog {
  background: var(--bg-card);
  border: 1px solid var(--border-glow);
  border-radius: var(--radius-lg);
  width: 100%;
  max-width: 860px;
  height: min(88vh, 780px);
  max-height: 780px;
  display: flex;
  flex-direction: column;
  box-shadow: var(--shadow-modal);
  animation: modalScaleUp 0.2s cubic-bezier(0.16, 1, 0.3, 1);
  overflow: hidden;
}

/* 顶栏 */
.modal-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 12px 20px;
  border-bottom: 1px solid var(--border-subtle);
  background: var(--bg-elevated);
  gap: 16px;

  .header-left {
    display: flex;
    align-items: center;
    gap: 12px;
    flex-wrap: wrap;

    .header-icon-box {
      width: 30px;
      height: 30px;
      border-radius: var(--radius-sm);
      background: rgba(var(--accent-rgb), 0.15);
      border: 1px solid rgba(var(--accent-rgb), 0.3);
      color: var(--accent-icon);
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }

    h3 {
      font-size: 15px;
      font-weight: 600;
      color: var(--text-strong);
      margin: 0;
      white-space: nowrap;
    }
  }

  .header-actions {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-shrink: 0;

    .clear-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 5px;
      height: 26px;
      padding: 0 10px;
      background: rgba(239, 68, 68, 0.1);
      border: 1px solid rgba(239, 68, 68, 0.25);
      border-radius: var(--radius-sm);
      color: var(--danger-text);
      font-size: 12px;
      line-height: 26px;
      font-family: inherit;
      cursor: pointer;
      transition: all 0.2s ease;

      svg {
        display: block;
        flex-shrink: 0;
      }

      &:hover {
        background: rgba(239, 68, 68, 0.18);
        border-color: rgba(239, 68, 68, 0.42);
        color: var(--danger-text);
      }
    }

    .close-btn {
      display: flex;
      align-items: center;
      justify-content: center;
      width: 28px;
      height: 28px;
      padding: 0;
      border-radius: var(--radius-sm);
      background: transparent;
      border: 1px solid transparent;
      color: var(--text-muted);
      cursor: pointer;
      transition: all 0.2s ease;

      svg {
        display: block;
        flex-shrink: 0;
      }

      &:hover {
        background: var(--overlay-medium);
        color: var(--text-strong);
      }
    }
  }
}

/* Tab 切换导航条 */
.history-tabs-nav {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  background: var(--bg-segmented);
  padding: 3px;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border-subtle);
  box-shadow: var(--shadow-segmented);

  .tab-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    height: 24px;
    padding: 0 10px;
    font-size: 12px;
    font-weight: 500;
    line-height: 1;
    font-family: inherit;
    color: var(--text-secondary);
    background: transparent;
    border: 1px solid transparent;
    border-radius: 4px;
    cursor: pointer;
    transition: all 0.18s ease;
    white-space: nowrap;

    svg {
      display: block;
      flex-shrink: 0;
    }

    &:hover:not(.active) {
      color: var(--text-body);
      background: var(--bg-segment-hover);
    }

    &.active {
      color: var(--text-segment-active);
      background: var(--bg-segment-active);
      border-color: var(--border-segment-active);
      font-weight: 600;
      box-shadow: var(--shadow-segment-active);
    }
  }
}

/* 内容主体：撑满弹窗剩余高度，溢出独立滚动 */
.modal-body {
  flex: 1;
  min-height: 0;
  padding: 16px 20px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
}
</style>
