import { describe, expect, it } from 'vitest'
import fc from 'fast-check'

import { locateResultPath } from './locateResult'
import { getAtPath, type JsonPath } from '../editor/mutations'

const data = {
  store: {
    book: [
      { title: 'A', price: 10 },
      { title: 'B', price: 30 },
    ],
    title: 'shop',
  },
  tag: { price: 10 },
}

describe('locateResultPath', () => {
  it('引用命中的结果（JSONPath）：返回它在数据源里的路径', () => {
    expect(locateResultPath(data, data.store.book[1])).toEqual(['store', 'book', '1'])
  })

  it('结构相等的新对象（JMESPath 投影）：同样能定位', () => {
    expect(locateResultPath(data, { title: 'B', price: 30 })).toEqual(['store', 'book', '1'])
  })

  it('多个等值节点时取前序第一个', () => {
    expect(locateResultPath(data, { price: 10 })).toEqual(['tag'])
    expect(locateResultPath(data, 10)).toEqual(['store', 'book', '0', 'price'])
  })

  it('根不算结果，整体等值时返回 null', () => {
    expect(locateResultPath(data, data)).toBeNull()
    expect(locateResultPath(data, JSON.parse(JSON.stringify(data)))).toBeNull()
  })

  it('没有等值节点时返回 null', () => {
    expect(locateResultPath(data, { title: 'Z' })).toBeNull()
    expect(locateResultPath(data, null)).toBeNull()
  })
})

// 改造前 QueryPanel.findPath 的原样拷贝：新实现必须与它给出同一个路径
function legacyFindPath(data: unknown, target: unknown, path: JsonPath = []): JsonPath | null {
  if (legacyDeepEqual(data, target) && path.length > 0) return path
  if (data !== null && typeof data === 'object') {
    if (Array.isArray(data)) {
      for (let i = 0; i < data.length; i += 1) {
        const found = legacyFindPath(data[i], target, [...path, String(i)])
        if (found !== null) return found
      }
    } else {
      for (const [k, v] of Object.entries(data)) {
        const found = legacyFindPath(v, target, [...path, k])
        if (found !== null) return found
      }
    }
  }
  return null
}

function legacyDeepEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false
  return JSON.stringify(a) === JSON.stringify(b)
}

/** 数据源里全部非根节点的路径（前序） */
function allPaths(value: unknown, path: JsonPath = [], out: JsonPath[] = []): JsonPath[] {
  if (value === null || typeof value !== 'object') return out
  const entries = Array.isArray(value)
    ? value.map((item, index) => [String(index), item] as const)
    : Object.entries(value as Record<string, unknown>)
  for (const [key, child] of entries) {
    const childPath = [...path, key]
    out.push(childPath)
    allPaths(child, childPath, out)
  }
  return out
}

/** 深拷贝并反转每层对象的键序：结论不应受目标键序影响之外的因素干扰 */
function reversedClone(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(reversedClone)
  if (value === null || typeof value !== 'object') return value
  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>)
      .reverse()
      .map(([key, child]) => [key, reversedClone(child)]),
  )
}

describe('locateResultPath 与改造前的实现等价', () => {
  it('目标是某节点的引用、深拷贝、逆序拷贝或无关值时，结论一致', () => {
    fc.assert(
      fc.property(fc.jsonValue(), fc.nat(), fc.jsonValue(), (source, pick, unrelated) => {
        const paths = allPaths(source)
        const node = paths.length === 0 ? undefined : getAtPath(source, paths[pick % paths.length]!)
        for (const target of [node, reversedClone(node), unrelated]) {
          expect(locateResultPath(source, target)).toEqual(legacyFindPath(source, target))
        }
      }),
      { numRuns: 500 },
    )
  })
})
