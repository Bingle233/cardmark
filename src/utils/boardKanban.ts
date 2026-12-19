/**
 * 看板纯函数操作
 *
 * 这些函数只返回新的 Board 数据，不读盘、不写 store。
 * 根白板（store.currentBoard）和嵌入子白板（BoardContainer 的 localBoard）共用同一套逻辑，
 * 避免两边的看板行为出现差异。
 */

import { Board, Kanban } from '@/types'

/** 更新指定看板的字段，返回新的白板数据 */
export function updateKanbanOnBoard(
  board: Board,
  kanbanId: string,
  updated: Partial<Kanban>
): Board {
  const kanbans = (board.kanbans || []).map(k => (
    k.id === kanbanId ? { ...k, ...updated } : k
  ))
  return { ...board, kanbans }
}

/**
 * 将卡片加入指定看板。
 * - 如果卡片原本在另一个看板中，会先从旧看板移除
 * - 如果卡片/看板不存在、类型不允许或已经在目标看板中，返回 null
 */
export function addCardToKanbanOnBoard(
  board: Board,
  kanbanId: string,
  cardName: string,
  insertIndex?: number
): Board | null {
  const card = board.cards.find(c => c.name === cardName)
  if (!card) return null

  // 看板卡片和白板卡片不能加入看板
  if (card.type === 'kanban' || card.type === 'board') return null

  const kanban = (board.kanbans || []).find(k => k.id === kanbanId)
  if (!kanban) return null

  // 已经在目标看板中，无需处理
  if (kanban.cardNames.includes(cardName)) return null

  // 先将其从原看板移除
  let kanbans = board.kanbans || []
  if (card.kanbanId && card.kanbanId !== kanbanId) {
    kanbans = kanbans.map(k => (
      k.id === card.kanbanId
        ? { ...k, cardNames: k.cardNames.filter(name => name !== cardName) }
        : k
    ))
  }

  const cards = board.cards.map(c => (
    c.name === cardName ? { ...c, kanbanId } : c
  ))

  // 插入到目标看板指定位置
  const insertAt = insertIndex !== undefined
    ? Math.max(0, Math.min(insertIndex, kanban.cardNames.length))
    : kanban.cardNames.length
  kanbans = kanbans.map(k => {
    if (k.id !== kanbanId) return k
    const newCardNames = [...k.cardNames]
    newCardNames.splice(insertAt, 0, cardName)
    return { ...k, cardNames: newCardNames }
  })

  return { ...board, cards, kanbans }
}

/**
 * 将卡片从看板移出到白板画布（清除 kanbanId，重新设置位置）。
 * 卡片不存在或不属于该看板时返回 null。
 */
export function removeCardFromKanbanOnBoard(
  board: Board,
  kanbanId: string,
  cardName: string,
  dropPosition?: { x: number; y: number }
): Board | null {
  const card = board.cards.find(c => c.name === cardName)
  if (!card || card.kanbanId !== kanbanId) return null

  const kanbanCard = board.cards.find(c => c.name === kanbanId)
  const newX = dropPosition?.x ?? (kanbanCard ? kanbanCard.x + kanbanCard.width + 20 : card.x)
  const newY = dropPosition?.y ?? (kanbanCard ? kanbanCard.y : card.y)

  const cards = board.cards.map(c => (
    c.name === cardName ? { ...c, kanbanId: undefined, x: newX, y: newY } : c
  ))
  const kanbans = (board.kanbans || []).map(k => (
    k.id === kanbanId
      ? { ...k, cardNames: k.cardNames.filter(name => name !== cardName) }
      : k
  ))

  return { ...board, cards, kanbans }
}
