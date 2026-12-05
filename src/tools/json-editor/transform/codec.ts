/**
 * 转义 / 反转义 / Unicode 编解码（纯函数，语义见 CONTEXT.md）。
 * 转义 = 整段文本编码为一个 JSON 字符串字面量；反转义 = 字面量还原为内层文本；
 * Unicode 编解码 = \uXXXX 转义序列与原生字符互转，不含 Base64 / percent-encoding。
 */

/** 把整段文本编码为一个 JSON 字符串字面量（含首尾引号） */
export function escapeJsonText(text: string): string {
  return JSON.stringify(text)
}

/** 反转义输入不是合法字符串字面量时抛出（与解析失败区分） */
export class UnescapeTypeError extends Error {}

/** 把 JSON 字符串字面量还原为内层文本；不是合法字面量时抛出中文错误 */
export function unescapeJsonText(text: string): string {
  const trimmed = text.trim()
  try {
    const value: unknown = JSON.parse(trimmed)
    if (typeof value !== 'string') throw new UnescapeTypeError()
    return value
  } catch (error) {
    if (error instanceof UnescapeTypeError) {
      throw new Error('输入必须是 JSON 字符串字面量（以双引号包裹）')
    }
    throw new Error('不是合法的 JSON 字符串字面量（检查引号与转义是否完整）')
  }
}

/** \uXXXX 与原生字符互转的档位 */
export type UnicodeMode = 'all' | 'non-ascii'

/** 0-9、a-f 的 ASCII 码，按码元每 4 位取一个 */
const HEX_DIGITS = [
  0x30, 0x31, 0x32, 0x33, 0x34, 0x35, 0x36, 0x37, 0x38, 0x39, 0x61, 0x62, 0x63, 0x64, 0x65, 0x66,
]
const byteDecoder = new TextDecoder()

/** 把文本中的字符编码为 \uXXXX 转义序列 */
export function unicodeEncode(text: string, mode: UnicodeMode): string {
  const keepAscii = mode === 'non-ascii'
  // 按 UTF-16 码元逐个转义：代理对自然拆成高、低位各 4 位十六进制，与按码点转义结果相同。
  // 输出恒为 ASCII，写入字节缓冲后一次解码——逐字符拼字符串在大输入上是数量级的差距
  const out = new Uint8Array(text.length * 6)
  let k = 0
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i)
    if (keepAscii && code >= 0x20 && code <= 0x7e) {
      out[k++] = code
      continue
    }
    out[k++] = 0x5c // \
    out[k++] = 0x75 // u
    out[k++] = HEX_DIGITS[code >>> 12]!
    out[k++] = HEX_DIGITS[(code >>> 8) & 15]!
    out[k++] = HEX_DIGITS[(code >>> 4) & 15]!
    out[k++] = HEX_DIGITS[code & 15]!
  }
  return byteDecoder.decode(k === out.length ? out : out.subarray(0, k))
}

/** 把 \uXXXX 转义序列还原为原生字符；无效序列原样保留 */
export function unicodeDecode(text: string): string {
  return text.replace(/\\u([0-9a-fA-F]{4})/g, (_match, hex: string) =>
    String.fromCharCode(parseInt(hex, 16)),
  )
}
