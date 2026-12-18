/**
 * 碰撞检测工具
 */

import { CardLayout } from '@/types'

/** 检测点是否在卡片内 */
export function isPointInCard(
  x: number,
  y: number,
  card: CardLayout
): boolean {
  return (
    x >= card.x &&
    x <= card.x + card.width &&
    y >= card.y &&
    y <= card.y + card.height
  )
}

/** 检测卡片是否在视口内 */
export function isCardInViewport(
  card: CardLayout,
  viewport: { x: number; y: number; width: number; height: number; zoom: number }
): boolean {
  const cardRight = card.x + card.width
  const cardBottom = card.y + card.height
  const viewRight = viewport.x + viewport.width / viewport.zoom
  const viewBottom = viewport.y + viewport.height / viewport.zoom
  
  return (
    card.x < viewRight &&
    cardRight > viewport.x &&
    card.y < viewBottom &&
    cardBottom > viewport.y
  )
}

/** 获取视口内的卡片 */
export function getVisibleCards(
  cards: CardLayout[],
  viewport: { x: number; y: number; width: number; height: number; zoom: number }
): CardLayout[] {
  return cards.filter(card => isCardInViewport(card, viewport))
}

/** 检测两个卡片是否碰撞 */
export function isCardsColliding(card1: CardLayout, card2: CardLayout): boolean {
  return (
    card1.x < card2.x + card2.width &&
    card1.x + card1.width > card2.x &&
    card1.y < card2.y + card2.height &&
    card1.y + card1.height > card2.y
  )
}
