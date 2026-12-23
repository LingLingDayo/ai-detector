<script setup lang="ts">
import { ref, computed, watch } from "vue";
import type { ProbeStepItem } from "../types";
import ProbeModalHeader from "./probe-detail/ProbeModalHeader.vue";
import ProbePromptSection from "./probe-detail/ProbePromptSection.vue";
import ProbeAnswerSection from "./probe-detail/ProbeAnswerSection.vue";
import ProbeModalFooter from "./probe-detail/ProbeModalFooter.vue";

const props = defineProps<{
  isOpen: boolean;
  steps: ProbeStepItem[];
  initialIndex: number;
  isRunning?: boolean;
  title?: string;
}>();

const emit = defineEmits<{
  (e: "close"): void;
  (e: "refreshSingleQuestion", index: number): void;
  (e: "retrySingleQuestion", index: number): void;
}>();

const activeIndex = ref(props.initialIndex);

watch(
  () => props.initialIndex,
  (newIdx) => {
    activeIndex.value = newIdx;
  }
);

watch(
  () => props.isOpen,
  (open) => {
    if (open) {
      activeIndex.value = props.initialIndex;
    }
  }
);

const currentStep = computed<ProbeStepItem | null>(() => {
  return props.steps[activeIndex.value] ?? null;
});

function selectStep(idx: number): void {
  if (idx >= 0 && idx < props.steps.length) {
    activeIndex.value = idx;
  }
}
</script>

<template>
  <Teleport to="body">
    <div
      v-if="isOpen && currentStep"
      class="probe-modal-backdrop"
      @click.self="emit('close')"
    >
      <div
        class="probe-modal-dialog"
        role="dialog"
        aria-modal="true"
        :aria-labelledby="`modal-title-${activeIndex}`"
      >
        <!-- 弹窗顶栏 -->
        <ProbeModalHeader
          :steps="steps"
          :active-index="activeIndex"
          :title="title"
          @select-step="selectStep"
          @close="emit('close')"
        />

        <!-- 弹窗主体内容 -->
        <div class="probe-modal-body">
          <ProbePromptSection
            :prompt="currentStep.prompt"
            :question-template="currentStep.template"
            :max-reasoning-tokens="currentStep.maxReasoningTokens"
            :expected-count="currentStep.expectedCount"
            :expected-answer="currentStep.expectedAnswer"
            :optimal-circle="currentStep.optimalCircle"
            :optimal-star="currentStep.optimalStar"
            :is-running="isRunning"
            @refresh-single="emit('refreshSingleQuestion', activeIndex)"
          />

          <ProbeAnswerSection
            :step="currentStep"
            :is-running="isRunning"
            @retry="emit('retrySingleQuestion', activeIndex)"
          />
        </div>

        <!-- 弹窗底栏 -->
        <ProbeModalFooter
          v-if="steps.length > 1"
          :active-index="activeIndex"
          :total-steps="steps.length"
          @select-step="selectStep"
        />
      </div>
    </div>
  </Teleport>
</template>

<style lang="scss" scoped>
.probe-modal-backdrop {
  position: fixed;
  inset: 0;
  background: var(--backdrop-color);
  backdrop-filter: blur(8px);
  -webkit-backdrop-filter: blur(8px);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 9999;
  padding: 16px;
  animation: fadeIn 0.18s cubic-bezier(0.16, 1, 0.3, 1);
}

.probe-modal-dialog {
  background: var(--bg-card);
  border: 1px solid var(--border-glow);
  border-radius: var(--radius-lg);
  width: 100%;
  max-width: 720px;
  max-height: 88vh;
  display: flex;
  flex-direction: column;
  box-shadow: var(--shadow-modal);
  animation: modalScaleUp 0.2s cubic-bezier(0.16, 1, 0.3, 1);
  overflow: hidden;

  .probe-modal-body {
    padding: 16px 20px;
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    gap: 16px;
  }
}
</style>
