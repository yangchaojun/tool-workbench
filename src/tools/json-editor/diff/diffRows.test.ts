import { describe, expect, it } from 'vitest'
import fc from 'fast-check'

import { diffJson, type DiffNode } from './diff'
import { defaultOpen, flattenDiff, type DiffRow } from './diffRows'

const SEP = '\u001f'
const CLOSE = '\u0000close'

const sample: DiffNode = diffJson(
  { a: 1, b: { x: 1, y: 2 }, c: [1, 2], d: { same: true } },
  { a: 1, b: { x: 1, y: 3 }, c: [1, 2, 3], d: { same: true } },
)

/** [key, 类型, 深度, 是否展开]：足以钉住行序与层级 */
const shape = (rows: DiffRow[]) => rows.map((row) => [row.key, row.type, row.depth, row.open])

describe('flattenDiff', () => {
  it('默认规则：根与含差异的容器展开，无差异的容器折叠', () => {
    const rows = flattenDiff(sample, (_key, suggested) => suggested)
    expect(shape(rows)).toEqual([
      ['n:', 'node', 0, true],
      [`n:${SEP}a`, 'node', 1, false],
      [`n:${SEP}b`, 'node', 1, true],
      [`n:${SEP}b${SEP}x`, 'node', 2, false],
      [`n:${SEP}b${SEP}y`, 'node', 2, false],
      [`n:${SEP}b${CLOSE}`, 'close', 1, false],
      [`n:${SEP}c`, 'node', 1, true],
      [`n:${SEP}c${SEP}0`, 'node', 2, false],
      [`n:${SEP}c${SEP}1`, 'node', 2, false],
      [`n:${SEP}c${SEP}2`, 'node', 2, false],
      [`n:${SEP}c${CLOSE}`, 'close', 1, false],
      [`n:${SEP}d`, 'node', 1, false],
      [`n:${CLOSE}`, 'close', 0, false],
    ])
    expect(rows[0]?.node).toBe(sample)
    expect(rows[5]?.node).toBe(sample.children[1])
  })

  it('折叠的容器不产生子行；isOpen 可推翻默认规则强制展开', () => {
    expect(shape(flattenDiff(sample, () => false))).toEqual([['n:', 'node', 0, false]])
    const all = flattenDiff(sample, () => true)
    expect(shape(all.slice(-4, -1))).toEqual([
      [`n:${SEP}d`, 'node', 1, true],
      [`n:${SEP}d${SEP}same`, 'node', 2, false],
      [`n:${SEP}d${CLOSE}`, 'close', 1, false],
    ])
  })

  it('两份数据完全相同时根节点带括号展开，叶子行各自渲染', () => {
    const rows = flattenDiff(diffJson({ k: 'v' }, { k: 'v' }), (_key, suggested) => suggested)
    expect(shape(rows)).toEqual([
      ['n:', 'node', 0, true],
      [`n:${SEP}k`, 'node', 1, false],
      [`n:${CLOSE}`, 'close', 0, false],
    ])
  })
})

describe('defaultOpen', () => {
  it('根恒展开；容器以是否含差异为准，叶子为 false', () => {
    expect(defaultOpen(sample, 0)).toBe(true)
    expect(defaultOpen(sample, 3)).toBe(true)
    expect(defaultOpen(sample.children[0]!, 1)).toBe(false)
    expect(defaultOpen(sample.children[3]!, 1)).toBe(false)
  })
})

/** 旧 DiffTree 的递归渲染规则：每个节点一行，展开则跟子节点与一条闭合行 */
function legacyRows(
  node: DiffNode,
  depth: number,
  key: string,
  isOpen: (key: string, suggested: boolean) => boolean,
): DiffRow[] {
  const open = node.children.length > 0 && isOpen(key, defaultOpen(node, depth))
  const own: DiffRow = { key, type: 'node', node, depth, open }
  if (!open) return [own]
  return [
    own,
    ...node.children.flatMap((child) => legacyRows(child, depth + 1, key + SEP + child.key, isOpen)),
    { key: key + CLOSE, type: 'close', node, depth, open: false },
  ]
}

describe('flattenDiff 与递归渲染规则等价', () => {
  it('任意两份 JSON、任意强制展开集合下，行序列一致且行 key 全局唯一', () => {
    fc.assert(
      fc.property(
        fc.jsonValue(),
        fc.jsonValue(),
        fc.dictionary(fc.string({ maxLength: 6 }), fc.boolean()),
        (left, right, forced) => {
          const root = diffJson(left, right)
          const isOpen = (key: string, suggested: boolean) => forced[key] ?? suggested
          const rows = flattenDiff(root, isOpen)
          expect(rows).toEqual(legacyRows(root, 0, 'n:', isOpen))
          expect(new Set(rows.map((row) => row.key)).size).toBe(rows.length)
        },
      ),
      { numRuns: 300 },
    )
  })
})
