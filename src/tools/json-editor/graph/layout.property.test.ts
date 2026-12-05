import { describe, expect, it } from 'vitest'
import fc from 'fast-check'

import { TABLE_COL_MAX, TABLE_COL_MIN, tableColumnWidth, type TableCell } from './buildGraph'

const cells = (values: string[]): TableCell[] => values.map((value) => ({ kind: 'string', value }))

describe('表格列宽', () => {
  it('列宽有上下界，加入更多单元格只增不减（2e27827）', () => {
    fc.assert(
      fc.property(
        fc.string({ maxLength: 20 }),
        fc.array(fc.string({ maxLength: 400 }), { maxLength: 5 }),
        fc.string({ maxLength: 400 }),
        (header, values, added) => {
          const before = tableColumnWidth(header, cells(values))
          expect(before).toBeGreaterThanOrEqual(TABLE_COL_MIN)
          expect(before).toBeLessThanOrEqual(TABLE_COL_MAX)
          expect(tableColumnWidth(header, cells([...values, added]))).toBeGreaterThanOrEqual(before)
        },
      ),
    )
    expect(tableColumnWidth('id', cells(['x'.repeat(20)]))).toBeGreaterThan(TABLE_COL_MIN)
  })
})
