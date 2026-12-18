/**
 * useLinkCreation - 连线创建拖拽 Hook
 * 
 * 功能：
 * - 管理连线创建状态
 * - 从锚点或右键菜单开始创建连线
 * - mousemove 时将屏幕坐标转换为白板逻辑坐标
 * - mouseup 检测目标卡片完成连线，空白处取消
 * - ESC 取消
 * 
 * 引导线的 SVG 渲染在 CardLinks 组件中处理（白板逻辑坐标）
 */

import { useCallback, useEffect, useRef } from 'react'
import { useUIStore, useBoardStore } from '@/stores'
import { AnchorDirection } from '@/types/link'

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

interface UseLinkCreationOptions {
  /** 白板容器的 ref（用于坐标转换，嵌入白板传 null） */
  containerRef: React.RefObject<HTMLDivElement | null> | null
}

export function useLinkCreation({ containerRef }: UseLinkCreationOptions) {
  const { 
    isCreatingLink, 
    linkStartCard, 
    linkStartAnchor,
    linkMousePos,
    startCreatingLink, 
    updateLinkMousePos,
    finishCreatingLink, 
    cancelCreatingLink,
  } = useUIStore()
  
  const { createLink } = useBoardStore()
  
  // 是否正在创建的标记（避免 mouseup 在还没 mousemove 时就触发）
  const hasMovedRef = useRef(false)
  
  // ========== 开始创建连线（锚点拖拽） ==========
  const handleStartLink = useCallback((cardName: string, direction?: AnchorDirection) => {
    startCreatingLink(cardName, direction || null)
    hasMovedRef.current = false
    
    // 立即根据锚点位置初始化 linkMousePos，使引导线立刻可见
    // 使用卡片数据计算锚点在白板逻辑坐标中的位置
    const board = useBoardStore.getState().currentBoard
    if (board) {
      const card = board.cards.find(c => c.name === cardName)
      if (card) {
        let x: number, y: number
        if (direction === 'top') {
          x = card.x + card.width / 2; y = card.y
        } else if (direction === 'bottom') {
          x = card.x + card.width / 2; y = card.y + card.height
        } else if (direction === 'left') {
          x = card.x; y = card.y + card.height / 2
        } else if (direction === 'right') {
          x = card.x + card.width; y = card.y + card.height / 2
        } else {
          x = card.x + card.width / 2; y = card.y + card.height / 2
        }
        updateLinkMousePos(x, y)
      }
    }
  }, [startCreatingLink, updateLinkMousePos])
  
  // ========== 鼠标移动时：将屏幕坐标转换为白板逻辑坐标 ==========
  useEffect(() => {
    if (!isCreatingLink || !containerRef) return
    
    const handleMouseMove = (e: MouseEvent) => {
      hasMovedRef.current = true
      
      // 将屏幕坐标转换为白板逻辑坐标
      const container = containerRef.current
      if (!container) return
      
      const rect = container.getBoundingClientRect()
      const { x: vx, y: vy, zoom } = useUIStore.getState().viewport
      
      const logicalX = (e.clientX - rect.left - vx) / zoom
      const logicalY = (e.clientY - rect.top - vy) / zoom
      
      updateLinkMousePos(logicalX, logicalY)
    }
    
    document.addEventListener('mousemove', handleMouseMove)
    return () => document.removeEventListener('mousemove', handleMouseMove)
  }, [isCreatingLink, containerRef, updateLinkMousePos])
  
  // ========== 鼠标松开时：命中目标卡片则连线，否则取消 ==========
  useEffect(() => {
    if (!isCreatingLink) return
    
    const handleMouseUp = (e: MouseEvent) => {
      // 如果没有移动过（纯点击锚点松开），忽略
      if (!hasMovedRef.current) return
      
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
          
          // 计算目标锚点方向
          const board = useBoardStore.getState().currentBoard
          const targetCard = board?.cards.find(c => c.name === targetCardName)
          
          let toAnchor: AnchorDirection | undefined
          if (targetCard && currentMousePos) {
            toAnchor = detectAnchorDirection(
              targetCard.x, targetCard.y, targetCard.width, targetCard.height,
              currentMousePos.x, currentMousePos.y
            )
          }
          
          createLink(currentStartCard, targetCardName, undefined, undefined, currentStartAnchor ?? undefined, toAnchor)
        }
      }
      // 无论是否命中，都结束连线创建
      finishCreatingLink()
    }
    
    document.addEventListener('mouseup', handleMouseUp)
    return () => document.removeEventListener('mouseup', handleMouseUp)
  }, [isCreatingLink, createLink, finishCreatingLink])
  
  // ========== ESC 取消连线 ==========
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isCreatingLink) {
        cancelCreatingLink()
      }
    }
    
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [isCreatingLink, cancelCreatingLink])
  
  return {
    isCreatingLink,
    linkStartCard,
    linkStartAnchor,
    linkMousePos,
    handleStartLink,
    cancelCreatingLink,
  }
}
