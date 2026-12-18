/**
 * useDragGhost - 通用拖拽幽灵元素 Hook（createRoot + DOM 直操混合版）
 * 
 * 架构：
 * - 创建固定 DOM 元素挂载到 document.body（位置容器 + 尺寸容器）
 * - 使用 React createRoot 在内部渲染 CardHeader variant='ghost'（视觉真实源）
 * - 拖拽中通过 style.left/top 更新位置（零 React 开销）
 * - 尺寸变化通过 style.width/height 更新尺寸容器（零 React 开销）
 * - 拖拽结束时自动 unmount + 移除 DOM
 */

import { useRef, useCallback } from 'react'
import { createRoot, Root } from 'react-dom/client'
import CardHeader from '@/components/Card/CardHeader'

export interface GhostContent {
  label: string
  cardType: 'text' | 'markdown' | 'image' | 'board' | 'kanban'
  displayMode: 'compact' | 'expanded'
  width: number
  height: number
  borderRadius: number
  /** 源容器累计缩放比例（用于缩放标题栏内容） */
  scaleFactor?: number
}

export function useDragGhost() {
  const ghostRef = useRef<HTMLDivElement | null>(null)
  const ghostSizeRef = useRef<HTMLDivElement | null>(null)
  const reactContainerRef = useRef<HTMLDivElement | null>(null)
  const rootRef = useRef<Root | null>(null)

  /** 移除幽灵元素 */
  const removeGhost = useCallback(() => {
    if (rootRef.current) {
      rootRef.current.unmount()
      rootRef.current = null
    }
    if (ghostRef.current) {
      ghostRef.current.remove()
      ghostRef.current = null
      ghostSizeRef.current = null
      reactContainerRef.current = null
    }
  }, [])

  /** 创建幽灵元素并挂载到 document.body */
  const createGhost = useCallback((content: GhostContent) => {
    // 如果已存在，先移除
    removeGhost()

    // 外层：位置容器（fixed 定位）
    const ghost = document.createElement('div')
    ghost.style.cssText = 'position:fixed;pointer-events:none;z-index:9999;'
    ghost.style.opacity = '0.95'

    // 内层：尺寸容器（控制 width/height/borderRadius）
    const sizeContainer = document.createElement('div')
    sizeContainer.style.cssText = `
      width:${content.width}px;
      height:${content.height}px;
      overflow:hidden;
      border:2px solid var(--primary-500, #4F46E5);
      border-radius:${content.borderRadius}px;
      box-shadow:0 4px 6px -1px rgba(0,0,0,0.1);
      background:#fff;
    `

    // 渲染容器：React 挂载点（应用缩放变换）
    const reactContainer = document.createElement('div')
    const sf = content.scaleFactor || 1
    reactContainer.style.cssText = `
      width:${content.width / sf}px;
      height:${content.height / sf}px;
      transform: scale(${sf});
      transform-origin: 0 0;
    `

    sizeContainer.appendChild(reactContainer)
    ghost.appendChild(sizeContainer)
    document.body.appendChild(ghost)

    // 用 createRoot 渲染 CardHeader
    const root = createRoot(reactContainer)
    rootRef.current = root
    root.render(
      <CardHeader
        cardName={content.label}
        cardType={content.cardType}
        displayMode={content.displayMode}
        variant="ghost"
      />
    )

    ghostRef.current = ghost
    ghostSizeRef.current = sizeContainer
    reactContainerRef.current = reactContainer
  }, [removeGhost])

  /** 更新幽灵元素位置（直接 DOM 操作，零 React 开销） */
  const updateGhostPosition = useCallback((x: number, y: number) => {
    if (ghostRef.current) {
      ghostRef.current.style.left = `${x}px`
      ghostRef.current.style.top = `${y}px`
    }
  }, [])

  /** 更新幽灵元素尺寸（跨容器时缩放变化），同时更新内部 React 渲染容器的缩放 */
  const updateGhostSize = useCallback((width: number, height: number, borderRadius: number, scaleFactor?: number) => {
    if (ghostSizeRef.current) {
      ghostSizeRef.current.style.width = `${width}px`
      ghostSizeRef.current.style.height = `${height}px`
      ghostSizeRef.current.style.borderRadius = `${borderRadius}px`
    }
    if (reactContainerRef.current && scaleFactor) {
      reactContainerRef.current.style.width = `${width / scaleFactor}px`
      reactContainerRef.current.style.height = `${height / scaleFactor}px`
      reactContainerRef.current.style.transform = `scale(${scaleFactor})`
    }
  }, [])

  return {
    createGhost,
    updateGhostPosition,
    updateGhostSize,
    removeGhost,
  }
}
