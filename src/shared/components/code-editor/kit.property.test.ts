import { describe, expect, it } from 'vitest'
import fc from 'fast-check'
import { EditorState, RangeSet, StateEffect } from '@codemirror/state'
import { EditorView } from '@codemirror/view'

import { buildBaseExtensions, setErrorMark } from './kit'

const extensions = buildBaseExtensions(false)
const customEffect = StateEffect.define<number>()

/** 同一事务里可能出现的其它 effect：自定义 effect 与 CodeMirror 自带的 scrollIntoView */
const otherEffects = fc.array(
  fc.oneof(
    fc.nat().map((value) => customEffect.of(value)),
    fc.nat().map((position) => EditorView.scrollIntoView(position)),
  ),
  { maxLength: 4 },
)

/** 取出错误标记（类名以 cm-error 开头的装饰），与高亮、选区等装饰区分 */
function errorMarks(state: EditorState): string[] {
  const marks: string[] = []
  for (const input of state.facet(EditorView.decorations)) {
    if (!(input instanceof RangeSet)) continue
    const cursor = input.iter()
    while (cursor.value !== null) {
      const className: string = cursor.value.spec.class
      if (className.startsWith('cm-error')) marks.push(`${cursor.from}-${cursor.to} ${className}`)
      cursor.next()
    }
  }
  return marks.sort()
}

describe('错误标记 StateField', () => {
  it('标记落在指定行；错误位置在行尾时下划线落在最后一个字符，空行只有行背景（下一属性的读数基准）', () => {
    const marksAt = (doc: string, pos: number) =>
      errorMarks(
        EditorState.create({ doc, extensions }).update({
          effects: [setErrorMark.of({ pos, message: 'boom' })],
        }).state,
      )
    expect(marksAt('abc\ndef', 1)).toEqual(['0-0 cm-errorLine', '1-3 cm-errorToken'])
    expect(marksAt('abc\ndef', 3)).toEqual(['0-0 cm-errorLine', '2-3 cm-errorToken'])
    expect(marksAt('abc\n\n', 4)).toEqual(['4-4 cm-errorLine'])
  })

  it('错误标记只由 setErrorMark 决定，同事务的其它 effect 不干扰（c602be3）', () => {
    const document = fc.string({ maxLength: 60 }).chain((text) => {
      const length = EditorState.create({ doc: text, extensions }).doc.length
      return fc.tuple(fc.constant(text), fc.integer({ min: 0, max: length }))
    })

    fc.assert(
      fc.property(document, fc.string({ maxLength: 20 }), otherEffects, ([doc, position], message, others) => {
        let alone = EditorState.create({ doc, extensions })
        let mixed = EditorState.create({ doc, extensions })
        for (const effect of [setErrorMark.of({ pos: position, message }), setErrorMark.of(null)]) {
          alone = alone.update({ effects: [effect] }).state
          mixed = mixed.update({ effects: [...others, effect, ...others] }).state
          expect(errorMarks(mixed)).toEqual(errorMarks(alone))
        }
      }),
    )
  })
})
