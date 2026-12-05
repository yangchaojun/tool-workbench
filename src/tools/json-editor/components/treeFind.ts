/**
 * 树形视图的查找定位（CONTEXT.md「查找定位」）：按键名或字符串值匹配节点，
 * 返回命中的节点路径（前序）。纯函数，展开态与定位由调用方处理。
 */

import type { JsonPath } from '../editor/mutations'

/** 查找文本（已 trim 并转小写）命中的全部节点路径；空文本无命中 */
export function findMatches(data: unknown, query: string): JsonPath[] {
  const out: JsonPath[] = []
  if (query === '' || data === undefined) return out
  const path: string[] = []
  walk(data)
  return out

  /** 路径用栈复用，命中时才拷贝成独立数组 */
  function walk(value: unknown): void {
    if (path.length > 0) {
      const key = path[path.length - 1]!
      if (
        key.toLowerCase().includes(query) ||
        (typeof value === 'string' && value.toLowerCase().includes(query))
      ) {
        out.push([...path])
      }
    }
    if (value === null || typeof value !== 'object') return
    if (Array.isArray(value)) {
      value.forEach((item, i) => {
        path.push(String(i))
        walk(item)
        path.pop()
      })
    } else {
      for (const [k, v] of Object.entries(value)) {
        path.push(k)
        walk(v)
        path.pop()
      }
    }
  }
}
