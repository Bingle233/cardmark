/**
 * DebugInfo - 调试信息组件（DOM 遍历版本）
 * 
 * 功能：
 * - 显示卡片的关键调试信息
 * - 嵌套深度、累计缩放、视口偏移等
 * - 用于验证拖拽位置计算是否正确
 * 
 * 关键调试数据说明：
 * - 根容器路径：从卡片 DOM 元素向上遍历找到的最外层白板
 * - 嵌套深度：卡片上方有多少层 data-container-id 元素
 * - 累计缩放：从该白板到根白板所有 viewport.zoom 之积（DOM 遍历计算）
 * - 视口数据：当前白板的 viewport (x, y, zoom)
 */

import React, { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { CardLayout } from '@/types'
import {
  calculateAccumulatedScaleFromElement,
  getViewportFromElement,
  querySelectorByContainerId,
} from '@/utils'

/** 安全查询 data-card-name 元素，避免 CSS 属性选择器中的特殊字符问题 */
function querySelectorByCardName(cardName: string): HTMLElement | null {
  // 优先尝试 CSS.escape（现代浏览器支持）
  try {
    const escaped = CSS.escape(cardName)
    return document.querySelector(`[data-card-name="${escaped}"]`) as HTMLElement | null
  } catch {
    // 降级：遍历所有带 data-card-name 的元素
    const elements = document.querySelectorAll('[data-card-name]')
    for (const el of elements) {
      if ((el as HTMLElement).getAttribute('data-card-name') === cardName) {
        return el as HTMLElement
      }
    }
    return null
  }
}

interface DebugInfoProps {
  card: CardLayout
  currentBoardPath: string
  className?: string
}

export const DebugInfo: React.FC<DebugInfoProps> = ({
  card,
  currentBoardPath,
  className = '',
}) => {
  const [cardRect, setCardRect] = useState<DOMRect | null>(null)
  const [containerInfo, setContainerInfo] = useState<{
    rootId: string | null
    depth: number
    accumulatedScale: number
    viewport: { x: number; y: number; zoom: number }
  } | null>(null)
  const [boardContainerInfo, setBoardContainerInfo] = useState<{
    rootId: string | null
    depth: number
    accumulatedScale: number
  } | null>(null)

  // 定时更新卡片位置和容器信息（通过 DOM 遍历）
  useEffect(() => {
    const updateInfo = () => {
      const cardElement = querySelectorByCardName(card.name)
      if (cardElement) {
        setCardRect(cardElement.getBoundingClientRect())

        // 找到卡片所在的最近容器元素
        const containerEl = cardElement.closest('[data-container-id]') as HTMLElement
        if (containerEl) {
          // 通过 DOM 遍历计算累计缩放、深度、根容器
          const result = calculateAccumulatedScaleFromElement(containerEl)
          const viewport = getViewportFromElement(containerEl)
          setContainerInfo({
            rootId: result.rootId,
            depth: result.depth,
            accumulatedScale: result.scale,
            viewport,
          })
        }
      }
    }

    updateInfo()
    const intervalId = setInterval(updateInfo, 200)
    return () => clearInterval(intervalId)
  }, [card.name])

  // 如果卡片是白板类型，计算它自己内部的累计缩放
  useEffect(() => {
    if (card.type !== 'board') return

    const updateBoardInfo = () => {
      const cardElement = querySelectorByCardName(card.name)
      if (cardElement) {
        // 白板卡片自身也是容器，从它开始 DOM 遍历
        const containerId = cardElement.getAttribute('data-container-id')
        const targetEl = containerId ? cardElement : cardElement.querySelector('[data-container-id]') as HTMLElement
        if (targetEl) {
          const result = calculateAccumulatedScaleFromElement(targetEl)
          setBoardContainerInfo({
            rootId: result.rootId,
            depth: result.depth,
            accumulatedScale: result.scale,
          })
        }
      }
    }

    updateBoardInfo()
    const intervalId = setInterval(updateBoardInfo, 200)
    return () => clearInterval(intervalId)
  }, [card.name, card.type])

  const rootContainerId = containerInfo?.rootId ?? null
  const pathDepth = containerInfo?.depth ?? 0
  const accumulatedScale = containerInfo?.accumulatedScale ?? 1
  const boardSelfScale = card.type === 'board' ? (boardContainerInfo?.accumulatedScale ?? null) : null
  const currentViewport = containerInfo?.viewport ?? { x: 0, y: 0, zoom: 1 }

  // 计算调试面板位置
  const panelStyle: React.CSSProperties = cardRect
    ? {
        position: 'fixed',
        left: cardRect.right + 5,
        top: cardRect.top,
      }
    : {
        position: 'fixed',
        top: 10,
        right: 10,
      }

  return createPortal(
    <div
      className={`
        fixed pointer-events-none z-[9999]
        bg-black/90 text-white text-[10px] font-mono
        px-2 py-1.5 rounded shadow-lg
        flex flex-col gap-0.5
        max-w-[220px]
        ${className}
      `}
      style={panelStyle}
    >
      {/* 卡片名称 */}
      <div className="text-gray-300 truncate" title={card.name}>
        名称: {card.name.length > 16 ? card.name.slice(0, 16) + '...' : card.name}
      </div>

      {/* 卡片类型 */}
      <div className="text-gray-400">
        类型: {card.type} | 模式: {card.displayMode}
      </div>

      {/* 根容器路径 */}
      <div className="text-yellow-300 truncate" title={rootContainerId || ''}>
        根容器: {rootContainerId ? (rootContainerId.length > 20 ? '...' + rootContainerId.slice(-20) : rootContainerId) : '未确定'}
      </div>

      {/* 当前白板路径 */}
      <div className="text-yellow-200 truncate" title={currentBoardPath}>
        白板: {currentBoardPath.length > 20 ? '...' + currentBoardPath.slice(-20) : currentBoardPath}
      </div>

      {/* 路径嵌套深度 */}
      <div className="text-green-300">
        路径深度: {pathDepth}
      </div>

      {/* 累计缩放（白板的，即"如果卡片在该白板中，它受到的缩放"） */}
      <div className="text-blue-300">
        白板累计缩放: {accumulatedScale >= 0 ? accumulatedScale.toFixed(4) : 'N/A'}
      </div>

      {/* 如果是白板卡片，显示自己内部的累计缩放 */}
      {boardSelfScale !== null && (
        <div className="text-blue-200">
          容器内累计缩放: {boardSelfScale >= 0 ? boardSelfScale.toFixed(4) : 'N/A'}
        </div>
      )}

      {/* 当前容器视口 */}
      <div className="text-purple-300">
        容器视口: ({currentViewport.x.toFixed(1)}, {currentViewport.y.toFixed(1)}) {Math.round(currentViewport.zoom * 100)}%
      </div>

      {/* 卡片逻辑位置 */}
      <div className="text-orange-300">
        逻辑位置: ({card.x.toFixed(1)}, {card.y.toFixed(1)})
      </div>

      {/* 卡片逻辑尺寸 */}
      <div className="text-cyan-300">
        逻辑尺寸: {card.width.toFixed(0)} × {card.height.toFixed(0)}
      </div>

      {/* 卡片屏幕尺寸 */}
      {cardRect && (
        <div className="text-cyan-200">
          屏幕尺寸: {cardRect.width.toFixed(0)} × {cardRect.height.toFixed(0)}
        </div>
      )}

      {/* 屏幕尺寸/逻辑尺寸 = 实际缩放 */}
      {cardRect && (
        <div className="text-pink-300">
          实际缩放: {(cardRect.width / card.width).toFixed(4)}
        </div>
      )}

      {/* 累计缩放 vs 实际缩放对比 */}
      {cardRect && (
        <div className={`text-sm font-bold ${Math.abs(accumulatedScale - cardRect.width / card.width) < 0.01 ? 'text-green-400' : 'text-red-400'}`}>
          {Math.abs(accumulatedScale - cardRect.width / card.width) < 0.01 ? '✓ 缩放匹配' : '✗ 缩放不匹配!'}
        </div>
      )}
    </div>,
    document.body
  )
}

/**
 * BoardDebugPanel - 白板级别调试面板（DOM 遍历版本）
 * 
 * 固定在白板右上角，显示当前白板的全局调试信息
 */
export const BoardDebugPanel: React.FC<{
  boardPath: string
  viewport: { x: number; y: number; zoom: number }
}> = ({ boardPath, viewport }) => {
  const [boardInfo, setBoardInfo] = useState<{
    rootId: string | null
    depth: number
    accumulatedScale: number
  } | null>(null)

  useEffect(() => {
    const updateInfo = () => {
      const containerEl = document.querySelector(`[data-container-id="${boardPath}"]`) as HTMLElement
      if (containerEl) {
        const result = calculateAccumulatedScaleFromElement(containerEl)
        setBoardInfo({
          rootId: result.rootId,
          depth: result.depth,
          accumulatedScale: result.scale,
        })
      }
    }
    updateInfo()
    const intervalId = setInterval(updateInfo, 500)
    return () => clearInterval(intervalId)
  }, [boardPath])

  return (
    <div
      className="absolute top-2 right-2 z-[100] pointer-events-none
        bg-black/80 text-white text-[10px] font-mono
        px-2 py-1.5 rounded shadow-lg flex flex-col gap-0.5 max-w-[260px]"
    >
      <div className="text-yellow-300 font-bold">白板调试面板</div>
      <div className="text-gray-300 truncate" title={boardPath}>
        路径: {boardPath.length > 25 ? '...' + boardPath.slice(-25) : boardPath}
      </div>
      <div className="text-gray-300 truncate" title={boardInfo?.rootId || ''}>
        根容器: {boardInfo?.rootId ? (boardInfo.rootId.length > 25 ? '...' + boardInfo.rootId.slice(-25) : boardInfo.rootId) : '未确定'}
      </div>
      <div className="text-green-300">
        DOM 深度: {boardInfo?.depth ?? 0}
      </div>
      <div className="text-purple-300">
        本白板视口: ({viewport.x.toFixed(1)}, {viewport.y.toFixed(1)}) {Math.round(viewport.zoom * 100)}%
      </div>
      <div className="text-blue-300">
        累计缩放: {boardInfo ? boardInfo.accumulatedScale.toFixed(4) : 'N/A'}
      </div>
      {/* 验证 data-viewport 属性是否正确 */}
      <DataViewportCheck boardPath={boardPath} expectedViewport={viewport} />
    </div>
  )
}

/** 验证 data-viewport 属性是否与预期值匹配 */
function DataViewportCheck({ boardPath, expectedViewport }: {
  boardPath: string
  expectedViewport: { x: number; y: number; zoom: number }
}) {
  const [actualViewport, setActualViewport] = useState<{ x: number; y: number; zoom: number } | null>(null)

  useEffect(() => {
    const check = () => {
      const el = querySelectorByContainerId(boardPath)
      if (el) {
        setActualViewport(getViewportFromElement(el))
      }
    }
    check()
    const intervalId = setInterval(check, 200)
    return () => clearInterval(intervalId)
  }, [boardPath])

  if (!actualViewport) return <div className="text-red-400">data 属性: 未读取到</div>

  const xMatch = Math.abs(actualViewport.x - expectedViewport.x) < 0.1
  const yMatch = Math.abs(actualViewport.y - expectedViewport.y) < 0.1
  const zoomMatch = Math.abs(actualViewport.zoom - expectedViewport.zoom) < 0.001

  const allMatch = xMatch && yMatch && zoomMatch

  return (
    <div className={allMatch ? 'text-green-400' : 'text-red-400'}>
      {allMatch ? '✓ data-viewport 属性匹配' : '✗ data-viewport 不匹配!'}
      {!allMatch && (
        <div className="text-red-300">
          实际: ({actualViewport.x.toFixed(1)}, {actualViewport.y.toFixed(1)}) {Math.round(actualViewport.zoom * 100)}%
        </div>
      )}
    </div>
  )
}

export default DebugInfo
