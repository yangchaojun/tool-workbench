import { z } from 'zod'

/** 标签名长度上限：名称生成须遵守——落盘后超长会让整个工作区被判坏丢弃 */
export const TAB_NAME_MAX_LENGTH = 120

const persistedTabSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1).max(TAB_NAME_MAX_LENGTH).default('Untitled'),
  input: z.string().max(262_144).default(''),
})

const multiTabPersistSchema = z.object({
  version: z.literal(2),
  tabs: z.array(persistedTabSchema).min(1),
  activeTabId: z.string().min(1),
})

export const jsonEditorPersistSchema = z.union([
  multiTabPersistSchema,
  z.object({ input: z.string().max(262_144).default('') }),
])

export type JsonEditorPersist = z.output<typeof jsonEditorPersistSchema>
export type PersistedJsonTab = z.output<typeof persistedTabSchema>
export type MultiTabPersist = z.output<typeof multiTabPersistSchema>

export function nextUntitledTabName(names: readonly string[]): string {
  const used = new Set(names)
  let index = 1
  while (used.has(`Untitled ${index}`)) index += 1
  return `Untitled ${index}`
}

export function nextTabName(base: string, names: readonly string[]): string {
  const trimmed = base.trim()
  if (trimmed === '') return nextUntitledTabName(names)
  const used = new Set(names)
  const extensionIndex = trimmed.lastIndexOf('.')
  // 扩展名过长时主体和序号留不出位置，不再单独保留
  const extension =
    extensionIndex > 0 && trimmed.length - extensionIndex <= TAB_NAME_MAX_LENGTH - 4
      ? trimmed.slice(extensionIndex)
      : ''
  const stem = extension === '' ? trimmed : trimmed.slice(0, extensionIndex)
  let index = 1
  for (;;) {
    const ordinal = index === 1 ? '' : ` ${index}`
    // 截断只动主体，序号与扩展名完整保留：截断后不同序号不会撞名
    const kept = stem.slice(0, TAB_NAME_MAX_LENGTH - ordinal.length - extension.length)
    const candidate = `${kept}${ordinal}${extension}`
    if (!used.has(candidate)) return candidate
    index += 1
  }
}

/** 序列化后的完整工作区预算，包含标签名和 JSON 元数据。 */
export const TAB_PERSIST_BUDGET_BYTES = 256 * 1024

function workspaceBytes(tabs: readonly { id: string; name: string; input: string }[], activeTabId: string): number {
  return new TextEncoder().encode(JSON.stringify({ version: 2, tabs, activeTabId })).length
}

export function persistedTabsWithinBudget<T extends { id: string; name: string; input: string }>(
  tabs: readonly T[],
  activeTabId: string,
  budgetBytes = TAB_PERSIST_BUDGET_BYTES,
): T[] {
  let candidates = tabs
  if (workspaceBytes(candidates, activeTabId) <= budgetBytes) return [...candidates]

  candidates = tabs.slice(0, -1)
  if (candidates.length > 0 && workspaceBytes(candidates, candidates[0].id) <= budgetBytes) {
    return [...candidates]
  }

  const first = tabs[0]
  if (first === undefined) return []
  const empty = { ...first, input: '' }
  return workspaceBytes([empty], empty.id) <= budgetBytes ? [empty] : []
}
