import { describe, expect, it } from 'vitest'
import fc from 'fast-check'

import {
  escapeJsonText,
  unicodeDecode,
  unicodeEncode,
  unescapeJsonText,
  type UnicodeMode,
} from './codec'

describe('转义 / 反转义', () => {
  it('转义：整段文本变为字符串字面量', () => {
    expect(escapeJsonText('{"a":1}')).toBe('"{\\"a\\":1}"')
  })

  it('反转义：字面量还原内层文本', () => {
    expect(unescapeJsonText('"{\\"a\\":1}"')).toBe('{"a":1}')
  })

  it('反转义：非字符串字面量报错', () => {
    expect(() => unescapeJsonText('123')).toThrow('字符串字面量')
    expect(() => unescapeJsonText('"未闭合')).toThrow('字符串字面量')
  })
})

describe('Unicode 编解码', () => {
  it('编码：全部模式连 ASCII 也转', () => {
    expect(unicodeEncode('A中', 'all')).toBe('\\u0041\\u4e2d')
  })

  it('编码：仅非 ASCII 模式保留可打印 ASCII', () => {
    expect(unicodeEncode('a中b', 'non-ascii')).toBe('a\\u4e2db')
    // 控制字符仍转义
    expect(unicodeEncode('\n', 'non-ascii')).toBe('\\u000a')
  })

  it('编码：代理对（emoji）逐码位展开', () => {
    expect(unicodeEncode('😀', 'all')).toBe('\\ud83d\\ude00')
  })

  it('编码：孤立代理、DEL 与空串', () => {
    expect(unicodeEncode('\ud800x\udc00', 'all')).toBe('\\ud800\\u0078\\udc00')
    // 0x7f 在可打印 ASCII 之外，仅非 ASCII 模式也转义
    expect(unicodeEncode('\x7f', 'non-ascii')).toBe('\\u007f')
    expect(unicodeEncode('', 'all')).toBe('')
  })

  it('解码：\\uXXXX 还原', () => {
    expect(unicodeDecode('\\u4e2d\\u6587')).toBe('中文')
    expect(unicodeDecode('\\ud83d\\ude00')).toBe('😀')
  })

  it('解码：无效序列原样保留', () => {
    expect(unicodeDecode('\\u12g4 中文')).toBe('\\u12g4 中文')
  })

  it('编解码往返一致', () => {
    const text = 'Hello 世界 😀 "quotes"\n'
    expect(unicodeDecode(unicodeEncode(text, 'all'))).toBe(text)
  })
})

// 改造前 unicodeEncode 的原样拷贝：新实现必须与它逐字节一致
function legacyUnicodeEncode(text: string, mode: UnicodeMode): string {
  let result = ''
  for (const ch of text) {
    const code = ch.codePointAt(0) ?? 0
    if (mode === 'non-ascii' && code >= 0x20 && code <= 0x7e) {
      result += ch
      continue
    }
    if (code > 0xffff) {
      const high = Math.floor((code - 0x10000) / 0x400) + 0xd800
      const low = ((code - 0x10000) % 0x400) + 0xdc00
      result += `\\u${legacyHex4(high)}\\u${legacyHex4(low)}`
    } else {
      result += `\\u${legacyHex4(code)}`
    }
  }
  return result
}

function legacyHex4(code: number): string {
  return code.toString(16).padStart(4, '0')
}

/** 任意 UTF-16 码元：含控制字符、孤立代理与随机拼合的代理对 */
const anyCodeUnit = fc.integer({ min: 0, max: 0xffff }).map((code) => String.fromCharCode(code))

describe('unicodeEncode 与改造前的实现等价', () => {
  it('任意 16 位码元序列在两种模式下输出一致', () => {
    fc.assert(
      fc.property(
        fc.string({ unit: anyCodeUnit, maxLength: 40 }),
        fc.constantFrom<UnicodeMode>('all', 'non-ascii'),
        (text, mode) => {
          expect(unicodeEncode(text, mode)).toBe(legacyUnicodeEncode(text, mode))
        },
      ),
      { numRuns: 1000 },
    )
  })
})
