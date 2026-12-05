/**
 * 查询结果定位：在数据源里前序 DFS，返回第一个与目标深相等的非根节点路径，
 * 找不到返回 null。目标既可能是数据源里的引用（JSONPath），也可能是新建的等值
 * （JMESPath 投影），所以不能只靠引用相等。
 */

import type { JsonPath } from '../editor/mutations'

export function locateResultPath(data: unknown, target: unknown): JsonPath | null {
  const segments: string[] = []
  return visit(data) ? segments : null

  function visit(node: unknown): boolean {
    if (segments.length > 0 && sameJson(node, target)) return true
    if (node === null || typeof node !== 'object') return false
    if (Array.isArray(node)) {
      for (let i = 0; i < node.length; i += 1) {
        segments.push(String(i))
        if (visit(node[i])) return true
        segments.pop()
      }
      return false
    }
    const record = node as Record<string, unknown>
    for (const key of Object.keys(record)) {
      segments.push(key)
      if (visit(record[key])) return true
      segments.pop()
    }
    return false
  }
}

/**
 * JSON 语义的深相等：逐层结构比较，失配即止。对象按键序比较，结论与逐字序列化
 * 比较一致——但不会让每个路过的节点都付一遍整棵子树的序列化成本。
 */
function sameJson(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') return false
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false
    for (let i = 0; i < a.length; i += 1) {
      if (!sameJson(a[i], b[i])) return false
    }
    return true
  }
  const left = a as Record<string, unknown>
  const right = b as Record<string, unknown>
  const leftKeys = Object.keys(left)
  const rightKeys = Object.keys(right)
  if (leftKeys.length !== rightKeys.length) return false
  for (let i = 0; i < leftKeys.length; i += 1) {
    const key = leftKeys[i]!
    if (key !== rightKeys[i] || !sameJson(left[key], right[key])) return false
  }
  return true
}
