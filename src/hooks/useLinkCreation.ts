/**
 * useLinkCreation - 连线创建拖拽 Hook
 * 
 * 功能：
 * - 管理连线创建状态
 * - 从锚点或右键菜单开始创建连线
 * - mousemove 时将屏幕坐标转换为发起连线的白板自己的逻辑坐标
 * - mouseup 检测目标卡片完成连线，空白处取消
 * - ESC 取消
 * 
 * 每个 BoardContainer 都会调用本 Hook，但只由发起连线的白板处理
 * （通过 UI Store 中的 linkStartBoardPath 判断），这样嵌入子白板里的连线
 * 也会读写自己的数据，而不会误写根白板。
 *
 * 引导线的 SVG 渲染在 CardLinks 组件中处理（白板逻辑坐标）。
 */

import { useCallback, useEffect, useRef } from 'react'
import { useUIStore, useBoardStore } from '@/stores'
import { normalizePath } from '@/utils'
import { COMPACT_HEIGHT } from '@/types'
import type { Board } from '@/types'
import type { AnchorDirection } from '@/types/link'

/** 根据鼠标位置和卡片位置，计算最近的锚点方向 */
function detectAnchorDirection(
  cardX: number, cardY: number, cardWidth: number, cardHeight: number,
  mouseX: number, mouseY: number
): AnchorDirection {
  const cx = cardX + cardWidth / 2
  const cy = cardY + cardHeight / 2
  const dx = mouseX - cx
  const dy = mouseY - cy

  // 用角度判断更自然：比较鼠标相对于卡片中心的角度
  const angle = Math.atan2(dy, dx) * 180 / Math.PI
  // -45 ~ 45 → right, 45 ~ 135 → bottom, 135 ~ 180 / -180 ~ -135 → left, -135 ~ -45 → top
  if (angle >= -45 && angle < 45) return 'right'
  if (angle >= 45 && angle < 135) return 'bottom'
  if (angle >= 135 || angle < -135) return 'left'
  return 'top'
}

/** 卡片实际显示高度（紧凑模式等于标题栏高度） */
function getDisplayHeight(card: Board['cards'][number]): number {
  return card.displayMode === 'compact' ? COMPACT_HEIGHT : card.height
}

interface UseLinkCreationOptions {
  /** 当前白板容器的 ref（用于坐标转换） */
  containerRef: React.RefObject<HTMLDivElement | null> | null
  /** 当前白板路径（用于判断连线是否由本白板发起） */
  boardPath: string
  /** 当前白板数据（用于查找卡片坐标；嵌入子白板传入 localBoard） */
  board: Board | null
  /** 当前白板的视口 ref */
  viewportRef: React.MutableRefObject<{ x: number; y: number; zoom: number }>
  /** 父白板的累计缩放（根白板为 1），嵌入白板用它换算被父级缩放后的屏幕坐标 */
  parentAccumulatedZoom?: number
  /** 创建连线实现（嵌入子白板传本地实现；不传时使用 store.createLink） */
  createLink?: (
    fromCard: string,
    toCard: string,
    color?: string,
    style?: 'solid' | 'dashed',
    fromAnchor?: AnchorDirection,
    toAnchor?: AnchorDirection
  ) => void
}

export function useLinkCreation({
  containerRef,
  boardPath,
  board,
  viewportRef,
  parentAccumulatedZoom = 1,
  createLink: createLinkOverride,
}: UseLinkCreationOptions) {
  const { 
    isCreatingLink, 
    linkStartCard, 
    linkStartBoardPath,
    linkStartAnchor,
    linkMousePos,
    startCreatingLink, 
    updateLinkMousePos,
    finishCreatingLink, 
    cancelCreatingLink,
  } = useUIStore()

  const storeCreateLink = useBoardStore((state) => state.createLink)
  const createLink = createLinkOverride ?? storeCreateLink

  // 只有发起连线的白板才处理这次拖拽（嵌入子白板因此互不干扰）
  const normalizedBoardPath = normalizePath(boardPath)
  const isSourceBoard = isCreatingLink
    && !!linkStartBoardPath
    && normalizePath(linkStartBoardPath) === normalizedBoardPath

  // 是否正在创建的标记（避免 mouseup 在还没 mousemove 时就创建连线）
  const hasMovedRef = useRef(false)

  // 每次开始新的连线创建时重置移动标记
  useEffect(() => {
    if (isCreatingLink) {
      hasMovedRef.current = false
    }
  }, [isCreatingLink, linkStartCard])
  
  // ========== 开始创建连线（锚点拖拽） ==========
  const handleStartLink = useCallback((cardName: string, direction?: AnchorDirection) => {
    startCreatingLink(cardName, direction || null, boardPath)
    hasMovedRef.current = false
    
    // 立即根据锚点位置初始化 linkMousePos，使引导线立刻可见
    const card = board?.cards.find(c => c.name === cardName)
    if (card) {
      const h = getDisplayHeight(card)
      let x: number, y: number
      if (direction === 'top') {
        x = card.x + card.width / 2; y = card.y
      } else if (direction === 'bottom') {
        x = card.x + card.width / 2; y = card.y + h
      } else if (direction === 'left') {
        x = card.x; y = card.y + h / 2
      } else if (direction === 'right') {
        x = card.x + card.width; y = card.y + h / 2
      } else {
        x = card.x + card.width / 2; y = card.y + h / 2
      }
      updateLinkMousePos(x, y)
    }
  }, [startCreatingLink, updateLinkMousePos, boardPath, board])
  
  // ========== 鼠标移动时：将屏幕坐标转换为本白板逻辑坐标 ==========
  useEffect(() => {
    if (!isSourceBoard || !containerRef) return
    
    const handleMouseMove = (e: MouseEvent) => {
      hasMovedRef.current = true
      
      const container = containerRef.current
      if (!container) return
      
      // 嵌入子白板的容器本身会被父白板缩放，因此先按父级累计缩放还原，再应用本白板视口
      const rect = container.getBoundingClientRect()
      const { x: vx, y: vy, zoom } = viewportRef.current
      if (!zoom) return
      const parentZoom = parentAccumulatedZoom || 1
      
      const logicalX = ((e.clientX - rect.left) / parentZoom - vx) / zoom
      const logicalY = ((e.clientY - rect.top) / parentZoom - vy) / zoom
      
      updateLinkMousePos(logicalX, logicalY)
    }
    
    document.addEventListener('mousemove', handleMouseMove)
    return () => document.removeEventListener('mousemove', handleMouseMove)
  }, [isSourceBoard, containerRef, viewportRef, parentAccumulatedZoom, updateLinkMousePos])
  
  // ========== 鼠标松开时：命中目标卡片则连线，否则取消 ==========
  useEffect(() => {
    if (!isSourceBoard) return
    
    const handleMouseUp = (e: MouseEvent) => {
      // 没有移动过（纯点击锚点松开）→ 取消本次连线创建
      if (!hasMovedRef.current) {
        finishCreatingLink()
        return
      }
      
      // 检查是否松开在某个卡片上
      const target = e.target as HTMLElement
      const cardElement = target.closest('[data-card-name]')
      
      if (cardElement) {
        const targetCardName = cardElement.getAttribute('data-card-name')
        // 从 store 实时获取最新状态，避免闭包陈旧值
        const { linkStartCard: currentStartCard, linkStartAnchor: currentStartAnchor, linkMousePos: currentMousePos } = useUIStore.getState()
        
        if (targetCardName && currentStartCard && targetCardName !== currentStartCard) {
          // 排除祖先容器：检查目标卡片是否包含起点卡片（说明目标是起点卡片的祖先容器）
          const startCardElement = document.querySelector(`[data-card-name="${currentStartCard}"]`)
          if (startCardElement && cardElement.contains(startCardElement)) {
            // 目标卡片是起点卡片的祖先容器，不允许连线
            finishCreatingLink()
            return
          }
          
          // 只在发起连线的白板数据里查找目标卡片：不支持跨白板连线
          const targetCard = board?.cards.find(c => c.name === targetCardName)
          if (targetCard) {
            let toAnchor: AnchorDirection | undefined
            if (currentMousePos) {
              toAnchor = detectAnchorDirection(
                targetCard.x, targetCard.y, targetCard.width, getDisplayHeight(targetCard),
                currentMousePos.x, currentMousePos.y
              )
            }

            createLink(currentStartCard, targetCardName, undefined, undefined, currentStartAnchor ?? undefined, toAnchor)
          }
        }
      }
      // 无论是否命中，都结束连线创建
      finishCreatingLink()
    }
    
    document.addEventListener('mouseup', handleMouseUp)
    return () => document.removeEventListener('mouseup', handleMouseUp)
  }, [isSourceBoard, board, createLink, finishCreatingLink])
  
  // ========== ESC 取消连线 ==========
  useEffect(() => {
    if (!isSourceBoard) return

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isCreatingLink) {
        cancelCreatingLink()
      }
    }
    
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [isSourceBoard, isCreatingLink, cancelCreatingLink])
  
  return {
    isCreatingLink,
    linkStartCard,
    linkStartAnchor,
    linkMousePos,
    handleStartLink,
    cancelCreatingLink,
  }
}
