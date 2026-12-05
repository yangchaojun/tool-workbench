import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import fc from 'fast-check'
import { createPinia, disposePinia, getActivePinia, setActivePinia } from 'pinia'
import { nextTick, watch } from 'vue'

import { isRecord } from '../editor/mutations'
import { TAB_PERSIST_BUDGET_BYTES } from '../schemas'
import { useJsonEditorStore } from './jsonEditor'

const PERSIST_KEY = 'tw:json-editor:input'

type Store = ReturnType<typeof useJsonEditorStore>

let storage: Map<string, string>

beforeEach(() => {
  storage = new Map()
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => {
      storage.set(key, value)
    },
    removeItem: (key: string) => {
      storage.delete(key)
    },
  })
  vi.stubGlobal('window', globalThis)
  vi.stubGlobal(
    'fetch',
    vi.fn(() => Promise.resolve(new Response('{"loaded":true}', { status: 200 }))),
  )
  setActivePinia(createPinia())
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

/** 丢弃上一个 store 的监听与定时器，换一个空的 Pinia */
function newPinia() {
  const previous = getActivePinia()
  if (previous !== undefined) disposePinia(previous)
  setActivePinia(createPinia())
}

/** 每次运行一个全新的工作区（清空存储） */
function freshStore(): Store {
  storage.clear()
  newPinia()
  return useJsonEditorStore()
}

/** 等待挂起的防抖校验，使状态落定 */
const settle = () => vi.advanceTimersByTimeAsync(300)

/** 键入并等校验落定；先跳出合并窗口，使每次键入各成一个历史条目 */
async function type(store: Store, text: string) {
  await vi.advanceTimersByTimeAsync(800)
  store.setInput(text)
  await nextTick()
  await settle()
}

/**
 * 数据源诚实：文本合法即 result.ok 且 data 等于解析结果，非法即标记过期，
 * 空输入没有校验结论。合法性由 JSON.parse 判定，不预设生成器给的是哪一种。
 */
function expectConsistent(store: Store) {
  let parsed: unknown
  let ok = true
  try {
    parsed = JSON.parse(store.input)
  } catch {
    ok = false
  }
  if (store.input.trim() === '') {
    expect(store.result).toBeNull()
    expect(store.data).toBeUndefined()
    return
  }
  expect(store.result?.ok).toBe(ok)
  if (ok) {
    expect(store.data).toEqual(parsed)
    expect(store.dataStale).toBe(false)
  } else {
    expect(store.dataStale).toBe(store.data !== undefined)
  }
}

const jsonText = fc.json()
const typedText = fc.oneof(
  jsonText,
  fc.tuple(jsonText, fc.nat()).map(([text, cut]) => text.slice(0, cut % text.length)),
  fc.string({ maxLength: 12 }),
)
/** 一次键入序列：非空且相邻两步不同（重复文本不产生历史条目）；起始文本为空 */
const typedTexts = fc
  .array(typedText, { minLength: 1, maxLength: 6 })
  .filter((texts) => texts.every((text, index) => text !== '' && text !== texts[index - 1]))

describe('统一历史栈', () => {
  it('键入后撤销回到键入前的文本（a88df6e）', async () => {
    await fc.assert(
      fc.asyncProperty(typedTexts, async (texts) => {
        const store = freshStore()
        for (const text of texts) await type(store, text)

        for (let index = texts.length - 1; index >= 0; index -= 1) {
          expect(store.undo()).toBe(true)
          expect(store.input).toBe(texts[index - 1] ?? '')
        }
        expect(store.undo()).toBe(false)
      }),
    )
  })

  it('撤销 / 重做后数据源与文本一致，非法文本不会被标成合法（a88df6e）', async () => {
    await fc.assert(
      fc.asyncProperty(typedTexts, async (texts) => {
        const store = freshStore()
        for (const text of texts) await type(store, text)

        for (let step = 0; step < texts.length; step += 1) {
          expect(store.undo()).toBe(true)
          expectConsistent(store)
        }
        for (let step = 0; step < texts.length; step += 1) {
          expect(store.redo()).toBe(true)
          expectConsistent(store)
        }
      }),
    )
  })

  it('整段写回留下改动前快照，文本未变不入栈（a88df6e / be8893c）', async () => {
    const action = fc.constantFrom('replace', 'clear', 'format', 'minify')
    await fc.assert(
      fc.asyncProperty(typedText, typedText, action, async (current, next, action) => {
        const store = freshStore()
        // 起始文本经载入进入，没有键入历史：写回能否撤销只取决于写回自己
        store.applyTextTransform(current)
        await nextTick()
        await settle()
        const undoable = store.canUndo

        if (action === 'replace') store.applyTextTransform(next)
        else if (action === 'clear') store.clear()
        else if (action === 'format') store.format()
        else store.minify()
        await nextTick()
        await settle()

        if (store.input === current) {
          expect(store.canUndo).toBe(undoable)
          return
        }
        expect(store.undo()).toBe(true)
        expect(store.input).toBe(current)
        expectConsistent(store)
      }),
    )
  })

  it('任意动作序列：撤销逐步回到每次写回前的文本，重做逐步复原（be8893c / a88df6e）', async () => {
    const command = fc.oneof(
      typedText.map((text) => ({ kind: 'type' as const, text })),
      typedText.map((text) => ({ kind: 'replace' as const, text })),
      fc.constantFrom(
        { kind: 'format' as const },
        { kind: 'minify' as const },
        { kind: 'clear' as const },
        { kind: 'edit' as const },
      ),
    )
    await fc.assert(
      fc.asyncProperty(fc.array(command, { maxLength: 8 }), async (commands) => {
        const store = freshStore()
        // 每个历史条目对应的全文；首项是起始的空输入
        const texts = ['']
        for (const [step, item] of commands.entries()) {
          if (item.kind === 'type') await type(store, item.text)
          else if (item.kind === 'replace') {
            store.applyTextTransform(item.text)
            await nextTick()
            await settle()
          } else if (item.kind === 'format') store.format()
          else if (item.kind === 'minify') store.minify()
          else if (item.kind === 'clear') store.clear()
          // 树编辑写入的值内嵌当前全文，文本必然变化；根不是对象时树编辑无从下手，跳过
          else if (isRecord(store.data)) store.editNode(['a'], `edit ${step}: ${store.input}`)
          if (store.input !== texts.at(-1)) texts.push(store.input)
        }

        for (let index = texts.length - 2; index >= 0; index -= 1) {
          expect(store.undo()).toBe(true)
          expect(store.input).toBe(texts[index])
          expectConsistent(store)
        }
        expect(store.undo()).toBe(false)
        for (let index = 1; index < texts.length; index += 1) {
          expect(store.redo()).toBe(true)
          expect(store.input).toBe(texts[index])
          expectConsistent(store)
        }
        expect(store.redo()).toBe(false)
      }),
    )
  })
})

describe('标签与持久化', () => {
  it('落盘载荷不超过字节预算，重新载入与内存一致（c602be3）', async () => {
    const fileName = fc.oneof(
      fc.string({ unit: 'grapheme', maxLength: 160 }),
      fc.constantFrom('data.json', 'README', 'x'.repeat(130), 'x'.repeat(131), '   '),
    )
    // 3 字节的「中」：字符数在旧上限内时字节数仍可超出预算
    const document = fc.nat({ max: 262_144 }).map((length) => '中'.repeat(length))
    const opened = fc.array(fc.tuple(fileName, document), { maxLength: 3 })

    await fc.assert(
      fc.asyncProperty(opened, async (opened) => {
        const store = freshStore()
        for (const [name, input] of opened) store.addTab(input, name)
        await settle()

        const raw = storage.get(PERSIST_KEY)!
        expect(new TextEncoder().encode(raw).length).toBeLessThanOrEqual(TAB_PERSIST_BUDGET_BYTES)
        const saved: { id: string; name: string; input: string }[] = JSON.parse(raw).tabs
        // 落盘的是内存标签的前缀，至多最后一个标签只留空壳
        const inMemory = store.tabs
          .slice(0, saved.length)
          .map(({ id, name, input }) => ({ id, name, input }))
        expect(saved.length).toBeGreaterThan(0)
        expect(saved.slice(0, -1)).toEqual(inMemory.slice(0, -1))
        expect([saved.at(-1), { ...inMemory.at(-1), input: '' }]).toContainEqual(inMemory.at(-1))

        // 重新载入：保留存储，只换 Pinia
        newPinia()
        const restored = useJsonEditorStore()
        expect(restored.tabs.map(({ id, name, input }) => ({ id, name, input }))).toEqual(saved)
      }),
    )
  })

  it('标签名变化即时通知界面（ab30968）', async () => {
    const fileName = fc.oneof(
      fc.string({ unit: 'grapheme', maxLength: 30 }),
      fc.constantFrom('a.json', 'Untitled 1', 'x'.repeat(130), ''),
    )
    const command = fc.oneof(
      fc.tuple(fileName, typedText).map(([name, input]) => ({ kind: 'add' as const, name, input })),
      fc.nat({ max: 7 }).map((index) => ({ kind: 'close' as const, index })),
      fc.tuple(fc.nat({ max: 7 }), fileName).map(([index, name]) => ({
        kind: 'rename' as const,
        index,
        name,
      })),
      fileName.map((name) => ({ kind: 'file' as const, name })),
      fc.string({ unit: 'grapheme-ascii', maxLength: 20 }).map((segment) => ({
        kind: 'url' as const,
        segment,
      })),
    )

    await fc.assert(
      fc.asyncProperty(fc.array(command, { maxLength: 6 }), async (commands) => {
        const store = freshStore()
        // 标签栏看到的名称：依赖 tabs 的监听，不主动重算
        let rendered: string[] = []
        const stop = watch(
          () => store.tabs.map((tab) => tab.name),
          (names) => {
            rendered = names
          },
          { immediate: true },
        )

        for (const item of commands) {
          const tab = 'index' in item ? store.tabs[item.index % store.tabs.length] : undefined
          if (item.kind === 'add') store.addTab(item.input, item.name)
          else if (item.kind === 'close' && tab) store.closeTab(tab.id)
          else if (item.kind === 'rename' && tab) store.renameTab(tab.id, item.name)
          else if (item.kind === 'file') {
            await store.loadFile({
              size: 10,
              name: item.name,
              text: () => Promise.resolve('{"loaded":true}'),
            } as File)
          } else if (item.kind === 'url') {
            await store.loadUrl(`https://example.test/${item.segment}`)
          }
          await nextTick()
          expect(rendered).toEqual(store.tabs.map((tab) => tab.name))
        }
        stop()
      }),
    )
  })
})
