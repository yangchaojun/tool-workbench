import { describe, expect, it } from 'vitest'
import fc from 'fast-check'

import { flattenTree, type TreeRow } from './treeRows'
import { pathKey } from './treeState'
import { jsonValueType } from './treeTypes'
import type { JsonPath } from '../editor/mutations'

/** 只展开前 2 层（与树形视图默认行为一致） */
const defaultOpen = (_path: JsonPath, depth: number) => depth < 2
const noneOpen = () => false
const allOpen = () => true

const doc = {
  name: 'demo',
  tags: ['a', 'b'],
  meta: { created: 1, nested: { deep: true } },
}

function nodeRows(rows: TreeRow[]): TreeRow[] {
  return rows.filter((r) => r.type === 'node')
}

describe('flattenTree', () => {
  it('标量根只有一行 node', () => {
    const rows = flattenTree(42, allOpen)
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ type: 'node', kind: 'number', depth: 0, open: false })
  })

  it('容器折叠时只有自身一行（open=false，无闭合行）', () => {
    const rows = flattenTree(doc, noneOpen)
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ type: 'node', kind: 'object', open: false, childCount: 3 })
  })

  it('默认展开前 2 层：根与其子容器展开，孙层折叠；闭合行跟随', () => {
    const rows = flattenTree(doc, defaultOpen)
    const nodes = nodeRows(rows)
    // 根 + name + tags + a/b + meta + created + nested = 7 个可见节点
    expect(nodes.map((r) => r.path.join('.'))).toEqual([
      '',
      'name',
      'tags',
      'tags.0',
      'tags.1',
      'meta',
      'meta.created',
      'meta.nested',
    ])
    // tags、meta 与根对象展开后各有闭合行；nested 折叠（depth 2）不产生
    expect(rows.filter((r) => r.type === 'close')).toHaveLength(3)
    // nested 折叠（depth 2），不出现其子节点
    const nested = nodes.find((r) => r.path.join('.') === 'meta.nested')
    expect(nested?.open).toBe(false)
    expect(nested?.childCount).toBe(1)
  })

  it('数组子项 parentIsArray=true，对象子项为 false', () => {
    const rows = flattenTree(doc, defaultOpen)
    const tag = nodeRows(rows).find((r) => r.path.join('.') === 'tags.0')
    const name = nodeRows(rows).find((r) => r.path.join('.') === 'name')
    expect(tag?.parentIsArray).toBe(true)
    expect(name?.parentIsArray).toBe(false)
  })

  it('展开的空容器产生 empty 行而非闭合行', () => {
    const rows = flattenTree({ empty: [], obj: {} }, allOpen)
    const empties = rows.filter((r) => r.type === 'empty')
    expect(empties).toHaveLength(2)
    expect(rows.filter((r) => r.type === 'close').map((r) => r.name)).toEqual(['}'])
  })

  it('所有行的 key 唯一（node/closed/empty 混合）', () => {
    const rows = flattenTree({ a: { b: [1, { c: 2 }] }, d: [] }, allOpen)
    const keys = rows.map((r) => r.key)
    expect(new Set(keys).size).toBe(keys.length)
  })

  it('node 行 key 与 pathKey 一致（供定位/拖拽复用）', () => {
    const rows = flattenTree(doc, defaultOpen)
    const name = nodeRows(rows).find((r) => r.name === 'name')
    expect(name?.key).toBe(pathKey(['name']))
  })

  it('根节点名为「(根)」，数组根的子项 parentIsArray=true', () => {
    const rows = flattenTree([1, 2], defaultOpen)
    expect(rows[0].name).toBe('(根)')
    expect(nodeRows(rows).filter((r) => r.depth === 1).every((r) => r.parentIsArray)).toBe(true)
  })

  it('isOpen 收到的 key 即该容器节点行的 key', () => {
    const seen: string[] = []
    const rows = flattenTree(
      { a: { b: 1 }, c: [1], d: 2 },
      (_path, _depth, key) => {
        seen.push(key)
        return false
      },
    )
    expect(seen).toEqual(nodeRows(rows).filter((r) => r.isContainer).map((r) => r.key))
  })
})

// 改造前 flattenTree 的原样拷贝：新实现必须产出逐字段相同的行
function legacyFlattenTree(
  data: unknown,
  isOpen: (path: JsonPath, depth: number) => boolean,
  rootName = '(根)',
): TreeRow[] {
  const rows: TreeRow[] = []
  walk(data, [], rootName, 0, false)
  return rows

  function walk(value: unknown, path: JsonPath, name: string, depth: number, parentIsArray: boolean): void {
    const kind = jsonValueType(value)
    const isContainer = kind === 'object' || kind === 'array'
    const open = isContainer && isOpen(path, depth)
    const key = pathKey(path)
    rows.push({
      key,
      type: 'node',
      path,
      name,
      value,
      depth,
      parentIsArray,
      kind,
      isContainer,
      open,
      childCount: isContainer ? legacyChildEntries(value, kind).length : 0,
    })
    if (!open) return
    const children = legacyChildEntries(value, kind)
    if (children.length === 0) {
      rows.push({
        key: key + '\u0000empty',
        type: 'empty',
        path,
        name: kind === 'array' ? '空数组' : '空对象',
        value: undefined,
        depth: depth + 1,
        parentIsArray: false,
        kind: 'null',
        isContainer: false,
        open: false,
        childCount: 0,
      })
      return
    }
    const childIsArray = kind === 'array'
    for (const [childKey, childValue] of children) {
      walk(childValue, [...path, childKey], childKey, depth + 1, childIsArray)
    }
    rows.push({
      key: key + '\u0000close',
      type: 'close',
      path,
      name: kind === 'array' ? ']' : '}',
      value: undefined,
      depth,
      parentIsArray,
      kind,
      isContainer: true,
      open: true,
      childCount: children.length,
    })
  }
}

function legacyChildEntries(value: unknown, kind: TreeRow['kind']): Array<[string, unknown]> {
  if (kind === 'array') return (value as unknown[]).map((v, i) => [String(i), v] as [string, unknown])
  if (kind === 'object') return Object.entries(value as Record<string, unknown>)
  return []
}

describe('flattenTree 与改造前的实现等价', () => {
  it('任意 JSON 在各种展开判定下，行序列逐字段一致', () => {
    fc.assert(
      fc.property(fc.jsonValue({ maxDepth: 6 }), fc.integer({ min: 0, max: 9 }), (data, seed) => {
        // 混合「按深度」与「按路径」的判定，覆盖各种折叠组合
        const seeded = (path: JsonPath, depth: number) => (depth * 7 + path.length * 3 + seed) % 3 === 0
        for (const isOpen of [noneOpen, allOpen, defaultOpen, seeded]) {
          expect(flattenTree(data, isOpen)).toEqual(legacyFlattenTree(data, isOpen))
        }
      }),
      { numRuns: 300 },
    )
  })
})
