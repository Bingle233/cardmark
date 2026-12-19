/**
 * Board - 白板容器组件（统一版）
 * 
 * 功能：
 * - 自由布局的卡片容器
 * - 视口缩放和平移（右键拖动、滚轮缩放）
 * - 卡片拖拽（按旧版模式：拖拽中只显示幽灵元素，释放时才更新位置）
 * - 跨容器拖拽（带坐标转换）
 * - 卡片调整大小
 * - 目标容器高亮
 * - 累积缩放计算
 * - 网格背景
 * - 连接线渲染
 * - 框选
 * - 操作提示显示
 * - 支持子白板渲染（通过 boardPath props）
 */

import { useState, useCallback, useEffect, useMemo, useRef } from 'react'
import { Board, Kanban, CardLink, AnchorDirection, HEADER_HEIGHT } from '@/types'
import { useBoardStore, useUIStore, useSettingsStore } from '@/stores'
import { loadBoard, saveBoardData } from '@/services'
import { normalizePath, updateKanbanOnBoard, addCardToKanbanOnBoard, removeCardFromKanbanOnBoard } from '@/utils'
import { RIGHT_DRAG_THRESHOLD, wasRightDragging, setRightDragFlag, clearRightDragFlag } from '@/utils/rightDragDetection'
import { useBoardViewport } from '@/hooks/useBoardViewport'
import { useBoardDrag } from '@/hooks/useBoardDrag'
import { useBoardSelection } from '@/hooks/useBoardSelection'
import { useLinkCreation } from '@/hooks/useLinkCreation'
import { useSidebarDrag } from '@/hooks/useSidebarDrag'
import Card from '@/components/Card'
import BoardCard from '@/components/Card/BoardCard'
import KanbanCard from '@/components/Card/KanbanCard'
import MiniMap from '@/components/Board/MiniMap'
import HoverPreviewWindow from '@/components/Board/HoverPreviewWindow'
import CardLinks from '@/components/Board/CardLinks'
import BoardToolbar from '@/components/Board/BoardToolbar'
import TargetContainerHighlight from '@/components/Board/TargetContainerHighlight'
import { DebugInfo, BoardDebugPanel } from '@/components/debug/DebugInfo'

/** 网格配置 */
const GRID_SIZE = 20

/** 最大嵌套深度 */
const MAX_DEPTH = 3

/** 白板容器组件 Props */
interface BoardContainerProps {
  /** 子白板路径（不传则使用 currentBoard 渲染根白板） */
  boardPath?: string
  /** 嵌套深度（默认 0，根白板） */
  depth?: number
  /** 容器固定高度（子白板需要） */
  height?: number
  /** 父白板的累计缩放（不含自身 zoom，根白板为 1） */
  parentAccumulatedZoom?: number
  /** 父白板的累计偏移（屏幕坐标，根白板为 { x: 0, y: 0 }） */
  parentAccumulatedOffset?: { x: number; y: number }
}

/** 白板容器组件 */
export default function BoardContainer({ boardPath, depth = 0, height, parentAccumulatedZoom = 1, parentAccumulatedOffset = { x: 0, y: 0 } }: BoardContainerProps) {
  const isEmbedded = !!boardPath
  
  // ========== 调试模式（从设置读取）==========
  const debugModeEnabled = useSettingsStore((state) => state.debugModeEnabled)
  
  // ========== 右键按下位置追踪（用于检测拖动距离）==========
  const rightMouseDownPos = useRef<{ x: number; y: number } | null>(null)
  
  // ========== 全局 Store ==========
  const currentBoardCards = useBoardStore((state) => state.currentBoard?.cards)
  const storeBoardPath = useBoardStore((state) => state.currentBoard?.path)
  const storeBoardViewport = useBoardStore((state) => state.currentBoard?.viewport)
  const updateCardPosition = useBoardStore((state) => state.updateCardPosition)
  const updateCardSize = useBoardStore((state) => state.updateCardSize)
  const updateCardDisplayMode = useBoardStore((state) => state.updateCardDisplayMode)
  // 只订阅当前子白板的版本号，其他白板变化不会触发本白板重载
  const boardVersion = useBoardStore((state) => {
    if (!boardPath) return 0
    return state.boardVersions[normalizePath(boardPath)] ?? 0
  })
  const { 
    selectedCard: storeSelectedCard, 
    setSelectedCard: storeSetSelectedCard, 
    selectedCards: storeSelectedCards, 
    clearCardSelection,
    hoverPreviews,
    setHoverPreview,
    removeHoverPreview,
    toggleHoverPreviewPinned,
  } = useUIStore()
  const {
    hoverPreviewPositionMode,
    hoverPreviewEnabled,
    hoverPreviewTriggerDelay,
    hoverPreviewCloseDelay,
    boardBackground,
  } = useSettingsStore()
  
  // ========== 子白板本地数据 ==========
  const [localBoard, setLocalBoard] = useState<Board | null>(null)
  // 子白板视口初始化标记（只初始化一次，避免拖拽卡片时 localBoard 变化导致视口重置）
  const viewportInitializedRef = useRef(false)
  const [isLoading, setIsLoading] = useState(isEmbedded)
  const [error, setError] = useState<string | null>(null)
  // 已成功加载的白板路径：同一白板的后台刷新不显示加载态，避免整块卡片被卸载重建
  const loadedBoardPathRef = useRef<string | null>(null)
  
  // 加载子白板数据
  useEffect(() => {
    if (!boardPath) return
    
    const path = boardPath
    let cancelled = false
    
    async function load() {
      // 首次加载/切换白板时显示加载态；同一白板的刷新静默进行
      if (loadedBoardPathRef.current !== path) {
        setIsLoading(true)
      }
      setError(null)
      try {
        const data = await loadBoard(path)
        if (!cancelled) {
          setLocalBoard(data)
          loadedBoardPathRef.current = path
          setIsLoading(false)
        }
      } catch (err) {
        if (!cancelled) {
          console.error('加载子白板失败:', err)
          setError('加载失败')
          setIsLoading(false)
        }
      }
    }
    
    load()
    return () => { cancelled = true }
  }, [boardPath, boardVersion])
  
  // ========== 统一白板数据源 ==========
  // 对于根白板，从分离的状态构建 currentBoard 对象
  // 注意：viewport 不应触发 currentBoard 重建（拖动时 viewport 变化频繁）
  
  const currentBoard = useMemo(() => {
    if (isEmbedded || !currentBoardCards) return null
    const result = {
      id: storeBoardPath || '',
      name: storeBoardPath?.split('/').pop() || '',
      path: storeBoardPath || '',
      cards: currentBoardCards,
      kanbans: [],
      viewport: storeBoardViewport || { x: 0, y: 0, zoom: 1 },
    } as Board
    
    return result
  }, [isEmbedded, currentBoardCards, storeBoardPath])
  
  const effectiveBoard = isEmbedded ? localBoard : currentBoard
  
  // ========== 子白板本地选中状态 ==========
  const [localSelectedCard, setLocalSelectedCard] = useState<string | null>(null)
  
  // 统一选中状态
  const selectedCard = isEmbedded ? localSelectedCard : storeSelectedCard
  const selectedCards = isEmbedded ? (localSelectedCard ? [localSelectedCard] : []) : storeSelectedCards
  const setSelectedCard = isEmbedded ? setLocalSelectedCard : storeSetSelectedCard
  
  // ========== Hooks ==========
  
  // 背景层 ref（用于平移时直接操作 DOM 同步背景位置）
  const backgroundRef = useRef<HTMLDivElement>(null)
  
  // 更新背景层样式的工具函数（根据视口参数计算 backgroundSize 和 backgroundPosition）
  const updateBackgroundStyle = useCallback((vp: { x: number; y: number; zoom: number }) => {
    const bgEl = backgroundRef.current
    if (!bgEl) return
    // 缩放低于 20% 时隐藏网格/点阵（太密集无参考价值）
    if (vp.zoom < 0.2 && boardBackground !== 'solid') {
      bgEl.style.opacity = '0'
    } else {
      bgEl.style.opacity = '1'
      const scaledSize = GRID_SIZE * vp.zoom
      bgEl.style.backgroundSize = `${scaledSize}px ${scaledSize}px`
      bgEl.style.backgroundPosition = `${vp.x}px ${vp.y}px`
    }
  }, [boardBackground])
  
  // 视口管理
  const {
    viewport,
    viewportRef,
    containerRef,
    handlePanStart,
    handlePanEnd,
    initializeViewport,
  } = useBoardViewport({ isEmbedded, boardDependency: effectiveBoard, boardPath, parentAccumulatedZoom, onViewportUpdate: updateBackgroundStyle })
  
  // 子白板加载完成后初始化视口（仅首次，避免拖拽卡片时 localBoard 变化重置视口）
  useEffect(() => {
    if (isEmbedded && localBoard?.viewport && !viewportInitializedRef.current) {
      initializeViewport(localBoard.viewport)
      viewportInitializedRef.current = true
    }
    // 切换到其他子白板时重置标记
    if (!localBoard) {
      viewportInitializedRef.current = false
    }
  }, [isEmbedded, localBoard, initializeViewport])
  
  // 卡片操作抽象（子白板本地 vs 根白板 store）
  const updateCardPositionLocal = useCallback((cardName: string, x: number, y: number, skipSave: boolean) => {
    setLocalBoard(prevBoard => {
      if (!prevBoard) return prevBoard
      const cards = prevBoard.cards.map(card =>
        card.name === cardName ? { ...card, x, y } : card
      )
      const newBoard = { ...prevBoard, cards }
      if (!skipSave) {
        saveBoardData(prevBoard.path, newBoard)
      }
      return newBoard
    })
  }, [])
  
  const updateCardSizeLocal = useCallback((cardName: string, width: number, height: number) => {
    setLocalBoard(prevBoard => {
      if (!prevBoard) return prevBoard
      const cards = prevBoard.cards.map(card =>
        card.name === cardName ? { ...card, width, height } : card
      )
      const newBoard = { ...prevBoard, cards }
      saveBoardData(prevBoard.path, newBoard)
      return newBoard
    })
  }, [])
  
  const updateCardDisplayModeLocal = useCallback((cardName: string, displayMode: 'compact' | 'expanded') => {
    setLocalBoard(prevBoard => {
      if (!prevBoard) return prevBoard
      const cards = prevBoard.cards.map(card =>
        card.name === cardName ? { ...card, displayMode } : card
      )
      const newBoard = { ...prevBoard, cards }
      saveBoardData(prevBoard.path, newBoard)
      return newBoard
    })
  }, [])
  
  /** 子白板内的看板操作：与根白板走同一套纯函数逻辑，但直接更新本地白板数据 */
  const updateKanbanLocal = useCallback((kanbanId: string, updatedKanban: Partial<Kanban>) => {
    setLocalBoard(prevBoard => {
      if (!prevBoard) return prevBoard
      const newBoard = updateKanbanOnBoard(prevBoard, kanbanId, updatedKanban)
      saveBoardData(prevBoard.path, newBoard)
      return newBoard
    })
  }, [])

  const addCardToKanbanLocal = useCallback((kanbanId: string, cardName: string, insertIndex?: number) => {
    setLocalBoard(prevBoard => {
      if (!prevBoard) return prevBoard
      const newBoard = addCardToKanbanOnBoard(prevBoard, kanbanId, cardName, insertIndex)
      if (!newBoard) return prevBoard
      saveBoardData(prevBoard.path, newBoard)
      return newBoard
    })
  }, [])

  const removeCardFromKanbanLocal = useCallback((kanbanId: string, cardName: string, dropPosition?: { x: number; y: number }) => {
    setLocalBoard(prevBoard => {
      if (!prevBoard) return prevBoard
      const newBoard = removeCardFromKanbanOnBoard(prevBoard, kanbanId, cardName, dropPosition)
      if (!newBoard) return prevBoard
      saveBoardData(prevBoard.path, newBoard)
      return newBoard
    })
  }, [])

  /** 在子白板的本地数据中创建连线 */
  const createLinkLocal = useCallback((
    fromCard: string,
    toCard: string,
    color?: string,
    style?: 'solid' | 'dashed',
    fromAnchor?: AnchorDirection,
    toAnchor?: AnchorDirection
  ) => {
    setLocalBoard(prevBoard => {
      if (!prevBoard) return prevBoard
      const newLink: CardLink = {
        id: `link-${Date.now()}`,
        fromCard,
        toCard,
        fromAnchor,
        toAnchor,
        color: color || '#3b82f6',
        style: style || 'solid',
      }
      const newBoard = { ...prevBoard, links: [...(prevBoard.links || []), newLink] }
      saveBoardData(prevBoard.path, newBoard)
      return newBoard
    })
  }, [])

  /** 在子白板的本地数据中删除连线 */
  const deleteLinkLocal = useCallback((linkId: string) => {
    setLocalBoard(prevBoard => {
      if (!prevBoard) return prevBoard
      const newBoard = { ...prevBoard, links: (prevBoard.links || []).filter(link => link.id !== linkId) }
      saveBoardData(prevBoard.path, newBoard)
      return newBoard
    })
  }, [])

  const doUpdateCardPosition = isEmbedded ? updateCardPositionLocal : updateCardPosition
  const doUpdateCardSize = isEmbedded ? updateCardSizeLocal : updateCardSize
  const doUpdateCardDisplayMode = isEmbedded ? updateCardDisplayModeLocal : updateCardDisplayMode
  
  // 计算源容器的累计缩放
  const sourceAccumulatedZoom = parentAccumulatedZoom * viewport.zoom
  
  // 计算源容器的累计偏移（屏幕坐标）
  // accumulatedOffset = 父白板的累计偏移 + 当前白板的视口偏移（乘以父白板的累计缩放）
  const accumulatedOffset = useMemo(() => ({
    x: parentAccumulatedOffset.x + viewport.x * parentAccumulatedZoom,
    y: parentAccumulatedOffset.y + viewport.y * parentAccumulatedZoom,
  }), [parentAccumulatedOffset, viewport.x, viewport.y, parentAccumulatedZoom])
  
  // 当前白板路径
  const effectiveBoardPath = useMemo(() => {
    return normalizePath(effectiveBoard?.path || '')
  }, [effectiveBoard])
  
  // ========== 容器尺寸追踪（用于可视区域计算）==========
  const [containerSize, setContainerSize] = useState({ width: 1920, height: 1080 })

  useEffect(() => {
    const updateSize = () => {
      if (containerRef.current) {
        setContainerSize({
          width: containerRef.current.clientWidth,
          height: containerRef.current.clientHeight,
        })
      }
    }

    updateSize()

    const observer = new ResizeObserver(updateSize)
    if (containerRef.current) {
      observer.observe(containerRef.current)
    }

    return () => observer.disconnect()
  }, [])

  // ========== 可视区域渲染：只渲染可见卡片 ==========
  const VISIBLE_BUFFER = 200  // 缓冲区大小（像素）

  const visibleCards = useMemo(() => {
    if (!effectiveBoard) return []

    const cards = effectiveBoard.cards.filter(c => !c.kanbanId)

    // 计算视口在白板上逻辑坐标中的可见区域
    const viewLeft = -viewport.x / viewport.zoom
    const viewTop = -viewport.y / viewport.zoom
    const viewRight = viewLeft + containerSize.width / viewport.zoom
    const viewBottom = viewTop + containerSize.height / viewport.zoom

    // 增加缓冲区域
    const buffer = VISIBLE_BUFFER / viewport.zoom

    return cards.filter(card => {
      const cardLeft = card.x
      const cardTop = card.y
      const cardRight = card.x + card.width
      const cardBottom = card.y + (card.displayMode === 'compact' ? 36 : card.height)

      // 判断卡片是否与视口+缓冲区相交
      return (
        cardRight > viewLeft - buffer &&
        cardLeft < viewRight + buffer &&
        cardBottom > viewTop - buffer &&
        cardTop < viewBottom + buffer
      )
    })
  }, [effectiveBoard, viewport.x, viewport.y, viewport.zoom, containerSize])

  // 从 uiStore 获取看板高亮状态（跨容器拖拽时使用）
  const targetKanbanId = useUIStore((s) => s.targetKanbanId)
  const kanbanInsertIndex = useUIStore((s) => s.kanbanInsertIndex)
  
  // 卡片拖拽
  const {
    dragState,
    isDragging,
    targetContainerId,
    handleCardDragStart,
    startExternalDrag,
  } = useBoardDrag({
    isEmbedded,
    effectiveBoard,
    currentBoardPath: effectiveBoardPath,
    viewportRef,
    containerRef,
    sourceAccumulatedZoom,
    setSelectedCard,
    doUpdateCardPosition,
    addCardToKanban: isEmbedded ? addCardToKanbanLocal : undefined,
    removeCardFromKanban: isEmbedded ? removeCardFromKanbanLocal : undefined,
    selectedCards,
  })
  
  // 框选与批量操作
  const {
    isSelecting,
    selectionRectStyle,
    handleSelectionStart,
    handleSelectionMove,
    handleSelectionEnd,
    handleBatchDelete,
  } = useBoardSelection({
    isEmbedded,
    effectiveBoard,
    viewportRef,
    containerRef,
    setSelectedCard,
    boardPath,
    setLocalBoard,
  })
  
  // 连线创建：根白板和嵌入子白板都处理，但只响应由本白板发起的连线
  useLinkCreation({
    containerRef,
    boardPath: effectiveBoardPath,
    board: effectiveBoard,
    viewportRef,
    parentAccumulatedZoom,
    createLink: isEmbedded ? createLinkLocal : undefined,
  })
  
  // 侧边栏拖拽（仅根白板需要，避免嵌套白板重复创建幽灵元素）
  const {
    isDragging: isSidebarDragging,
  } = useSidebarDrag({
    startExternalDrag,
    sourceAccumulatedZoom,
    enabled: !isEmbedded,
  })
  
  // ========== 右键批量操作菜单（仅根白板）==========
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number } | null>(null)
  
  const handleContextMenu = useCallback((e: React.MouseEvent) => {
    e.preventDefault()
    if (isEmbedded) return
    
    // 清理右键位置记录
    rightMouseDownPos.current = null
    
    // 如果发生了右键拖动，不弹菜单
    if (wasRightDragging()) {
      clearRightDragFlag()
      return
    }
    
    // 单击：显示批量操作菜单
    if (selectedCards.length > 0) {
      setContextMenu({ x: e.clientX, y: e.clientY })
    }
  }, [isEmbedded, selectedCards])
  
  const handleContextMenuClose = useCallback(() => {
    setContextMenu(null)
  }, [])
  
  // ========== 紧凑卡片 hover 预览（仅根白板）==========
  // 创建预览的定时器（单例，同一时刻只会有一个卡片在等待创建）
  const hoverCreateTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  // 当前创建定时器对应的卡片名（用于 handleCardHoverEnd 时判断是否该清除）
  const hoverCreatePendingCardRef = useRef<string | null>(null)
  // 每个卡片独立的关闭定时器（避免新卡片 hover 时取消其他卡片的关闭倒计时）
  const hoverCloseTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map())

  const handleCardHoverStart = useCallback((cardName: string, e: React.MouseEvent) => {
    if (isEmbedded) return
    if (!hoverPreviewEnabled) return
    const card = effectiveBoard?.cards.find(c => c.name === cardName)
    if (!card || card.displayMode !== 'compact') return
    if (card.type === 'board' || card.type === 'kanban') return

    // 清除之前的创建定时器
    if (hoverCreateTimerRef.current) {
      clearTimeout(hoverCreateTimerRef.current)
      hoverCreatePendingCardRef.current = null
    }

    // 清除该卡片的关闭定时器（用户可能又 hover 回来了）
    const existingCloseTimer = hoverCloseTimersRef.current.get(cardName)
    if (existingCloseTimer) {
      clearTimeout(existingCloseTimer)
      hoverCloseTimersRef.current.delete(cardName)
    }

    let position: { x: number; y: number }

    if (hoverPreviewPositionMode === 'fixed-screen') {
      position = {
        x: e.clientX + 20,
        y: e.clientY + 20
      }
    } else {
      const cardElement = document.querySelector(`[data-card-name="${cardName}"]`) as HTMLElement | null
      if (!cardElement) return
      const cardRect = cardElement.getBoundingClientRect()

      const offsetX = (e.clientX - cardRect.left) / viewport.zoom + 20
      const offsetY = (e.clientY - cardRect.top) / viewport.zoom + 20

      position = {
        x: card.x + offsetX,
        y: card.y + offsetY
      }
    }

    // 记录当前正在等待创建的卡片
    hoverCreatePendingCardRef.current = cardName
    hoverCreateTimerRef.current = setTimeout(() => {
      hoverCreatePendingCardRef.current = null
      if (!hoverPreviews[cardName]) {
        setHoverPreview(cardName, position)
      }
    }, hoverPreviewTriggerDelay)
  }, [isEmbedded, effectiveBoard, viewport.zoom, setHoverPreview, hoverPreviewPositionMode, hoverPreviewEnabled, hoverPreviews, hoverPreviewTriggerDelay])

  const handleCardHoverEnd = useCallback((cardName: string) => {
    // 只清除该卡片自己的创建定时器（避免误伤其他卡片）
    if (hoverCreateTimerRef.current && hoverCreatePendingCardRef.current === cardName) {
      clearTimeout(hoverCreateTimerRef.current)
      hoverCreateTimerRef.current = null
      hoverCreatePendingCardRef.current = null
    }
    // 非固定状态下延迟关闭，给用户时间移入预览窗口
    const preview = hoverPreviews[cardName]
    if (preview && !preview.pinned) {
      // 先清除该卡片已有的关闭定时器，避免重复设置
      const existingTimer = hoverCloseTimersRef.current.get(cardName)
      if (existingTimer) {
        clearTimeout(existingTimer)
      }
      const timer = setTimeout(() => {
        removeHoverPreview(cardName)
        hoverCloseTimersRef.current.delete(cardName)
      }, hoverPreviewCloseDelay)
      hoverCloseTimersRef.current.set(cardName, timer)
    }
  }, [hoverPreviews, removeHoverPreview, hoverPreviewCloseDelay])

  // ========== 卡片尺寸调整 ==========
  const handleCardSizeChange = useCallback((cardName: string, width: number, height: number) => {
    doUpdateCardSize(cardName, width, height)
  }, [doUpdateCardSize])

  // ========== 卡片展开/折叠 ==========
  const handleCardDisplayModeChange = useCallback((cardName: string, displayMode: 'compact' | 'expanded') => {
    doUpdateCardDisplayMode(cardName, displayMode)
    // 卡片展开时，自动关闭该卡片的悬浮预览窗口（固定状态下保留）
    if (displayMode === 'expanded' && hoverPreviews[cardName] && !hoverPreviews[cardName].pinned) {
      removeHoverPreview(cardName)
      // 同时清除该卡片的关闭定时器
      const closeTimer = hoverCloseTimersRef.current.get(cardName)
      if (closeTimer) {
        clearTimeout(closeTimer)
        hoverCloseTimersRef.current.delete(cardName)
      }
    }
  }, [doUpdateCardDisplayMode, hoverPreviews, removeHoverPreview])
  
  // ========== 统一视口事件处理 ==========
  const handleViewportMouseDown = useCallback((e: React.MouseEvent) => {
    // 右键：记录按下位置 + 平移
    if (e.button === 2) {
      rightMouseDownPos.current = { x: e.clientX, y: e.clientY }
      clearRightDragFlag()
      handlePanStart(e)
    }
    // 左键：框选
    if (e.button === 0) {
      handleSelectionStart(e)
    }
  }, [handlePanStart, handleSelectionStart])
  
  const handleViewportMouseMove = useCallback((e: React.MouseEvent) => {
    // 检测右键拖动（超过阈值则标记）
    if (rightMouseDownPos.current) {
      const dx = e.clientX - rightMouseDownPos.current.x
      const dy = e.clientY - rightMouseDownPos.current.y
      if (Math.sqrt(dx * dx + dy * dy) > RIGHT_DRAG_THRESHOLD) {
        setRightDragFlag()
      }
    }
    // 平移已由原生事件接管，此处不再调用 handlePanMove
    handleSelectionMove(e)
  }, [handleSelectionMove])
  
  const handleViewportMouseUp = useCallback(() => {
    // 不清空 rightMouseDownPos，留给 contextmenu 处理后清理
    handlePanEnd()
    handleSelectionEnd()
  }, [handlePanEnd, handleSelectionEnd])
  
  // ========== 加载状态（子白板） ==========
  if (isEmbedded && isLoading) {
    return (
      <div 
        className="w-full h-full flex items-center justify-center bg-cream-50"
        style={{ height: height ? height - HEADER_HEIGHT : undefined }}
      >
        <div className="flex items-center gap-2 text-cream-400">
          <div className="w-4 h-4 border-2 border-cream-300 border-t-cream-500 rounded-full animate-spin" />
          <span className="text-sm">加载中...</span>
        </div>
      </div>
    )
  }
  
  // ========== 错误状态（子白板） ==========
  if (isEmbedded && (error || !localBoard)) {
    return (
      <div 
        className="w-full h-full flex items-center justify-center bg-cream-50"
        style={{ height: height ? height - HEADER_HEIGHT : undefined }}
      >
        <span className="text-sm text-cream-400">{error || '无法加载白板'}</span>
      </div>
    )
  }
  
  // ========== 深度限制 ==========
  if (isEmbedded && depth >= MAX_DEPTH) {
    return (
      <div 
        className="w-full h-full flex items-center justify-center bg-cream-50"
        style={{ height: height ? height - HEADER_HEIGHT : undefined }}
      >
        <span className="text-sm text-cream-400">嵌套深度已达上限</span>
      </div>
    )
  }
  
  // ========== 空状态渲染（根白板未选择） ==========
  if (!effectiveBoard) {
    return (
      <div className="flex-1 flex items-center justify-center bg-cream-100">
        <p className="text-cream-500">请选择一个白板</p>
      </div>
    )
  }
  
  // 视口变换样式
  const transformStyle: React.CSSProperties = {
    transform: `translate(${viewport.x}px, ${viewport.y}px) scale(${viewport.zoom})`,
    transformOrigin: '0 0',
  }
  
  // 计算背景层的缩放间距和偏移（在变换容器外部渲染，避免缩放导致点阵/网格线消失）
  const scaledGridSize = GRID_SIZE * viewport.zoom
  
  // 计算 boardPath 给 Card/BoardCard
  const boardPathForCards = effectiveBoard.path
  
  return (
    <>
      <div
        ref={containerRef}
        data-container-id={normalizePath(effectiveBoard.path)}
        data-viewport-x={viewport.x}
        data-viewport-y={viewport.y}
        data-viewport-zoom={viewport.zoom}
        className={isEmbedded 
          ? 'w-full relative overflow-hidden bg-cream-50' 
          : 'flex-1 relative overflow-hidden bg-cream-50'
        }
        style={isEmbedded && height ? { height: height - HEADER_HEIGHT } : undefined}
        onMouseDown={handleViewportMouseDown}
        onMouseMove={handleViewportMouseMove}
        onMouseUp={handleViewportMouseUp}
        onMouseLeave={handleViewportMouseUp}
        onContextMenu={handleContextMenu}
      >
        {/* 白板背景层 — 在变换容器外部渲染，避免缩放导致点阵/网格线消失 */}
        <div
          ref={backgroundRef}
          data-background-layer
          className="absolute inset-0 pointer-events-none transition-opacity duration-200"
          style={
            boardBackground === 'dot'
              ? {
                  backgroundImage: `radial-gradient(circle, var(--board-dot) 1px, transparent 1px)`,
                  backgroundSize: `${scaledGridSize}px ${scaledGridSize}px`,
                  backgroundPosition: `${viewport.x}px ${viewport.y}px`,
                  opacity: viewport.zoom < 0.2 ? 0 : 1,
                }
              : boardBackground === 'solid'
              ? {
                  backgroundColor: 'var(--board-bg)',
                }
              : {
                  backgroundImage: `
                    linear-gradient(to right, var(--board-grid-line) 1px, transparent 1px),
                    linear-gradient(to bottom, var(--board-grid-line) 1px, transparent 1px)
                  `,
                  backgroundSize: `${scaledGridSize}px ${scaledGridSize}px`,
                  backgroundPosition: `${viewport.x}px ${viewport.y}px`,
                  opacity: viewport.zoom < 0.2 ? 0 : 1,
                }
          }
        />

        {/* 白板画布 */}
        <div data-content-area style={transformStyle}>

          {/* 连接线层 — 根白板和嵌入子白板都渲染 */}
          <CardLinks
            cards={effectiveBoard.cards.filter(c => !c.kanbanId)}
            links={isEmbedded ? (effectiveBoard.links || []) : undefined}
            boardPath={effectiveBoardPath}
            accumulatedZoom={sourceAccumulatedZoom}
            onDeleteLink={isEmbedded ? deleteLinkLocal : undefined}
          />
          
          {/* 卡片 — 只渲染可见区域内的卡片 */}
          {visibleCards.map(card => {
            const isSelected = selectedCard === card.name || selectedCards.includes(card.name)
            const isThisDragging = dragState?.draggedId === card.name && isDragging
            const cardBoardPath = card.type === 'board' ? normalizePath(`${effectiveBoard.path}/${card.name}`) : ''
            const isDropTarget = targetContainerId === cardBoardPath
            
            if (card.type === 'board') {
              return (
                <div
                  key={card.name}
                  onMouseEnter={(e) => handleCardHoverStart(card.name, e)}
                  onMouseLeave={() => handleCardHoverEnd(card.name)}
                >
                  <BoardCard
                    card={card}
                    isSelected={isSelected}
                    isDragging={isThisDragging}
                    isDropTarget={isDropTarget}
                    depth={depth}
                    boardPath={boardPathForCards}
                    currentZoom={viewport.zoom}
                    currentAccumulatedZoom={sourceAccumulatedZoom}
                    currentAccumulatedOffset={accumulatedOffset}
                    onSelect={() => setSelectedCard(card.name)}
                    onDragStart={(e) => handleCardDragStart(card, e)}
                    onSizeChange={(w, h) => handleCardSizeChange(card.name, w, h)}
                    onToggleDisplayMode={() => handleCardDisplayModeChange(card.name, card.displayMode === 'compact' ? 'expanded' : 'compact')}
                  />
                </div>
              )
            }
            
            if (card.type === 'kanban') {
              return (
                <div
                  key={card.name}
                  onMouseEnter={(e) => handleCardHoverStart(card.name, e)}
                  onMouseLeave={() => handleCardHoverEnd(card.name)}
                >
                  <KanbanCard
                    card={card}
                    isSelected={isSelected}
                    isDragging={isThisDragging}
                    boardPath={boardPathForCards}
                    onSelect={() => setSelectedCard(card.name)}
                    onDragStart={(e) => handleCardDragStart(card, e)}
                    onSizeChange={(w, h) => handleCardSizeChange(card.name, w, h)}
                    isDropTarget={targetKanbanId === card.name}
                    zoom={viewport.zoom}
                    boardDragInsertIndex={targetKanbanId === card.name ? kanbanInsertIndex : null}
                    sidebarInsertIndex={targetKanbanId === card.name ? kanbanInsertIndex : null}
                    isSidebarDragOver={isSidebarDragging && targetKanbanId === card.name}
                    startExternalDrag={startExternalDrag}
                    sourceAccumulatedZoom={sourceAccumulatedZoom}
                    boardData={isEmbedded ? effectiveBoard : undefined}
                    onUpdateKanban={isEmbedded ? updateKanbanLocal : undefined}
                    onUpdateCardDisplayMode={doUpdateCardDisplayMode}
                    onRemoveCardFromKanban={isEmbedded ? removeCardFromKanbanLocal : undefined}
                    onUpdateCardPosition={doUpdateCardPosition}
                  />
                </div>
              )
            }
            
            return (
              <div
                key={card.name}
                onMouseEnter={(e) => handleCardHoverStart(card.name, e)}
                onMouseLeave={() => handleCardHoverEnd(card.name)}
              >
                <Card
                  card={card}
                  isSelected={isSelected}
                  isDragging={isThisDragging}
                  boardPath={boardPathForCards}
                  zoom={viewport.zoom}
                  accumulatedZoom={sourceAccumulatedZoom}
                  onSelect={() => setSelectedCard(card.name)}
                  onDragStart={(e) => handleCardDragStart(card, e)}
                  onSizeChange={(w, h) => handleCardSizeChange(card.name, w, h)}
                  onToggleDisplayMode={() => handleCardDisplayModeChange(card.name, card.displayMode === 'compact' ? 'expanded' : 'compact')}
                />
              </div>
            )
          })}
          
          {/* 调试信息 - 每张卡片旁边显示（仅根白板） */}
          {debugModeEnabled && !isEmbedded && visibleCards.map(card => (
            <DebugInfo
              key={`debug-${card.name}`}
              card={card}
              currentBoardPath={effectiveBoard.path}
            />
          ))}
          
          {/* 框选矩形（仅根白板） */}
          {isSelecting && selectionRectStyle && (
            <div
              className="absolute border-2 border-primary-500 pointer-events-none"
              style={{ ...selectionRectStyle, backgroundColor: 'var(--selection-bg)' } as React.CSSProperties}
            />
          )}
          
          {/* 紧凑卡片悬浮预览（支持多窗口） */}
          {!isEmbedded && Object.entries(hoverPreviews).map(([cardName, preview]) => {
            const previewCardData = effectiveBoard.cards.find(c => c.name === cardName)
            if (!previewCardData) return null
            return (
              <HoverPreviewWindow
                key={cardName}
                cardData={previewCardData}
                position={preview.position}
                pinned={preview.pinned}
                zoom={viewport.zoom}
                boardPath={effectiveBoard.path}
                positionMode={hoverPreviewPositionMode}
                onClose={() => removeHoverPreview(cardName)}
                onPinToggle={() => toggleHoverPreviewPinned(cardName)}
                onMouseEnter={() => {
                  // 鼠标进入窗口时清除该卡片的关闭定时器（阻止自动隐藏）
                  const closeTimer = hoverCloseTimersRef.current.get(cardName)
                  if (closeTimer) {
                    clearTimeout(closeTimer)
                    hoverCloseTimersRef.current.delete(cardName)
                  }
                }}
                onMouseLeave={() => handleCardHoverEnd(cardName)}
              />
            )
          })}
        </div>
        
        {/* 目标容器高亮 */}
        {targetContainerId && targetContainerId !== normalizePath(effectiveBoard.path) && (
          <TargetContainerHighlight containerId={targetContainerId} />
        )}
        
        {/* 右下角区域：缩放比例 + 小地图 */}
        {!isEmbedded && (
          <div className="absolute bottom-4 right-4 flex items-end gap-2">
            <div className="bg-card-content rounded-card shadow-card px-3 py-1.5 text-sm text-cream-600 flex items-center h-8">
              {Math.round(viewport.zoom * 100)}%
            </div>
            <MiniMap containerRef={containerRef} />
          </div>
        )}
        
        {/* 嵌入白板缩放指示器 */}
        {isEmbedded && (
          <div className="absolute bottom-2 right-2 bg-card-content/80 rounded-card shadow-card px-2 py-0.5 text-xs text-cream-500">
            {Math.round(viewport.zoom * 100)}%
          </div>
        )}
        
        {/* 白板工具栏（仅根白板） */}
        {!isEmbedded && <BoardToolbar />}
        
        {/* 选中卡片数量指示器（仅根白板） */}
        {!isEmbedded && selectedCards.length > 0 && (
          <div className="absolute bottom-4 left-4 bg-primary-500 text-white rounded-card shadow-card px-3 py-1 text-sm">
            已选中 {selectedCards.length} 个卡片
          </div>
        )}
        
        {/* 空状态提示 */}
        {effectiveBoard.cards.filter(c => !c.kanbanId).length === 0 && (
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
            <div className={isEmbedded ? 'text-cream-400 text-xs' : 'text-cream-400 text-sm'}>
              {isEmbedded ? '空白板' : '拖拽文件到此处或创建新卡片'}
            </div>
          </div>
        )}
        
        {/* 底部操作提示（仅根白板） */}
        {!isEmbedded && (
          <div className="absolute bottom-2 left-1/2 transform -translate-x-1/2 flex items-center gap-3 text-xs text-cream-400 bg-cream-50/80 backdrop-blur-sm px-3 py-1.5 rounded-card shadow-card pointer-events-none whitespace-nowrap">
            <span>右键拖动平移</span>
            <span className="text-cream-300">|</span>
            <span>滚轮缩放</span>
          </div>
        )}
        
        {/* 白板调试面板（仅根白板） */}
        {debugModeEnabled && !isEmbedded && (
          <BoardDebugPanel boardPath={effectiveBoard.path} viewport={viewport} />
        )}
      </div>
      
      {/* 右键批量操作菜单（仅根白板） */}
      {!isEmbedded && contextMenu && selectedCards.length > 0 && (
        <div
          className="fixed inset-0 z-[9998]"
          onClick={handleContextMenuClose}
        >
          <div
            className="fixed bg-card-content rounded-card shadow-dropdown border border-ui-border py-1 min-w-[180px] z-[9999]"
            style={{ left: contextMenu.x, top: contextMenu.y }}
            onClick={(e) => e.stopPropagation()}
          >
            <button
              className="w-full px-3 py-1.5 text-left text-sm text-danger-500 hover:bg-danger-50 flex items-center gap-2 transition-colors"
              onClick={async () => {
                await handleBatchDelete()
                handleContextMenuClose()
              }}
            >
              <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="3 6 5 6 21 6" /><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" /></svg>
              <span>删除 {selectedCards.length} 个选中卡片</span>
            </button>
            <button
              className="w-full px-3 py-1.5 text-left text-sm text-cream-600 hover:bg-cream-100 flex items-center gap-2 transition-colors"
              onClick={() => {
                clearCardSelection()
                handleContextMenuClose()
              }}
            >
              <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" /><path d="M3 3v5h5" /></svg>
              <span>取消选中</span>
            </button>
          </div>
        </div>
      )}
    </>
  )
}
