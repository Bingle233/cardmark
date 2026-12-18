/**
 * CardHeader - 卡片公共标题栏组件
 * 
 * 功能：
 * - 显示卡片图标（使用类型对应颜色）
 * - 显示/编辑标签
 * - 操作按钮（展开/折叠、全屏编辑等）
 * - 标题栏背景色根据卡片类型变化（柔和奶油风）
 * 
 * variant 说明：
 * - 'board': 白板上的卡片（默认），显示完整操作按钮、底部边框、选中高亮
 * - 'kanban': 看板容器标题栏，类型色条 + 全部折叠/删除按钮
 * - 'kanban-item': 看板内卡片条目，紧凑模式，仅折叠按钮
 * - 'sidebar': 侧边栏列表项，隐藏操作按钮和底部边框，适配列表交互
 * - 'ghost': 拖拽幽灵元素，隐藏操作按钮，不可交互，保持轻量
 */

import { useState, useRef, useEffect } from 'react'
import { getTypeIcon, ExpandIcon, CollapseIcon, FullscreenIcon, ArrowRightIcon, TrashIcon } from '@/utils/icons'

export type CardHeaderVariant = 'board' | 'kanban' | 'kanban-item' | 'sidebar' | 'ghost'

interface CardHeaderProps {
  cardName: string
  cardType: 'text' | 'markdown' | 'image' | 'kanban' | 'board'
  displayMode: 'compact' | 'expanded'
  variant?: CardHeaderVariant
  isSelected?: boolean
  /** 外部触发编辑模式，变为 true 时自动进入编辑状态 */
  startEditing?: boolean
  /** 编辑模式退出后的回调，用于重置 startEditing */
  onEditingDone?: () => void
  onLabelChange?: (newLabel: string) => void
  onToggleDisplayMode?: () => void
  onOpenFullscreen?: () => void
  onNavigate?: () => void
  /** 看板：全部折叠 */
  onCollapseAll?: () => void
  /** 看板：全部展开 */
  onExpandAll?: () => void
  /** 看板：删除看板 */
  onDelete?: () => void
  /** 看板内条目：是否折叠 */
  isCollapsed?: boolean
  onMouseDown?: (e: React.MouseEvent) => void
  onClick?: (e: React.MouseEvent) => void
  className?: string
  style?: React.CSSProperties
}

/** 获取标题栏背景色类名 - 基于卡片类型 */
function getHeaderBgClass(cardType: string, variant: CardHeaderVariant, isSelected: boolean): string {
  // sidebar 和 ghost 变体保持透明/白色
  if (variant === 'sidebar') return 'bg-transparent'
  if (variant === 'ghost') return 'bg-cream-50'
  if (variant === 'kanban-item') return 'bg-cream-50'
  
  // 选中状态下使用统一的选中背景
  if (isSelected && variant === 'board') {
    return 'bg-primary-50'
  }
  
  // 根据类型返回对应的柔和背景色
  switch (cardType) {
    case 'text':
      return 'bg-header-text'
    case 'markdown':
      return 'bg-header-markdown'
    case 'image':
      return 'bg-header-image'
    case 'board':
      return 'bg-header-board'
    case 'kanban':
      return 'bg-header-kanban'
    default:
      return 'bg-cream-50'
  }
}

/** 获取图标颜色类名 */
function getIconColorClass(cardType: string): string {
  switch (cardType) {
    case 'text':
      return 'text-type-text'
    case 'markdown':
      return 'text-type-markdown'
    case 'image':
      return 'text-type-image'
    case 'board':
      return 'text-type-board'
    case 'kanban':
      return 'text-type-kanban'
    default:
      return 'text-cream-400'
  }
}

export default function CardHeader({
  cardName,
  cardType,
  displayMode,
  variant = 'board',
  isSelected = false,
  startEditing,
  onEditingDone,
  onLabelChange,
  onToggleDisplayMode,
  onOpenFullscreen,
  onNavigate,
  onCollapseAll,
  onExpandAll,
  onDelete,
  isCollapsed = false,
  onMouseDown,
  onClick,
  className = '',
  style,
}: CardHeaderProps) {
  const [isEditing, setIsEditing] = useState(false)
  const [label, setLabel] = useState(cardName.replace(/\.[^.]+$/, ''))
  const inputRef = useRef<HTMLInputElement>(null)
  
  // 同步外部名称变化
  useEffect(() => {
    setLabel(cardName.replace(/\.[^.]+$/, ''))
  }, [cardName])
  
  // 外部触发编辑模式
  useEffect(() => {
    if (startEditing && variant !== 'ghost') {
      setIsEditing(true)
    }
  }, [startEditing, variant])
  
  // 聚焦输入框，光标置于文字末尾
  useEffect(() => {
    if (isEditing && inputRef.current) {
      inputRef.current.focus()
      const len = inputRef.current.value.length
      inputRef.current.setSelectionRange(len, len)
    }
  }, [isEditing])
  
  // 编辑状态下，点击 input 外部时手动触发 blur，确保即使其他元素的
  // preventDefault() 阻止了浏览器默认焦点转移，编辑也能正确退出
  useEffect(() => {
    if (!isEditing) return
    
    const handleMouseDownOutside = (e: MouseEvent) => {
      if (inputRef.current && !inputRef.current.contains(e.target as Node)) {
        inputRef.current.blur()
      }
    }
    
    // 使用 capture 阶段，在任何其他处理程序的 preventDefault 之前执行
    document.addEventListener('mousedown', handleMouseDownOutside, true)
    return () => {
      document.removeEventListener('mousedown', handleMouseDownOutside, true)
    }
  }, [isEditing])
  
  // 获取图标组件
  const TypeIcon = getTypeIcon(cardType)
  
  // variant 条件判断
  const isBoard = variant === 'board'
  const isKanban = variant === 'kanban'
  const isKanbanItem = variant === 'kanban-item'
  const isSidebar = variant === 'sidebar'
  const canInteract = isBoard || isKanban || isKanbanItem || isSidebar // ghost 不可交互
  const showCursor = isBoard || isKanban || isSidebar // kanban-item 由外层控制 cursor
  
  // 是否显示底部边框
  const showBottomBorder = isBoard || isKanban
  // 图标尺寸
  const iconSize = 'w-4 h-4'
  // 文字尺寸
  const textSize = 'text-sm'
  // 按钮图标尺寸
  const btnIconSize = 'w-3.5 h-3.5'
  
  // 获取标题栏背景色
  const headerBgClass = getHeaderBgClass(cardType, variant, isSelected)
  // 获取图标颜色
  const iconColorClass = getIconColorClass(cardType)
  
  // 双击编辑标签（仅可交互变体）
  const handleDoubleClick = (e: React.MouseEvent) => {
    if (!canInteract) return
    e.stopPropagation()
    setIsEditing(true)
  }
  
  // 标签变更
  const handleLabelChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setLabel(e.target.value)
  }
  
  // 编辑完成
  const handleBlur = () => {
    setIsEditing(false)
    onEditingDone?.()
    if (label.trim() && label !== cardName.replace(/\.[^.]+$/, '')) {
      onLabelChange?.(label.trim())
    }
  }
  
  // 键盘事件
  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      handleBlur()
    } else if (e.key === 'Escape') {
      setLabel(cardName.replace(/\.[^.]+$/, ''))
      setIsEditing(false)
      onEditingDone?.()
    }
    e.stopPropagation()
  }
  
  // 是否需要在 board/kanban 变体下使用负 margin 消除双重边框
  const isBoardOrKanban = variant === 'board' || variant === 'kanban'

  return (
    <div
      className={`
        relative flex items-center gap-2 px-2 py-1.5
        ${isBoardOrKanban ? '-mx-[calc(var(--card-border-width))] -mt-[calc(var(--card-border-width))] px-[calc(0.5rem+var(--card-border-width))]' : ''}
        ${showBottomBorder ? 'border-b border-header border-card-border' : ''}
        ${showCursor ? 'cursor-pointer select-none' : canInteract ? 'select-none' : 'select-none pointer-events-none'}
        ${headerBgClass}
        ${className}
      `}
      style={style}
      onMouseDown={canInteract ? onMouseDown : undefined}
      onClick={canInteract ? onClick : undefined}
    >
      {/* 图标 - 使用类型对应颜色 */}
      <TypeIcon className={`${iconSize} ${iconColorClass} flex-shrink-0`} />
      
      {/* 标签 */}
      {isEditing && canInteract ? (
        <input
          ref={inputRef}
          type="text"
          value={label}
          onChange={handleLabelChange}
          onBlur={handleBlur}
          onKeyDown={handleKeyDown}
          className={`
            flex-1 min-w-0 px-1 py-0.5
            ${textSize} font-medium text-cream-600
            bg-cream-50 border border-primary-300 rounded-card-sm
            outline-none focus:ring-2 focus:ring-primary-200
          `}
          onClick={(e) => e.stopPropagation()}
        />
      ) : (
        <span
          className={`
            flex-1 min-w-0
            ${textSize} font-medium text-cream-600
            truncate
            ${canInteract ? 'cursor-text' : ''}
          `}
          onDoubleClick={handleDoubleClick}
          title={cardName}
        >
          {label}
        </span>
      )}
      
      {/* 操作按钮 — board 变体 */}
      {isBoard && (
        <div className="flex items-center gap-1 flex-shrink-0">
          {/* 跳转按钮（仅白板卡片展开时显示） */}
          {cardType === 'board' && displayMode === 'expanded' && onNavigate && (
            <button
              onClick={(e) => {
                e.stopPropagation()
                onNavigate()
              }}
              className="
                p-1 rounded-card-sm
                text-cream-400 hover:text-cream-500
                hover:bg-cream-50/60
                transition-colors
              "
              title="跳转到白板"
            >
              <ArrowRightIcon className="w-4 h-4" />
            </button>
          )}
          
          {/* 全屏编辑按钮（仅展开模式显示） */}
          {displayMode === 'expanded' && onOpenFullscreen && (
            <button
              onClick={(e) => {
                e.stopPropagation()
                onOpenFullscreen()
              }}
              className="
                p-1 rounded-card-sm
                text-cream-400 hover:text-cream-500
                hover:bg-cream-50/60
                transition-colors
              "
              title="全屏编辑"
            >
              <FullscreenIcon className="w-4 h-4" />
            </button>
          )}
          
          {/* 展开/折叠按钮 */}
          {onToggleDisplayMode && (
            <button
              onClick={(e) => {
                e.stopPropagation()
                onToggleDisplayMode()
              }}
              className="
                p-1 rounded-card-sm
                text-cream-400 hover:text-cream-500
                hover:bg-cream-50/60
                transition-colors
              "
              title={displayMode === 'compact' ? '展开' : '折叠'}
            >
              {displayMode === 'compact' ? <ExpandIcon className="w-4 h-4" /> : <CollapseIcon className="w-4 h-4" />}
            </button>
          )}
        </div>
      )}
      
      {/* 操作按钮 — kanban 变体：全部折叠 + 全部展开 + 删除 */}
      {isKanban && (
        <div className="flex items-center gap-1 flex-shrink-0">
          {onCollapseAll && (
            <button
              onClick={(e) => {
                e.stopPropagation()
                onCollapseAll()
              }}
              className="
                p-1 rounded-card-sm
                text-cream-400 hover:text-cream-500
                hover:bg-cream-50/60
                transition-colors
              "
              title="全部折叠"
            >
              <CollapseIcon className={btnIconSize} />
            </button>
          )}
          {onExpandAll && (
            <button
              onClick={(e) => {
                e.stopPropagation()
                onExpandAll()
              }}
              className="
                p-1 rounded-card-sm
                text-cream-400 hover:text-cream-500
                hover:bg-cream-50/60
                transition-colors
              "
              title="全部展开"
            >
              <ExpandIcon className={btnIconSize} />
            </button>
          )}
          {onDelete && (
            <button
              onClick={(e) => {
                e.stopPropagation()
                onDelete()
              }}
              className="
                p-1 rounded-card-sm
                text-cream-400 hover:text-danger-500
                hover:bg-danger-50
                transition-colors
              "
              title="删除看板"
            >
              <TrashIcon className={btnIconSize} />
            </button>
          )}
        </div>
      )}
      
      {/* 操作按钮 — kanban-item 变体：仅折叠/展开 */}
      {isKanbanItem && onToggleDisplayMode && (
        <div className="flex items-center gap-0.5 flex-shrink-0">
          <button
            onClick={(e) => {
              e.stopPropagation()
              onToggleDisplayMode()
            }}
            className="
              p-0.5 rounded-card-sm
              text-cream-400 hover:text-cream-500
              hover:bg-cream-200
              transition-colors
            "
            title={isCollapsed ? '展开' : '折叠'}
          >
            <svg
              className={`${btnIconSize} transition-transform ${isCollapsed ? '' : 'rotate-180'}`}
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            >
              <polyline points="6 9 12 15 18 9" />
            </svg>
          </button>
        </div>
      )}
    </div>
  )
}
