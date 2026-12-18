/**
 * useCardResize - 卡片调整大小 Hook
 * 
 * 功能：
 * - 处理卡片调整大小的鼠标事件
 * - 支持8方向调整（n, s, e, w, ne, nw, se, sw）
 * - 使用 RAF 优化性能
 * - 返回调整大小状态和处理函数
 */

import { useState, useRef, useCallback, useEffect } from 'react'
import { MIN_CARD_WIDTH, MIN_CARD_HEIGHT } from '@/types'

/** 调整大小方向 */
export type ResizeDirection = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw'

/** 方向对应的鼠标光标样式 */
export const RESIZE_CURSORS: Record<ResizeDirection, string> = {
  n: 'n-resize',
  s: 's-resize',
  e: 'e-resize',
  w: 'w-resize',
  ne: 'ne-resize',
  nw: 'nw-resize',
  se: 'se-resize',
  sw: 'sw-resize',
}

export interface UseCardResizeOptions {
  /** 初始宽度 */
  initialWidth: number
  /** 初始高度 */
  initialHeight: number
  /** 尺寸变化回调 */
  onSizeChange: (width: number, height: number) => void
  /** 最小宽度 */
  minWidth?: number
  /** 最小高度 */
  minHeight?: number
  /** 初始 X 坐标（支持 n/w 方向调整位置） */
  initialX?: number
  /** 初始 Y 坐标（支持 n/w 方向调整位置） */
  initialY?: number
  /** 位置变化回调（支持 n/w 方向调整位置） */
  onPositionChange?: (x: number, y: number) => void
}

export interface UseCardResizeReturn {
  /** 是否正在调整大小 */
  isResizing: boolean
  /** 开始调整大小的处理函数（带方向参数） */
  handleResizeStart: (e: React.MouseEvent, direction: ResizeDirection) => void
}

/**
 * 卡片调整大小 Hook
 * 
 * @param options 配置选项
 * @returns 调整大小状态和处理函数
 */
export function useCardResize(options: UseCardResizeOptions): UseCardResizeReturn {
  const {
    initialWidth,
    initialHeight,
    onSizeChange,
    minWidth = MIN_CARD_WIDTH,
    minHeight = MIN_CARD_HEIGHT,
    initialX = 0,
    initialY = 0,
    onPositionChange,
  } = options

  // 调整大小状态
  const [isResizing, setIsResizing] = useState(false)
  
  // RAF 引用
  const resizeRafRef = useRef<number | null>(null)
  
  // 调整大小起始数据引用
  const resizeStartRef = useRef<{
    x: number
    y: number
    width: number
    height: number
    cardX: number
    cardY: number
    direction: ResizeDirection
  } | null>(null)

  // 开始调整大小
  const handleResizeStart = useCallback((e: React.MouseEvent, direction: ResizeDirection) => {
    e.preventDefault()
    e.stopPropagation()

    setIsResizing(true)
    resizeStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      width: initialWidth,
      height: initialHeight,
      cardX: initialX,
      cardY: initialY,
      direction,
    }

    const handleMouseMove = (moveEvent: MouseEvent) => {
      if (!resizeStartRef.current) return

      const start = resizeStartRef.current
      const deltaX = moveEvent.clientX - start.x
      const deltaY = moveEvent.clientY - start.y
      const dir = start.direction

      let newWidth = start.width
      let newHeight = start.height
      let newX = start.cardX
      let newY = start.cardY

      // 水平方向
      if (dir.includes('e')) {
        newWidth = Math.max(minWidth, start.width + deltaX)
      } else if (dir.includes('w')) {
        const proposedWidth = start.width - deltaX
        if (proposedWidth >= minWidth) {
          newWidth = proposedWidth
          newX = start.cardX + deltaX
        } else {
          newWidth = minWidth
          newX = start.cardX + (start.width - minWidth)
        }
      }

      // 垂直方向
      if (dir.includes('s')) {
        newHeight = Math.max(minHeight, start.height + deltaY)
      } else if (dir.includes('n')) {
        const proposedHeight = start.height - deltaY
        if (proposedHeight >= minHeight) {
          newHeight = proposedHeight
          newY = start.cardY + deltaY
        } else {
          newHeight = minHeight
          newY = start.cardY + (start.height - minHeight)
        }
      }

      // 使用 RAF 优化性能
      if (!resizeRafRef.current) {
        resizeRafRef.current = requestAnimationFrame(() => {
          onSizeChange(newWidth, newHeight)
          if (onPositionChange && (newX !== start.cardX || newY !== start.cardY)) {
            onPositionChange(newX, newY)
          }
          resizeRafRef.current = null
        })
      }
    }

    const handleMouseUp = (upEvent: MouseEvent) => {
      // 取消待处理的 RAF
      if (resizeRafRef.current) {
        cancelAnimationFrame(resizeRafRef.current)
        resizeRafRef.current = null
      }

      // 最终尺寸更新
      if (resizeStartRef.current) {
        const start = resizeStartRef.current
        const deltaX = upEvent.clientX - start.x
        const deltaY = upEvent.clientY - start.y
        const dir = start.direction

        let finalWidth = start.width
        let finalHeight = start.height
        let finalX = start.cardX
        let finalY = start.cardY

        if (dir.includes('e')) {
          finalWidth = Math.max(minWidth, start.width + deltaX)
        } else if (dir.includes('w')) {
          const proposedWidth = start.width - deltaX
          if (proposedWidth >= minWidth) {
            finalWidth = proposedWidth
            finalX = start.cardX + deltaX
          } else {
            finalWidth = minWidth
            finalX = start.cardX + (start.width - minWidth)
          }
        }

        if (dir.includes('s')) {
          finalHeight = Math.max(minHeight, start.height + deltaY)
        } else if (dir.includes('n')) {
          const proposedHeight = start.height - deltaY
          if (proposedHeight >= minHeight) {
            finalHeight = proposedHeight
            finalY = start.cardY + deltaY
          } else {
            finalHeight = minHeight
            finalY = start.cardY + (start.height - minHeight)
          }
        }

        onSizeChange(finalWidth, finalHeight)
        if (onPositionChange && (finalX !== start.cardX || finalY !== start.cardY)) {
          onPositionChange(finalX, finalY)
        }
      }

      setIsResizing(false)
      resizeStartRef.current = null
      document.removeEventListener('mousemove', handleMouseMove)
      document.removeEventListener('mouseup', handleMouseUp)
    }

    document.addEventListener('mousemove', handleMouseMove)
    document.addEventListener('mouseup', handleMouseUp)
  }, [initialWidth, initialHeight, initialX, initialY, minWidth, minHeight, onSizeChange, onPositionChange])

  // 清理 RAF
  useEffect(() => {
    return () => {
      if (resizeRafRef.current) {
        cancelAnimationFrame(resizeRafRef.current)
      }
    }
  }, [])

  return {
    isResizing,
    handleResizeStart,
  }
}

/** 四角调整手柄的样式配置（移除四边中点，避免与连线锚点位置重叠） */
export const RESIZE_HANDLES: { direction: ResizeDirection; style: React.CSSProperties; className: string }[] = [
  { direction: 'nw', style: { top: -3, left: -3 }, className: 'cursor-nw-resize' },
  { direction: 'ne', style: { top: -3, right: -3 }, className: 'cursor-ne-resize' },
  { direction: 'sw', style: { bottom: -3, left: -3 }, className: 'cursor-sw-resize' },
  { direction: 'se', style: { bottom: -3, right: -3 }, className: 'cursor-se-resize' },
]
