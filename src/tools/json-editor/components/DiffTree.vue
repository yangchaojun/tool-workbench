<script setup lang="ts">
import { computed, ref } from 'vue'
import { NVirtualList } from 'naive-ui'

import type { DiffNode } from '../diff/diff'
import { flattenDiff } from '../diff/diffRows'
import DiffRow from './DiffRow.vue'

/**
 * Diff 结果树：结果树按展开态扁平化后交给虚拟列表，只渲染视口内的行
 * （与树形视图同一做法，见 ADR-0005）。展开规则不变：根展开、含差异的容器展开。
 *
 * 各容器的展开态按行 key 记在 openById：首次出现时取默认规则并固定（等价于原先
 * 每个节点组件各持一份 open）。手动折叠会一并丢弃子树后代的记录——重新展开时
 * 它们回到默认规则，与原先「子组件随父容器折叠而卸载」一致。
 */

const props = defineProps<{ node: DiffNode }>()

/** 行 key → 展开态；非响应式，改动一律递增 openVersion 触发重算 */
const openById = new Map<string, boolean>()
const openVersion = ref(0)

const rows = computed(() => {
  void openVersion.value
  return flattenDiff(props.node, (key, suggested) => {
    const open = openById.get(key)
    if (open !== undefined) return open
    openById.set(key, suggested)
    return suggested
  })
})

function toggle(key: string): void {
  const open = openById.get(key) !== true
  openById.set(key, open)
  if (!open) {
    const prefix = `${key}\u001f`
    for (const descendant of openById.keys()) {
      if (descendant.startsWith(prefix)) openById.delete(descendant)
    }
  }
  openVersion.value += 1
}
</script>

<template>
  <NVirtualList
    :items="rows"
    :item-size="26"
    item-resizable
    class="max-h-[60vh] font-mono text-json"
  >
    <template #default="{ item }">
      <div
        v-if="item.type === 'close'"
        class="text-muted-foreground"
        :style="{ paddingLeft: `${item.depth * 14 + 2}px` }"
      >
        {{ Array.isArray(item.node.left) ? ']' : '}' }}
      </div>
      <DiffRow v-else :row="item" @toggle="toggle(item.key)" />
    </template>
  </NVirtualList>
</template>
