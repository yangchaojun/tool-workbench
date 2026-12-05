<script setup lang="ts">
import { computed } from 'vue'
import { NIcon } from 'naive-ui'
import { ChevronDownOutline, ChevronForwardOutline } from '@vicons/ionicons5'

import { jsonValueType, jsonValueTypeLabels } from './treeTypes'
import type { DiffRow } from '../diff/diffRows'

/**
 * Diff 结果树的单行节点（虚拟滚动用，不递归渲染子节点——子行由
 * flattenDiff 扁平化后经 NVirtualList 按视口渲染，见 ADR-0005）。
 * 新增=绿、删除=红（删除线）、修改=琥珀。
 */

const props = defineProps<{ row: DiffRow }>()
const emit = defineEmits<{ toggle: [] }>()

const node = computed(() => props.row.node)
const hasChildren = computed(() => node.value.children.length > 0)

const kindLeft = computed(() =>
  node.value.leftType !== null ? jsonValueTypeLabels[node.value.leftType] : '',
)
const kindRight = computed(() =>
  node.value.rightType !== null ? jsonValueTypeLabels[node.value.rightType] : '',
)

const statusMark = computed(() => {
  switch (node.value.status) {
    case 'added':
      return '+'
    case 'removed':
      return '−'
    case 'changed':
      return '~'
    default:
      return ''
  }
})

const rowClass = computed(() => {
  switch (node.value.status) {
    case 'added':
      return 'bg-accent-50 text-accent'
    case 'removed':
      return 'bg-destructive-soft text-destructive line-through decoration-destructive'
    case 'changed':
      return 'bg-warning-soft text-json-number'
    default:
      return ''
  }
})

function preview(value: unknown): string {
  if (typeof value === 'string') {
    const quoted = `"${value}"`
    return quoted.length > 60 ? `${quoted.slice(0, 59)}…` : quoted
  }
  if (value === null || typeof value !== 'object') return String(value)
  const kind = jsonValueType(value)
  if (kind === 'object') return `{…} ${Object.keys(value).length} 个键`
  return `[…] ${(value as unknown[]).length} 项`
}
</script>

<template>
  <div
    class="group flex items-start gap-1 rounded px-1 hover:bg-muted"
    :class="rowClass"
    :style="{ paddingLeft: `${row.depth * 14 + 2}px` }"
  >
    <button
      v-if="hasChildren"
      type="button"
      class="mt-0.5 shrink-0 cursor-pointer rounded p-0.5 text-muted-foreground hover:text-foreground"
      :aria-label="row.open ? '折叠' : '展开'"
      @click="emit('toggle')"
    >
      <NIcon :size="13">
        <ChevronDownOutline v-if="row.open" />
        <ChevronForwardOutline v-else />
      </NIcon>
    </button>
    <span v-else class="inline-block w-[18px] shrink-0" />

    <span
      v-if="statusMark !== ''"
      class="mt-0.5 w-4 shrink-0 select-none text-center font-bold"
    >{{ statusMark }}</span>
    <span v-else class="w-4 shrink-0" />

    <div class="min-w-0 flex-1 break-all">
      <span v-if="row.depth === 0" class="text-muted-foreground">(根)</span>
      <template v-else>
        <span class="font-medium text-foreground">"{{ node.key }}"</span>
        <span class="text-muted-foreground">:&nbsp;</span>
      </template>

      <template v-if="hasChildren && row.open">
        <span class="text-muted-foreground">{{ node.leftType !== null || node.rightType !== null ? '' : Array.isArray(node.left) ? '[' : '{' }}</span>
      </template>
      <template v-else-if="hasChildren">
        <span class="text-muted-foreground">{{ Array.isArray(node.left) || Array.isArray(node.right) ? '[…]' : '{…}' }}</span>
      </template>
      <template v-else-if="node.typeChanged">
        <span class="text-muted-foreground">{{ kindLeft }} → </span>
        <span>{{ preview(node.right) }}</span>
        <span class="ml-1 text-xs text-muted-foreground">（{{ kindLeft }} 改为 {{ kindRight }}）</span>
      </template>
      <template v-else>
        <span>{{ preview(node.status === 'removed' ? node.left : node.right) }}</span>
        <span v-if="node.status === 'changed'" class="ml-1 text-xs text-muted-foreground" :title="preview(node.left)">
          原值：{{ preview(node.left) }}
        </span>
      </template>
    </div>
  </div>
</template>
