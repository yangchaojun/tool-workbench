import { describe, expect, it } from 'vitest'
import fc from 'fast-check'

import { findMatches } from './treeFind'
import type { JsonPath } from '../editor/mutations'

const doc = {
  name: 'demo',
  tags: ['alpha', 'beta'],
  meta: { title: 'Alpha spec', Alpha: 1, nested: { memo: 'x' } },
  count: 7,
}

describe('findMatches', () => {
  it('按键名或字符串值匹配（不区分大小写），前序返回', () => {
    expect(findMatches(doc, 'alpha')).toEqual([['tags', '0'], ['meta', 'title'], ['meta', 'Alpha']])
  })

  it('非字符串值不按内容匹配；空文本与未解析的数据无命中', () => {
    expect(findMatches(doc, '7')).toEqual([])
    expect(findMatches(doc, '')).toEqual([])
    expect(findMatches(undefined, 'a')).toEqual([])
  })

  it('每条命中的路径是独立数组', () => {
    const [first, second] = findMatches(doc, 'a')
    expect(first).toEqual(['name'])
    expect(second).toEqual(['tags'])
    expect(first).not.toBe(second)
  })
})

// 改造前 TreePane.vue 中 matches 的 walk 原样拷贝：新实现必须给出同一组路径
function legacyFindMatches(data: unknown, text: string): JsonPath[] {
  const query = text.trim().toLowerCase()
  if (query === '' || data === undefined) return []
  const out: JsonPath[] = []
  walk(data, [], query)
  return out

  function walk(value: unknown, path: JsonPath, q: string) {
    if (path.length > 0) {
      const key = path[path.length - 1]!
      if (key.toLowerCase().includes(q) || (typeof value === 'string' && value.toLowerCase().includes(q))) {
        out.push(path)
      }
    }
    if (value !== null && typeof value === 'object') {
      if (Array.isArray(value)) {
        value.forEach((item, i) => walk(item, [...path, String(i)], q))
      } else {
        for (const [k, v] of Object.entries(value)) walk(v, [...path, k], q)
      }
    }
  }
}

describe('findMatches 与改造前的实现等价', () => {
  it('任意 JSON 与任意查找文本（含待 trim 的空白、大小写），命中路径序列一致', () => {
    fc.assert(
      fc.property(
        fc.jsonValue({ maxDepth: 6 }),
        fc.string({ unit: 'binary-ascii', maxLength: 4 }),
        (data, raw) => {
          expect(findMatches(data, raw.trim().toLowerCase())).toEqual(legacyFindMatches(data, raw))
        },
      ),
      { numRuns: 500 },
    )
  })
})
