/**
 * Card - 卡片组件
 * 
 * 核心概念：
 * - 卡片是独立的数据结构
 * - 两种显示模式：紧凑（只显示标题栏）、展开（标题栏+内容区）
 * - 支持文本、Markdown、图片类型
 * 
 * 功能：
 * - 卡片显示和交互
 * - 标题编辑（双击）
 * - 内容编辑（Markdown/文本）
 * - 图片显示和上传
 * - 连线创建
 * - 拖拽移动
 * - 调整大小（展开模式）
 * - 全屏编辑
 */

import React, { useState, useEffect, useMemo, useRef } from 'react'
import { CardLayout, CardType, COMPACT_HEIGHT, HEADER_HEIGHT } from '@/types'
import { useUIStore, useBoardStore } from '@/stores'
import { useCardResize, RESIZE_HANDLES } from '@/hooks'
import type { AnchorDirection } from '@/types/link'
import CardHeader from './CardHeader'
import CardContent from './CardContent'
import LinkAnchor from './LinkAnchor'
import { wasRightDragging, clearRightDragFlag } from '@/utils/rightDragDetection'

interface CardProps {
  card: CardLayout
  isSelected: boolean
  isDragging: boolean
  /** 所属白板路径（用于计算文件路径，不传则从 currentBoard 派生） */
  boardPath?: string
  /** 当前白板的缩放比例 */
  zoom?: number
  /** 当前白板的累计缩放（用于右键菜单等不受缩放影响的元素） */
  accumulatedZoom?: number
  onSelect: () => void
  onDragStart: (e: React.MouseEvent) => void
  onSizeChange?: (width: number, height: number) => void
  /** 展开/折叠回调（不传则使用 boardStore.updateCardDisplayMode） */
  onToggleDisplayMode?: () => void
}

function Card({ 
  card, 
  isSelected, 
  isDragging, 
  boardPath,
  zoom = 1,
  accumulatedZoom = 1,
  onSelect, 
  onDragStart, 
  onSizeChange,
  onToggleDisplayMode 
}: CardProps) {
  const { isCreatingLink, linkStartCard, startCreatingLink, openFullscreen, closeAllNonPinnedPreviews } = useUIStore()
  const { currentBoard, updateCardDisplayMode, deleteCard, renameCard } = useBoardStore()
  
  // 右键菜单状态
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number } | null>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  
  // 重命名状态
  const [isRenaming, setIsRenaming] = useState(false)
  
  // 卡片 hover 状态（用于控制外部 LinkAnchor 的显示）
  const [isHovered, setIsHovered] = useState(false)
  
  // 使用调整大小 Hook
  const { isResizing, handleResizeStart } = useCardResize({
    initialWidth: card.width,
    initialHeight: card.height,
    initialX: card.x,
    initialY: card.y,
    onSizeChange: onSizeChange || (() => {}),
    onPositionChange: (newX, newY) => {
      // 调整 n/w 方向时需要同时更新位置
      const { currentBoard, updateCardPosition } = useBoardStore.getState()
      if (currentBoard) {
        updateCardPosition(card.name, newX, newY, true)
      }
    },
  })
  
  // 计算卡片实际高度
  const cardHeight = useMemo(() => {
    return card.displayMode === 'compact' ? COMPACT_HEIGHT : card.height
  }, [card.displayMode, card.height])
  
  // 获取文件路径：优先使用 boardPath prop，否则从 currentBoard 派生
  const filePath = useMemo(() => {
    const path = boardPath || currentBoard?.path
    if (!path) return undefined
    return `${path}/${card.name}`
  }, [boardPath, currentBoard, card.name])
  
  // 用于文件操作的白板路径
  const effectiveBoardPath = boardPath || currentBoard?.path
  
  // 标签变更处理
  const handleLabelChange = async (newLabel: string) => {
    if (!effectiveBoardPath) return
    
    const ext = card.name.match(/\.[^.]+$/)?.[0] || ''
    const newName = newLabel + ext
    
    // 名称没变化，不操作
    if (newName === card.name) return
    
    await renameCard(card.name, newName, boardPath)
  }
  
  // 切换显示模式：优先使用 prop 回调，否则使用 store
  const toggleDisplayMode = () => {
    if (onToggleDisplayMode) {
      onToggleDisplayMode()
    } else {
      const newDisplayMode = card.displayMode === 'compact' ? 'expanded' : 'compact'
      updateCardDisplayMode(card.name, newDisplayMode)
    }
  }
  
  // 全屏编辑
  const handleOpenFullscreen = () => {
    openFullscreen(card.name, 'content')
  }
  
  // 右键菜单事件处理
  const handleContextMenu = (e: React.MouseEvent) => {
    e.preventDefault()
    e.stopPropagation()
    
    // 如果白板发生了右键拖动，不弹菜单
    if (wasRightDragging()) {
      clearRightDragFlag()
      return
    }
    
    // 获取卡片元素的位置，计算菜单相对于卡片的偏移
    const cardElement = e.currentTarget as HTMLElement
    const cardRect = cardElement.getBoundingClientRect()
    
    // 计算菜单相对于卡片左上角的偏移，加上视觉偏移 10px
    // 除以 zoom 是因为菜单会用 scale(1/zoom) 抵消缩放
    const offsetX = (e.clientX - cardRect.left) / zoom
    const offsetY = (e.clientY - cardRect.top) / zoom
    // 弹出右键菜单时，关闭所有非固定的悬浮窗口
    closeAllNonPinnedPreviews()
    setContextMenu({
      x: offsetX + 10,
      y: offsetY + 10,
    })
  }
  
  // 处理右键菜单选项
  const handleContextMenuClick = (action: string) => {
    setContextMenu(null)
    if (action === 'rename') {
      setIsRenaming(true)
    } else if (action === 'delete') {
      if (window.confirm(`确定要删除卡片「${card.name}」吗？`)) {
        deleteCard(card.name, effectiveBoardPath)
      }
    }
  }
  
  // 锚点拖拽开始创建连线
  const handleStartLink = (cardName: string, direction: AnchorDirection) => {
    startCreatingLink(cardName, direction, boardPath)
  }
  
  // 点击空白处关闭右键菜单（使用 mousedown capture，参考 CardHeader blur 修复）
  useEffect(() => {
    if (!contextMenu) return
    const handleMouseDownOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setContextMenu(null)
      }
    }
    document.addEventListener('mousedown', handleMouseDownOutside, true)
    return () => document.removeEventListener('mousedown', handleMouseDownOutside, true)
  }, [contextMenu])
  
  return (
    <>
      <div
        data-card-name={card.name}
        className={`
          absolute rounded-card overflow-hidden
          transition-shadow duration-200, transition-opacity duration-150
          border-card border-solid border-card-border bg-cream-50
          select-none card-container group
          ${isSelected ? 'shadow-card-selected' : 'shadow-card'}
          ${isDragging ? 'opacity-60' : ''}
          ${!isSelected && !isDragging ? 'hover:shadow-card-hover' : ''}
          ${isCreatingLink && linkStartCard === card.name ? 'ring-2 ring-primary-400 animate-pulse' : ''}
          ${isCreatingLink && linkStartCard !== card.name ? 'cursor-pointer hover:ring-2 hover:ring-success-400' : ''}
          ${isResizing ? 'select-none' : ''}
        `}
        style={{
          left: card.x,
          top: card.y,
          width: card.width,
          height: cardHeight,
          zIndex: isSelected ? 100 : 1,
        }}
        onContextMenu={handleContextMenu}
        onMouseEnter={() => setIsHovered(true)}
        onMouseLeave={() => setIsHovered(false)}
      >
        {/* 标题栏 - 始终显示 */}
        <CardHeader
          cardName={card.name}
          cardType={card.type as CardType}
          displayMode={card.displayMode}
          isSelected={isSelected}
          startEditing={isRenaming}
          onEditingDone={() => setIsRenaming(false)}
          onLabelChange={handleLabelChange}
          onToggleDisplayMode={toggleDisplayMode}
          onOpenFullscreen={handleOpenFullscreen}
          onMouseDown={onDragStart}
          onClick={(e) => {
            e.stopPropagation()
            onSelect()
          }}
        />
        
        {/* 内容区 - 仅展开模式显示 */}
        {card.displayMode === 'expanded' && (
          <div style={{ height: cardHeight - HEADER_HEIGHT, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
            <CardContent
              card={card}
              filePath={filePath}
            />
          </div>
        )}
        
        {/* 调整大小手柄 - 展开模式显示 */}
        {card.displayMode === 'expanded' && RESIZE_HANDLES.map(({ direction, style, className }) => (
          <div
            key={direction}
            className={`absolute z-10 w-3 h-3 ${className}`}
            style={style}
            onMouseDown={(e) => handleResizeStart(e, direction)}
          />
        ))}
        
      </div>
      
      {/* 连线锚点 - 放在卡片 div 外部，避免被 overflow-hidden 截断 */}
      <LinkAnchor
        cardName={card.name}
        isSelected={isSelected}
        isHovered={isHovered}
        cardX={card.x}
        cardY={card.y}
        cardWidth={card.width}
        cardHeight={cardHeight}
        onStartLink={handleStartLink}
      />
      
      {/* 右键菜单 - 放在卡片 div 外部，避免被 overflow-hidden 截断 */}
      {contextMenu && (
        <div
          ref={menuRef}
          className="absolute z-[1100] bg-cream-50 shadow-dropdown rounded-card-sm py-1 min-w-[140px] border border-ui-border"
          style={{
            left: card.x + contextMenu.x,
            top: card.y + contextMenu.y,
            transform: `scale(${1/accumulatedZoom})`,
            transformOrigin: 'top left',
          }}
          onClick={(e) => e.stopPropagation()}
        >
          <button
            onClick={() => handleContextMenuClick('rename')}
            className="w-full px-3 py-1.5 text-left text-sm hover:bg-cream-100 flex items-center gap-2 text-cream-600 transition-colors"
          >
            <svg className="w-4 h-4 text-cream-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M17 3a2.828 2.828 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5L17 3z" /></svg>
            重命名
          </button>
          <div className="border-t border-ui-border my-1" />
          <button
            onClick={() => handleContextMenuClick('delete')}
            className="w-full px-3 py-1.5 text-left text-sm hover:bg-danger-50 text-danger-500 hover:text-danger-600 flex items-center gap-2 transition-colors"
          >
            <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="3 6 5 6 21 6" /><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" /></svg>
            删除卡片
          </button>
        </div>
      )}
    </>
  )
}

/** 比较函数：只在关键属性变化时才重新渲染 */
function cardPropsAreEqual(prevProps: CardProps, nextProps: CardProps) {
  return (
    prevProps.card.name === nextProps.card.name &&
    prevProps.card.x === nextProps.card.x &&
    prevProps.card.y === nextProps.card.y &&
    prevProps.card.width === nextProps.card.width &&
    prevProps.card.height === nextProps.card.height &&
    prevProps.card.displayMode === nextProps.card.displayMode &&
    prevProps.isSelected === nextProps.isSelected &&
    prevProps.isDragging === nextProps.isDragging &&
    prevProps.zoom === nextProps.zoom &&
    prevProps.accumulatedZoom === nextProps.accumulatedZoom
  )
}

export default React.memo(Card, cardPropsAreEqual)
