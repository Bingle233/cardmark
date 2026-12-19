/**
 * KanbanCard - 看板容器卡片组件
 * 
 * 功能：
 * - 白板上的展开型容器卡片（无折叠模式）
 * - 看板内卡片条目支持展开/折叠，默认展开，高度随内容动态变化
 * - 看板内拖拽排序 + 拖出看板（统一使用原生 mouse 事件）
 * - 支持从白板拖入卡片（通过 useBoardDrag 的看板区域检测）
 * - 侧边栏文件拖入看板（保留 HTML5 drop）
 * - 双击看板标题编辑
 * - 双击看板内卡片标题编辑标题
 * - 双击看板内卡片内容区行内编辑
 * - 看板拖入高亮反馈
 * - 看板删除按钮
 * - 拖动调整大小手柄 + 连线锚点（与其他卡片一致）
 * - 右键菜单
 */

import { useState, useCallback, useMemo, useRef, useEffect } from 'react'
import { Board, CardLayout, DisplayMode, Kanban, HEADER_HEIGHT, DEFAULT_CARD_SIZE } from '@/types'
import { useBoardStore, useUIStore } from '@/stores'
import { useCardResize, RESIZE_HANDLES } from '@/hooks'
import { useDragGhost } from '@/hooks/useDragGhost'
import type { ExternalDragParams } from '@/hooks/useBoardDrag'
import LinkAnchor from './LinkAnchor'
import CardContent from './CardContent'
import CardHeader from './CardHeader'
import type { AnchorDirection } from '@/types/link'
import { wasRightDragging, clearRightDragFlag } from '@/utils/rightDragDetection'

/** 拖拽阈值（像素） */
const ITEM_DRAG_THRESHOLD = 5

/** 看板最小高度 */
const KANBAN_MIN_HEIGHT = 120

/** 看板内边距 */
const KANBAN_PADDING = 8

/** 看板内卡片条目折叠态高度（= COMPACT_HEIGHT = HEADER_HEIGHT） */
const ITEM_COLLAPSED_HEIGHT = 36

/** 看板内卡片条目展开态最小高度 */
const ITEM_EXPANDED_MIN_HEIGHT = 80

// ============== KanbanCard 主组件 ==============

interface KanbanCardProps {
  card: CardLayout
  isSelected: boolean
  isDragging: boolean
  boardPath: string
  onSelect: () => void
  onDragStart: (e: React.MouseEvent) => void
  onSizeChange?: (width: number, height: number) => void
  /** 当前是否被拖拽悬停（来自白板的卡片拖入） */
  isDropTarget?: boolean
  /** 当前白板缩放比例 */
  zoom?: number
  /** 白板卡片拖入时的插入索引（用于显示插入指示线） */
  boardDragInsertIndex?: number | null
  /** 侧边栏文件拖入时的插入索引（用于显示插入指示线） */
  sidebarInsertIndex?: number | null
  /** 是否有侧边栏文件正在拖拽并悬停在此看板上 */
  isSidebarDragOver?: boolean
  /** useBoardDrag 的外部拖拽注入方法 */
  startExternalDrag?: (params: ExternalDragParams) => void
  /** 当前白板的源容器累计缩放 */
  sourceAccumulatedZoom?: number
  /** 所属白板数据（嵌入子白板传入 localBoard；不传时回退到 store.currentBoard） */
  boardData?: Board | null
  /** 看板更新实现（嵌入子白板传本地实现；不传时使用 store 操作） */
  onUpdateKanban?: (kanbanId: string, updatedKanban: Partial<Kanban>) => void
  /** 卡片显示模式更新实现（嵌入子白板传本地实现；不传时使用 store 操作） */
  onUpdateCardDisplayMode?: (cardName: string, displayMode: DisplayMode) => void
  /** 将卡片移出看板的实现（嵌入子白板传本地实现；不传时使用 store 操作） */
  onRemoveCardFromKanban?: (kanbanId: string, cardName: string, dropPosition?: { x: number; y: number }) => void
  /** 卡片位置更新实现（嵌入子白板传本地实现；不传时使用 store 操作） */
  onUpdateCardPosition?: (cardName: string, x: number, y: number, skipSave: boolean) => void
}

/** 右键菜单项 */
interface ContextMenuItem {
  label: string
  action: () => void
  danger?: boolean
}

export default function KanbanCard({
  card,
  isSelected,
  isDragging,
  boardPath,
  onSelect,
  onDragStart,
  onSizeChange,
  isDropTarget = false,
  zoom = 1,
  boardDragInsertIndex = null,
  sidebarInsertIndex = null,
  isSidebarDragOver = false,
  startExternalDrag,
  sourceAccumulatedZoom = 1,
  boardData: boardDataProp,
  onUpdateKanban: onUpdateKanbanProp,
  onUpdateCardDisplayMode: onUpdateCardDisplayModeProp,
  onRemoveCardFromKanban: onRemoveCardFromKanbanProp,
  onUpdateCardPosition: onUpdateCardPositionProp,
}: KanbanCardProps) {
  const {
    currentBoard,
    updateKanban: updateKanbanStore,
    updateCardDisplayMode: updateCardDisplayModeStore,
    removeCardFromKanban: removeCardFromKanbanStore,
    updateCardPosition: updateCardPositionStore,
    deleteCard,
    renameCard,
  } = useBoardStore()

  // 嵌入子白板使用传入的本地白板数据与本地操作；根白板回退到 store
  const boardData = boardDataProp ?? currentBoard
  const updateKanban = onUpdateKanbanProp ?? updateKanbanStore
  const updateCardDisplayMode = onUpdateCardDisplayModeProp ?? updateCardDisplayModeStore
  const removeCardFromKanban = onRemoveCardFromKanbanProp ?? removeCardFromKanbanStore
  const updateCardPosition = onUpdateCardPositionProp ?? updateCardPositionStore
  
  // 找到对应的看板数据
  const kanban = useMemo(() => {
    if (!boardData) return null
    const kanbanId = card.annotation?.label || card.name
    return boardData.kanbans?.find(k => k.id === kanbanId) || null
  }, [boardData, card])

  // 看板内容区域 ref
  const contentRef = useRef<HTMLDivElement>(null)

  // 右键菜单状态
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; cardName?: string } | null>(null)

  // 重命名状态：null=无, 'kanban'=重命名看板标题, cardName=重命名某个卡片
  const [renamingTarget, setRenamingTarget] = useState<string | null>(null)

  // 卡片 hover 状态（控制 LinkAnchor 显示）
  const [isHovered, setIsHovered] = useState(false)

  // 看板内 mouse 拖拽状态（只保留 isDragging 和 hoverIndex 用于 UI 渲染）
  const [itemDragUI, setItemDragUI] = useState<{ isDragging: boolean; hoverIndex: number | null; cardName: string } | null>(null)
  
  // 高频拖拽数据存 ref，不触发 React 渲染
  const itemDragRef = useRef<{
    cardName: string
    fromIndex: number
    startX: number
    startY: number
    isDragging: boolean
    hoverIndex: number | null
    offsetX: number
    offsetY: number
    ghostWidth: number
    ghostHeight: number
  } | null>(null)

  // 上一次 hoverIndex，用于判断是否需要 setState
  const prevHoverIndexRef = useRef<number | null>(null)
  
  // 幽灵元素 DOM 直操
  const { createGhost, updateGhostPosition, removeGhost } = useDragGhost()

  // resize hook
  const { isResizing, handleResizeStart } = useCardResize({
    initialWidth: card.width,
    initialHeight: card.height,
    initialX: card.x,
    initialY: card.y,
    onSizeChange: onSizeChange || (() => {}),
    onPositionChange: (newX, newY) => {
      updateCardPosition(card.name, newX, newY, true)
    },
  })

  // ============== 自适应高度计算 ==============
  const autoHeight = useMemo(() => {
    if (!kanban) return KANBAN_MIN_HEIGHT
    const itemCount = kanban.cardNames.length
    if (itemCount === 0) return KANBAN_MIN_HEIGHT
    let totalHeight = KANBAN_PADDING
    for (const name of kanban.cardNames) {
      const cardInfo = boardData?.cards.find(c => c.name === name)
      const isCollapsed = cardInfo?.displayMode === 'compact'
      totalHeight += isCollapsed ? ITEM_COLLAPSED_HEIGHT : ITEM_EXPANDED_MIN_HEIGHT
      totalHeight += 4 // gap
    }
    totalHeight += KANBAN_PADDING
    return Math.max(totalHeight + HEADER_HEIGHT, KANBAN_MIN_HEIGHT)
  }, [kanban, boardData])

  // 实际使用高度：用户设定的 card.height 和自适应高度取较大值
  const effectiveHeight = Math.max(card.height, autoHeight)

  // ============== 看板操作 ==============
  const saveKanban = useCallback((updatedCardNames: string[]) => {
    if (!kanban) return
    updateKanban(kanban.id, { cardNames: updatedCardNames })
  }, [kanban, updateKanban])

  // 删除看板
  const handleDeleteKanban = useCallback(() => {
    deleteCard(card.name, boardPath)
  }, [card.name, boardPath, deleteCard])

  // 获取卡片信息
  const getCardInfo = useCallback((cardName: string) => {
    return boardData?.cards.find(c => c.name === cardName)
  }, [boardData])

  // 展开/折叠切换（操作卡片本身的 displayMode 属性）
  const toggleItemCollapse = useCallback((cardName: string) => {
    const cardInfo = boardData?.cards.find(c => c.name === cardName)
    if (!cardInfo) return
    const newMode = cardInfo.displayMode === 'compact' ? 'expanded' : 'compact'
    updateCardDisplayMode(cardName, newMode)
  }, [boardData, updateCardDisplayMode])

  // 全部折叠
  const collapseAll = useCallback(() => {
    if (!kanban || kanban.cardNames.length === 0) return
    kanban.cardNames.forEach(cardName => {
      updateCardDisplayMode(cardName, 'compact')
    })
  }, [kanban, updateCardDisplayMode])

  // 全部展开
  const expandAll = useCallback(() => {
    if (!kanban || kanban.cardNames.length === 0) return
    kanban.cardNames.forEach(cardName => {
      updateCardDisplayMode(cardName, 'expanded')
    })
  }, [kanban, updateCardDisplayMode])

  // ============== 看板内 mouse 拖拽 ==============
  const handleItemMouseDown = useCallback((e: React.MouseEvent, cardName: string, index: number) => {
    if (e.button !== 0) return
    // 忽略按钮、输入框、文本域、编辑器和内容区交互元素的点击
    const target = e.target as HTMLElement
    if (
      target.closest('button') ||
      target.closest('input') ||
      target.closest('textarea') ||
      target.closest('.ProseMirror') ||
      target.closest('[data-card-content]') ||
      target.closest('.milkdown')
    ) return

    e.stopPropagation()
    e.preventDefault()

    // 只存到 ref，不触发 React 渲染
    itemDragRef.current = {
      cardName,
      fromIndex: index,
      startX: e.clientX,
      startY: e.clientY,
      // 记录鼠标在条目上的实际偏移
      offsetX: 0,
      offsetY: 0,
      ghostWidth: 0,
      ghostHeight: 0,
      isDragging: false,
      hoverIndex: null,
    }
  }, [])

  // 全局 mouse 事件处理（看板内拖拽）— 只注册一次
  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      const drag = itemDragRef.current
      if (!drag) return

      const dx = e.clientX - drag.startX
      const dy = e.clientY - drag.startY

      if (!drag.isDragging) {
        // 阈值检测
        if (Math.abs(dx) > ITEM_DRAG_THRESHOLD || Math.abs(dy) > ITEM_DRAG_THRESHOLD) {
          drag.isDragging = true
          
          // 获取条目的实际 DOM 大小和偏移
          const itemElement = document.querySelector(
            `[data-kanban-card-name="${drag.cardName}"]`
          ) as HTMLElement
          const itemRect = itemElement?.getBoundingClientRect()
          
          // 记录鼠标在条目上的实际偏移和幽灵尺寸
          drag.offsetX = itemRect ? e.clientX - itemRect.left : 0
          drag.offsetY = itemRect ? e.clientY - itemRect.top : 0
          drag.ghostWidth = itemRect?.width || DEFAULT_CARD_SIZE.compact.width
          drag.ghostHeight = itemRect?.height || DEFAULT_CARD_SIZE.compact.height
          
          const dragItem = kanban?.cardNames[drag.fromIndex]
          const cardInfo = dragItem ? boardData?.cards.find(c => c.name === dragItem) : null
          createGhost({
            label: dragItem?.replace(/\.[^.]+$/, '') || '',
            cardType: cardInfo?.type || 'text',
            displayMode: cardInfo?.displayMode || 'compact',
            width: drag.ghostWidth,
            height: drag.ghostHeight,
            borderRadius: 8,
            scaleFactor: sourceAccumulatedZoom,
          })
          updateGhostPosition(
            e.clientX - drag.offsetX,
            e.clientY - drag.offsetY
          )
          
          // 更新 UI 状态（isDragging 和 hoverIndex）
          setItemDragUI({ isDragging: true, hoverIndex: null, cardName: drag.cardName })
          prevHoverIndexRef.current = null
        }
        return
      }

      // 正在拖拽 — 检测是否拖出看板区域
      if (contentRef.current && kanban && startExternalDrag) {
        const contentRect = contentRef.current.getBoundingClientRect()
        const isOutsideContent =
          e.clientX < contentRect.left ||
          e.clientX > contentRect.right ||
          e.clientY < contentRect.top ||
          e.clientY > contentRect.bottom
        
        if (isOutsideContent) {
          // 拖出看板 — 注入 useBoardDrag
          // 先移除自己的幽灵元素（startExternalDrag 会创建新的）
          removeGhost()
          
          const dragItem = kanban.cardNames[drag.fromIndex]
          const cardInfo = dragItem ? boardData?.cards.find(c => c.name === dragItem) : null
          
          // 使用卡片实际的展开状态
          const actualDisplayMode = cardInfo?.displayMode || 'compact'
          
          // 使用已记录的偏移值和尺寸，不重新获取 DOM（避免位置跳动）
          startExternalDrag({
            draggedId: drag.cardName,
            label: dragItem?.replace(/\.[^.]+$/, '') || '',
            cardType: cardInfo?.type || 'text',
            displayMode: actualDisplayMode,
            logicalWidth: cardInfo?.width || DEFAULT_CARD_SIZE.compact.width,
            logicalHeight: cardInfo?.height || DEFAULT_CARD_SIZE.compact.height,
            sourceContainerId: '',
            mouseX: e.clientX,
            mouseY: e.clientY,
            // 使用已记录的偏移值（在阈值检测时记录）
            offsetX: drag.offsetX,
            offsetY: drag.offsetY,
            // 使用已记录的幽灵尺寸
            screenWidth: drag.ghostWidth,
            screenHeight: drag.ghostHeight,
            isFromKanban: kanban.id,
          })
          
          // 重置看板内拖拽状态（后续由 useBoardDrag 接管）
          itemDragRef.current = null
          setItemDragUI(null)
          prevHoverIndexRef.current = null
          return
        }
      }

      // 仍在看板内 — 直接 DOM 操作更新幽灵位置
      updateGhostPosition(
        e.clientX - drag.offsetX,
        e.clientY - drag.offsetY
      )

      // 计算悬停索引
      let hoverIndex: number | null = null
      if (contentRef.current) {
        const contentRect = contentRef.current.getBoundingClientRect()
        const isInsideContent =
          e.clientX >= contentRect.left &&
          e.clientX <= contentRect.right &&
          e.clientY >= contentRect.top &&
          e.clientY <= contentRect.bottom

        if (isInsideContent && kanban) {
          const itemElements = contentRef.current.querySelectorAll('[data-kanban-item]')
          for (let i = 0; i < itemElements.length; i++) {
            const el = itemElements[i] as HTMLElement
            const rect = el.getBoundingClientRect()
            const midY = rect.top + rect.height / 2
            if (e.clientY < midY) {
              hoverIndex = i
              break
            }
          }
          if (hoverIndex === null) {
            hoverIndex = kanban.cardNames.length
          }
        }
      }

      // 更新 ref
      drag.hoverIndex = hoverIndex

      // 只在 hoverIndex 变化时才 setState
      if (hoverIndex !== prevHoverIndexRef.current) {
        prevHoverIndexRef.current = hoverIndex
        setItemDragUI(prev => prev ? { ...prev, hoverIndex } : null)
      }
    }

    const handleMouseUp = (e: MouseEvent) => {
      const drag = itemDragRef.current
      if (!drag) return

      if (!drag.isDragging) {
        // 未超过阈值，视为点击
        itemDragRef.current = null
        return
      }

      // 移除幽灵
      removeGhost()

      // 检测是否在看板卡片整个元素外（不只是内容区域）
      let isOutsideKanban = true
      const kanbanCardEl = contentRef.current?.closest('[data-card-type="kanban"]') as HTMLElement | null
      if (kanbanCardEl) {
        const cardRect = kanbanCardEl.getBoundingClientRect()
        isOutsideKanban =
          e.clientX < cardRect.left ||
          e.clientX > cardRect.right ||
          e.clientY < cardRect.top ||
          e.clientY > cardRect.bottom
      }

      if (isOutsideKanban && kanban) {
        // 拖出看板 — 使用旧逻辑（降级，因为如果 startExternalDrag 可用，应该在 mousemove 中已经注入了）
        let dropPosition: { x: number; y: number } | undefined
        if (contentRef.current) {
          const containerEl = contentRef.current.closest('[data-container-id]') as HTMLElement | null
          if (containerEl) {
            const viewportStr = {
              x: parseFloat(containerEl.getAttribute('data-viewport-x') || '0'),
              y: parseFloat(containerEl.getAttribute('data-viewport-y') || '0'),
              zoom: parseFloat(containerEl.getAttribute('data-viewport-zoom') || '1'),
            }
            if (!isNaN(viewportStr.x) && !isNaN(viewportStr.y) && !isNaN(viewportStr.zoom) && viewportStr.zoom > 0) {
              const containerRect = containerEl.getBoundingClientRect()
              const logicalX = (e.clientX - containerRect.left - viewportStr.x) / viewportStr.zoom
              const logicalY = (e.clientY - containerRect.top - viewportStr.y) / viewportStr.zoom
              dropPosition = { x: logicalX, y: logicalY }
            }
          }
        }
        removeCardFromKanban(kanban.id, drag.cardName, dropPosition)
      } else if (kanban && drag.hoverIndex !== null) {
        // 看板内排序
        const { cardName, fromIndex, hoverIndex } = drag
        if (fromIndex !== hoverIndex && fromIndex !== hoverIndex - 1) {
          const newCardNames = [...kanban.cardNames]
          newCardNames.splice(fromIndex, 1)
          const adjustedIndex = fromIndex < hoverIndex ? hoverIndex - 1 : hoverIndex
          newCardNames.splice(adjustedIndex, 0, cardName)
          saveKanban(newCardNames)
        }
      }

      // 重置
      itemDragRef.current = null
      setItemDragUI(null)
      prevHoverIndexRef.current = null
    }

    document.addEventListener('mousemove', handleMouseMove)
    document.addEventListener('mouseup', handleMouseUp)
    return () => {
      document.removeEventListener('mousemove', handleMouseMove)
      document.removeEventListener('mouseup', handleMouseUp)
    }
  }, [kanban, removeCardFromKanban, saveKanban, createGhost, updateGhostPosition, removeGhost, boardData, startExternalDrag])

  // Escape 取消拖拽
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && itemDragRef.current) {
        removeGhost()
        itemDragRef.current = null
        setItemDragUI(null)
        prevHoverIndexRef.current = null
      }
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [removeGhost])

  // ============== 右键菜单 ==============
  const handleContextMenu = useCallback((e: React.MouseEvent, cardName?: string) => {
    e.preventDefault()
    e.stopPropagation()
    
    // 如果白板发生了右键拖动，不弹菜单
    if (wasRightDragging()) {
      clearRightDragFlag()
      return
    }
    
    // 始终以看板容器为参考计算偏移，确保与 card.x + offset 定位一致
    const kanbanElement = (e.currentTarget as HTMLElement).closest('[data-card-type="kanban"]') as HTMLElement
    const containerRect = (kanbanElement || e.currentTarget as HTMLElement).getBoundingClientRect()
    
    // 计算菜单相对于看板容器左上角的偏移，加上视觉偏移 10px
    // 除以 zoom 是因为菜单会用 scale(1/zoom) 抵消缩放
    const offsetX = (e.clientX - containerRect.left) / zoom
    const offsetY = (e.clientY - containerRect.top) / zoom
    // 弹出右键菜单时，关闭所有非固定的悬浮窗口
    useUIStore.getState().closeAllNonPinnedPreviews()
    setContextMenu({ x: offsetX + 10, y: offsetY + 10, cardName })
  }, [zoom])

  const getContextMenuItems = useCallback((cardName?: string): ContextMenuItem[] => {
    const items: ContextMenuItem[] = []
    if (cardName && kanban) {
      items.push({
        label: '重命名',
        action: () => { setRenamingTarget(cardName); setContextMenu(null) },
      })
      items.push({
        label: '删除卡片',
        action: () => { deleteCard(cardName, boardPath); setContextMenu(null) },
        danger: true,
      })
    } else {
      items.push({
        label: '重命名',
        action: () => { setRenamingTarget('kanban'); setContextMenu(null) },
      })
      items.push({
        label: '删除看板',
        action: () => { handleDeleteKanban(); setContextMenu(null) },
        danger: true,
      })
    }
    return items
  }, [kanban, boardPath, deleteCard, handleDeleteKanban])

  // 右键菜单 ref
  const menuRef = useRef<HTMLDivElement>(null)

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

  // capture 阶段监听内容区的 contextmenu 事件，绕过编辑器阻止冒泡的问题
  useEffect(() => {
    const contentEl = contentRef.current
    if (!contentEl) return

    const handleContextMenuCapture = (e: MouseEvent) => {
      // 如果白板发生了右键拖动，不弹菜单
      if (wasRightDragging()) {
        clearRightDragFlag()
        return
      }

      // 查找最近的 data-kanban-item，获取对应卡片名
      const itemEl = (e.target as HTMLElement).closest('[data-kanban-item]')
      if (!itemEl) return
      const cardName = itemEl.getAttribute('data-kanban-card-name')
      if (!cardName) return

      // 如果事件已经在卡片条目外层 div 的 onContextMenu 处理器中处理过（没有 stopImmediatePropagation），就不重复处理
      // 通过检查 e.defaultPrevented 判断
      if (e.defaultPrevented) return

      e.preventDefault()
      e.stopPropagation()

      // 以看板容器为参考计算偏移
      const kanbanElement = contentEl.closest('[data-card-type="kanban"]') as HTMLElement
      const containerRect = (kanbanElement || contentEl).getBoundingClientRect()

      const offsetX = (e.clientX - containerRect.left) / zoom
      const offsetY = (e.clientY - containerRect.top) / zoom
      setContextMenu({ x: offsetX + 10, y: offsetY + 10, cardName })
    }

    contentEl.addEventListener('contextmenu', handleContextMenuCapture, true)
    return () => contentEl.removeEventListener('contextmenu', handleContextMenuCapture, true)
  }, [zoom])

  // ============== 连线锚点 ==============
  const handleStartLink = useCallback((cardName: string, direction: AnchorDirection) => {
    useUIStore.getState().startCreatingLink(cardName, direction, boardPath)
  }, [boardPath])

  // ============== 渲染 ==============
  return (
    <>
      <div
        data-card-name={card.name}
        data-card-type="kanban"
        className={`
          absolute rounded-card overflow-hidden
          border-card border-solid border-card-border bg-cream-50
          select-none card-container group
          ${isSelected ? 'shadow-card-selected' : 'shadow-card'}
          ${isDragging ? 'opacity-60' : ''}
          ${!isSelected && !isDragging ? 'hover:shadow-card-hover' : ''}
          ${isDropTarget || isSidebarDragOver ? 'ring-2 ring-success-500 ring-offset-2 shadow-card-hover' : ''}
          ${isResizing ? 'select-none' : ''}
        `}
        style={{
          left: card.x,
          top: card.y,
          width: card.width,
          height: effectiveHeight,
          zIndex: isSelected ? 100 : 1,
        }}
        onClick={(e) => {
          e.stopPropagation()
          onSelect()
        }}
        onMouseDown={onDragStart}
        onContextMenu={(e) => handleContextMenu(e)}
        onMouseEnter={() => setIsHovered(true)}
        onMouseLeave={() => setIsHovered(false)}
      >
        {/* 标题栏 */}
        <CardHeader
          cardName={kanban?.title || card.name}
          cardType="kanban"
          displayMode="expanded"
          variant="kanban"
          startEditing={renamingTarget === 'kanban'}
          onEditingDone={() => setRenamingTarget(null)}
          onLabelChange={(newLabel) => {
            if (kanban) updateKanban(kanban.id, { title: newLabel })
          }}
          onCollapseAll={collapseAll}
          onExpandAll={expandAll}
          onDelete={handleDeleteKanban}
          className="shrink-0"
          style={{ height: HEADER_HEIGHT }}
        />

        {/* 看板内容区域 */}
        <div
          ref={contentRef}
          data-kanban-content
          className="overflow-y-auto p-2 space-y-1 min-h-[40px]"
          style={{ height: effectiveHeight - HEADER_HEIGHT }}
        >
          {kanban?.cardNames.map((cardName, index) => {
            const cardInfo = getCardInfo(cardName)
            const isCollapsed = cardInfo?.displayMode === 'compact'
            const isThisDragging = itemDragUI?.isDragging && itemDragUI.cardName === cardName
            const isHoverTarget = itemDragUI?.isDragging && itemDragUI.hoverIndex === index
            // 白板卡片拖入插入指示
            const isBoardDragInsertTarget = isDropTarget && boardDragInsertIndex === index
            // 侧边栏拖拽插入指示
            const isSidebarInsertTarget = isSidebarDragOver && sidebarInsertIndex === index

            return (
              <div key={cardName} data-kanban-item data-kanban-card-name={cardName}>
                {/* 拖拽插入指示器（看板内拖拽、白板卡片拖入 或 侧边栏拖拽） */}
                {(isHoverTarget || isBoardDragInsertTarget || isSidebarInsertTarget) && (
                  <div className="h-0.5 bg-primary-400 rounded mb-1" />
                )}
                <div
                  className={`
                    bg-cream-50 rounded-card-sm shadow-card hover:shadow-card-hover transition-shadow duration-200, transition-opacity duration-150
                    text-xs border border-ui-border group/item overflow-hidden
                    ${isThisDragging ? 'opacity-40' : ''}
                    ${itemDragUI?.isDragging ? 'cursor-grabbing' : 'cursor-grab'}
                  `}
                  onMouseDown={(e) => handleItemMouseDown(e, cardName, index)}
                  onContextMenu={(e) => handleContextMenu(e, cardName)}
                  onClick={(e) => e.stopPropagation()}
                >
                  {/* 标题行 */}
                  <CardHeader
                    cardName={cardName}
                    cardType={cardInfo?.type || 'text'}
                    displayMode={isCollapsed ? 'compact' : 'expanded'}
                    variant="kanban-item"
                    isCollapsed={isCollapsed}
                    startEditing={renamingTarget === cardName}
                    onEditingDone={() => setRenamingTarget(null)}
                    onLabelChange={(newLabel) => {
                      const ext = cardName.match(/\.[^.]+$/)?.[0] || ''
                      const newName = newLabel + ext
                      if (newName !== cardName) {
                        renameCard(cardName, newName, boardPath)
                      }
                    }}
                    onToggleDisplayMode={() => toggleItemCollapse(cardName)}
                  />

                  {/* 展开时：使用原版 CardContent 组件渲染内容 */}
                  {!isCollapsed && cardInfo && (
                    <div
                      className="px-1.5 pb-1.5 pt-0 border-t border-ui-border"
                      data-card-content
                      onMouseDown={(e) => e.stopPropagation()}
                      onClick={(e) => e.stopPropagation()}
                    >
                      {(cardInfo.type === 'text' || cardInfo.type === 'markdown' || cardInfo.type === 'image') ? (
                        <CardContent
                          card={{
                            ...cardInfo,
                            displayMode: 'expanded',
                          }}
                          filePath={`${boardPath}/${cardName}`}
                          kanbanMode
                        />
                      ) : (
                        <div className="max-h-[120px] overflow-y-auto">
                          <CardContent
                            card={{
                              ...cardInfo,
                              displayMode: 'expanded',
                            }}
                            filePath={`${boardPath}/${cardName}`}
                          />
                        </div>
                      )}
                    </div>
                  )}
                  {!isCollapsed && !cardInfo && (
                    <div className="px-2 pb-1.5 pt-0 text-[11px] text-cream-400 italic border-t border-ui-border">
                      未知卡片
                    </div>
                  )}
                </div>
              </div>
            )
          })}

          {/* 末尾插入指示器（看板内拖拽、白板卡片拖入 或 侧边栏拖拽） */}
          {((itemDragUI?.isDragging && itemDragUI.hoverIndex === (kanban?.cardNames.length ?? 0)) ||
            (isDropTarget && boardDragInsertIndex === (kanban?.cardNames.length ?? 0)) ||
            (isSidebarDragOver && sidebarInsertIndex === (kanban?.cardNames.length ?? 0))) && (
            <div className="h-0.5 bg-primary-400 rounded" />
          )}

          {(!kanban || kanban.cardNames.length === 0) && (
            <p className="text-center text-cream-400 text-xs py-2">
              拖入卡片
            </p>
          )}
        </div>

        {/* 调整大小手柄 */}
        {RESIZE_HANDLES.map(({ direction, style, className }) => (
          <div
            key={direction}
            className={`absolute z-10 w-3 h-3 ${className}`}
            style={style}
            onMouseDown={(e) => handleResizeStart(e, direction)}
          />
        ))}
      </div>

      {/* 连线锚点 — 放在卡片 div 外部 */}
      <LinkAnchor
        cardName={card.name}
        isSelected={isSelected}
        isHovered={isHovered}
        cardX={card.x}
        cardY={card.y}
        cardWidth={card.width}
        cardHeight={effectiveHeight}
        onStartLink={handleStartLink}
      />

      {/* 右键菜单 - absolute 定位 + scale 补偿，与 Card/index.tsx 一致 */}
      {contextMenu && (
        <div
          ref={menuRef}
          className="absolute z-[1100] bg-card-content shadow-dropdown rounded-card-sm py-1 min-w-[160px] border border-ui-border"
          style={{
            left: card.x + contextMenu.x,
            top: card.y + contextMenu.y,
            transform: `scale(${1/(sourceAccumulatedZoom || 1)})`,
            transformOrigin: 'top left',
          }}
          onClick={(e) => e.stopPropagation()}
        >
          {getContextMenuItems(contextMenu.cardName).map((item, idx) => (
            <button
              key={idx}
              className={`w-full px-3 py-1.5 text-left text-sm hover:bg-cream-100 flex items-center gap-2 transition-colors ${
                item.danger ? 'text-red-500 hover:bg-red-50' : 'text-cream-600'
              }`}
              onClick={item.action}
            >
              {item.label}
            </button>
          ))}
        </div>
      )}
    </>
  )
}
