/**
 * Diff 结果树的扁平化：按展开态把递归的 DiffNode 摊平成一维行数组，供虚拟滚动
 * 只渲染视口内的行（与树形视图同一做法，见 ADR-0005）。
 */

import type { DiffNode } from './diff'

export interface DiffRow {
  /** 虚拟列表 key：节点为 `n:` + 键路径，闭合行再加后缀 */
  key: string
  type: 'node' | 'close'
  /** close 行所属的容器节点 */
  node: DiffNode
  depth: number
  /** 容器节点行：是否展开；其余行恒为 false */
  open: boolean
}

/** 路径段的分隔符：不可见字符，避免键名歧义（与 treeState.pathKey 同约定） */
const SEP = '\u001f'
const CLOSE_SUFFIX = '\u0000close'

/** 容器的默认展开规则：根展开；含差异的容器展开，让差异一眼可见 */
export function defaultOpen(node: DiffNode, depth: number): boolean {
  return depth === 0 || node.children.some((child) => child.status !== 'equal')
}

/**
 * 扁平化结果树。isOpen 决定容器的展开态：入参是该容器的行 key 与按默认规则
 * 得到的建议值；折叠的容器不产生子行。
 */
export function flattenDiff(
  root: DiffNode,
  isOpen: (key: string, suggested: boolean) => boolean,
): DiffRow[] {
  const rows: DiffRow[] = []
  walk(root, 0, 'n:')
  return rows

  function walk(node: DiffNode, depth: number, key: string): void {
    const open = node.children.length > 0 && isOpen(key, defaultOpen(node, depth))
    rows.push({ key, type: 'node', node, depth, open })
    if (!open) return
    for (const child of node.children) {
      walk(child, depth + 1, key + SEP + child.key)
    }
    rows.push({ key: key + CLOSE_SUFFIX, type: 'close', node, depth, open: false })
  }
}
