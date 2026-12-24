<script setup lang="ts">
import { CustomSelect, SegmentedControl, type SelectOption } from "../common";
import { useCandyTestStore } from "../../stores/candyTest";
import { CANDY_TEMPLATES } from "../../data/candyTemplates";
import type { CandyTemplate } from "../../types";

const candy = useCandyTestStore();
const templateOptions: SelectOption[] = Object.entries(CANDY_TEMPLATES).map(
  ([value, { label, description }]) => ({ value, label, description })
);
const countOptions = [
  { value: "1", label: "单题", title: "测试一次" },
  { value: "3", label: "3 题", title: "同一模板独立测试三次，至少两次达标即通过" },
];
</script>

<template>
  <div class="candy-controls">
    <span>题目模板</span>
    <CustomSelect
      class="template-select"
      aria-label="题目模板"
      :model-value="candy.selectedTemplate"
      :options="templateOptions"
      :disabled="candy.isRunning"
      description-mode="tooltip"
      @change="candy.setTemplate($event as CandyTemplate)"
    />
    <SegmentedControl
      class="count-switch"
      aria-label="测试题数"
      :model-value="String(candy.totalCount)"
      :options="countOptions"
      :disabled="candy.isRunning"
      inline
      @change="candy.setQuestionCount($event === '1' ? 1 : 3)"
    />
  </div>
</template>

<style lang="scss" scoped>
.candy-controls {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 12px;
  color: var(--text-secondary);

  .template-select {
    width: 68px;

    :deep(.custom-select-trigger) {
      height: 29px;
      padding: 0 8px;
      gap: 4px;
      font-size: 12px;
    }

    :deep(.custom-select-options-list) {
      padding: 3px;
    }

    :deep(.custom-select-option) {
      padding: 5px 5px;
      gap: 4px;
      font-size: 12px;
    }
  }

  .count-switch {
    height: 29px;

    :deep(.segment) {
      min-width: 45px;
      line-height: 1;
    }
  }
}
</style>
