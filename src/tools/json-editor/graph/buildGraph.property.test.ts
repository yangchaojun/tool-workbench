import { describe, expect, it } from 'vitest'
import fc from 'fast-check'

import { buildGraph, graphNodeId } from './buildGraph'
import { TABLE_COL, TABLE_INDEX_COL, nodeWidth } from './layout'

const scalar = fc.oneof(fc.string({ maxLength: 300 }), fc.integer(), fc.boolean(), fc.constant(null))
/** 键名偏向 Object.prototype 上的属性名，覆盖 `in` 与自有属性的差别 */
const key = fc.oneof(
  fc.constantFrom('toString', 'constructor', '__proto__', 'hasOwnProperty'),
  fc.string({ maxLength: 8 }),
)
/** 全是空对象的数组没有列、不成表（走常规卡片），这里保证每行至少一个键 */
const rows = fc
  .array(fc.array(fc.tuple(key, scalar), { minLength: 1, maxLength: 5 }).map(Object.fromEntries), {
    minLength: 1,
    maxLength: 6,
  })
  .map((value) => value as Record<string, unknown>[])

function tableNode(value: unknown) {
  return buildGraph({ rows: value }, new Set([graphNodeId(['rows'])])).nodes[1]!
}

describe('图谱表格单元格', () => {
  it('单元格保留完整值，缺省列补空单元格（2e27827）', () => {
    fc.assert(
      fc.property(rows, (rows) => {
        const node = tableNode(rows)
        expect(node.tableColumns).not.toBeNull()
        node.tableCells.forEach((cells, rowIndex) => {
          cells.forEach((cell, columnIndex) => {
            const column = node.tableColumns![columnIndex]!
            if (Object.hasOwn(rows[rowIndex]!, column)) {
              const value = rows[rowIndex]![column]
              expect(JSON.parse(cell.value)).toEqual(value)
              expect(cell.kind).toBe(value === null ? 'null' : typeof value)
            } else {
              expect(cell).toEqual({ kind: 'null', value: '' })
            }
          })
        })
      }),
    )
  })

  it('表格节点宽度跟随列内容，而不是每列恒为最小宽度（2e27827）', () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 200 }), fc.nat({ max: 200 }), (value, extra) => {
        expect(nodeWidth(tableNode([{ description: value + 'x'.repeat(extra) }]))).toBeGreaterThanOrEqual(
          nodeWidth(tableNode([{ description: value }])),
        )
      }),
    )
    expect(nodeWidth(tableNode([{ description: 'x'.repeat(20) }]))).toBeGreaterThan(
      TABLE_INDEX_COL + TABLE_COL,
    )
  })
})
