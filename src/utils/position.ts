/**
 * 位置计算工具
 */

import { CardLayout } from '@/types'

/** 查找空白位置 - 在视口中心区域螺旋搜索不重叠的位置 */
export function findEmptyPosition(
  cards: CardLayout[],
  viewport?: { x: number; y: number; zoom: number },
  newCardWidth: number = 300,
  newCardHeight: number = 200
): { x: number; y: number } {
  // 计算视口中心对应的白板坐标
  const centerX = viewport
    ? (-viewport.x + (typeof window !== 'undefined' ? window.innerWidth / 2 : 500)) / viewport.zoom
    : 100
  const centerY = viewport
    ? (-viewport.y + (typeof window !== 'undefined' ? window.innerHeight / 2 : 400)) / viewport.zoom
    : 100

  if (cards.length === 0) {
    return { x: centerX - newCardWidth / 2, y: centerY - newCardHeight / 2 }
  }

  // 从视口中心开始螺旋搜索不重叠的位置
  const maxRadius = 2000
  const radiusStep = 60
  const angleStep = Math.PI / 8

  for (let radius = 0; radius <= maxRadius; radius += radiusStep) {
    for (let angle = 0; angle < Math.PI * 2; angle += angleStep) {
      const x = centerX + Math.cos(angle) * radius - newCardWidth / 2
      const y = centerY + Math.sin(angle) * radius - newCardHeight / 2

      const hasOverlap = cards.some(card =>
        isOverlapping(
          { x, y, width: newCardWidth, height: newCardHeight },
          { x: card.x, y: card.y, width: card.width, height: card.height }
        )
      )

      if (!hasOverlap) {
        return { x, y }
      }
    }
  }

  // 找不到不重叠的位置，返回视口中心
  return { x: centerX - newCardWidth / 2, y: centerY - newCardHeight / 2 }
}

/** 检测两个矩形是否重叠 */
export function isOverlapping(
  rect1: { x: number; y: number; width: number; height: number },
  rect2: { x: number; y: number; width: number; height: number }
): boolean {
  return (
    rect1.x < rect2.x + rect2.width &&
    rect1.x + rect1.width > rect2.x &&
    rect1.y < rect2.y + rect2.height &&
    rect1.y + rect1.height > rect2.y
  )
}

/** 屏幕坐标转白板坐标 */
export function screenToBoard(
  screenX: number,
  screenY: number,
  viewport: { x: number; y: number; zoom: number }
): { x: number; y: number } {
  return {
    x: (screenX - viewport.x) / viewport.zoom,
    y: (screenY - viewport.y) / viewport.zoom,
  }
}

/** 白板坐标转屏幕坐标 */
export function boardToScreen(
  boardX: number,
  boardY: number,
  viewport: { x: number; y: number; zoom: number }
): { x: number; y: number } {
  return {
    x: boardX * viewport.zoom + viewport.x,
    y: boardY * viewport.zoom + viewport.y,
  }
}
