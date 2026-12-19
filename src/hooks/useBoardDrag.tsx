/**
 * useBoardDrag - 白板卡片拖拽 Hook（性能优化版）
 * 
 * 优化点：
 * - 幽灵元素通过 DOM 直操更新位置（零 React 开销）
 * - 高频变化的坐标存 ref，低频 hover 状态才用 useState
 * - 合并 elementsFromPoint 为单次调用（3次 → 1次）
 * - requestAnimationFrame 节流（确保每帧最多一次完整计算）
 */

import { useState, useRef, useCallback, useEffect } from 'react'
import { Board, CardLayout } from '@/types'
import { useBoardStore, useUIStore } from '@/stores'
import { loadBoard, saveBoardDataImmediate, moveFile } from '@/services'
import { 
  findKanbanAtPosition,
  findAllTargetsAtPosition,
  calculateKanbanInsertIndex,
  calculateGhostSize,
  calculateCrossContainerDropPosition,
  calculateGhostPosition,
  getCardDisplayName,
  DEFAULT_CARD_SIZE,
  normalizePath,
} from '@/utils'
import { useDragGhost } from './useDragGhost'

/** 拖拽阈值（像素） */
const DRAG_THRESHOLD = 5

/** 拖拽状态 */
export interface DragState {
  draggedId: string
  sourceContainerId: string
  sourceViewport: { x: number; y: number; zoom: number }
  sourceZoom: number
  startX: number
  startY: number
  offsetX: number
  offsetY: number
  screenWidth: number
  screenHeight: number
  logicalWidth: number
  logicalHeight: number
  label: string
  displayMode: 'compact' | 'expanded'
  cardType: 'text' | 'markdown' | 'image' | 'board' | 'kanban'
  targetZoom: number
  targetContainerId: string | null
  /** 多卡片拖拽：所有选中卡片的初始位置 */
  multiDragInitialPositions?: Array<{ name: string; x: number; y: number }>
  /** 多卡片拖拽：初始鼠标逻辑坐标 */
  initialLogicalX?: number
  initialLogicalY?: number
  /** 外部来源标记：侧边栏文件拖拽 */
  isFromSidebar?: {
    fileName: string
    fileType: 'text' | 'markdown' | 'image'
    filePath: string
  }
  /** 外部来源标记：看板卡片拖出（值为看板ID） */
  isFromKanban?: string
}

/** 外部拖拽注入参数 */
export interface ExternalDragParams {
  /** 拖拽标识（卡片名/文件名） */
  draggedId: string
  /** 幽灵元素显示标签 */
  label: string
  /** 卡片类型 */
  cardType: 'text' | 'markdown' | 'image' | 'board' | 'kanban'
  /** 显示模式 */
  displayMode: 'compact' | 'expanded'
  /** 卡片逻辑宽度 */
  logicalWidth: number
  /** 卡片逻辑高度 */
  logicalHeight: number
  /** 源容器ID（侧边栏为空字符串） */
  sourceContainerId: string
  /** 当前鼠标X */
  mouseX: number
  /** 当前鼠标Y */
  mouseY: number
  /** 偏移X（幽灵元素中鼠标点击位置的偏移） */
  offsetX: number
  /** 偏移Y */
  offsetY: number
  /** 屏幕宽度（幽灵元素初始宽度） */
  screenWidth: number
  /** 屏幕高度 */
  screenHeight: number
  /** 侧边栏来源信息（可选） */
  isFromSidebar?: {
    fileName: string
    fileType: 'text' | 'markdown' | 'image'
    filePath: string
  }
  /** 看板来源信息（值为看板ID，可选） */
  isFromKanban?: string
}

/** 待确认拖拽状态 */
interface PendingDrag {
  draggedId: string
  startX: number
  startY: number
  offsetX: number
  offsetY: number
  screenWidth: number
  screenHeight: number
  logicalWidth: number
  logicalHeight: number
  label: string
  displayMode: 'compact' | 'expanded'
  cardType: 'text' | 'markdown' | 'image' | 'board' | 'kanban'
}

interface UseBoardDragOptions {
  /** 是否为嵌入的子白板 */
  isEmbedded: boolean
  /** 当前白板数据 */
  effectiveBoard: Board | null
  /** 当前白板路径（规范化） */
  currentBoardPath: string
  /** 视口 ref */
  viewportRef: React.MutableRefObject<{ x: number; y: number; zoom: number }>
  /** 容器 ref */
  containerRef: React.RefObject<HTMLDivElement | null>
  /** 源容器累计缩放 */
  sourceAccumulatedZoom: number
  /** 选中卡片回调 */
  setSelectedCard: (name: string) => void
  /** 更新卡片位置方法 */
  doUpdateCardPosition: (cardName: string, x: number, y: number, skipSave: boolean) => void
  /** 将卡片加入当前白板的看板（嵌入子白板传入本地实现，根白板默认使用 store 操作） */
  addCardToKanban?: (kanbanId: string, cardName: string, insertIndex?: number) => void
  /** 从当前白板的看板移出卡片（嵌入子白板传入本地实现，根白板默认使用 store 操作） */
  removeCardFromKanban?: (kanbanId: string, cardName: string, dropPosition?: { x: number; y: number }) => void
  /** 当前选中的卡片列表（用于多卡片拖拽） */
  selectedCards: string[]
}

export function useBoardDrag({
  isEmbedded,
  effectiveBoard,
  currentBoardPath,
  viewportRef,
  containerRef,
  sourceAccumulatedZoom,
  setSelectedCard,
  doUpdateCardPosition,
  addCardToKanban: addCardToKanbanOverride,
  removeCardFromKanban: removeCardFromKanbanOverride,
  selectedCards,
}: UseBoardDragOptions): {
  dragState: DragState | null
  isDragging: boolean
  targetContainerId: string | null
  targetKanbanId: string | null
  kanbanInsertIndex: number | null
  targetSidebarBoard: string | null
  targetSidebarRoot: string | null  // 侧边栏根目录（工作区）
  ghostElement: null  // 不再渲染 React 幽灵元素
  handleCardDragStart: (card: CardLayout, e: React.MouseEvent) => void
  /** 外部拖拽注入方法（供侧边栏/看板拖出使用） */
  startExternalDrag: (params: ExternalDragParams) => void
} {
  const {
    moveCardToContainer,
    addCardToKanban: storeAddCardToKanban,
    removeCardFromKanban: storeRemoveCardFromKanban,
  } = useBoardStore()

  // 嵌入子白板的看板操作由其本地数据实现；根白板直接使用 store 操作
  const addCardToKanban = addCardToKanbanOverride ?? storeAddCardToKanban
  const removeCardFromKanban = removeCardFromKanbanOverride ?? storeRemoveCardFromKanban
  
  // 从 uiStore 获取看板高亮全局状态
  const targetKanbanId = useUIStore((s) => s.targetKanbanId)
  const setTargetKanbanId = useUIStore((s) => s.setTargetKanbanId)
  const kanbanInsertIndex = useUIStore((s) => s.kanbanInsertIndex)
  const setKanbanInsertIndex = useUIStore((s) => s.setKanbanInsertIndex)
  
  // 低频状态：只在值实际变化时才 setState
  const [dragState, setDragState] = useState<DragState | null>(null)
  const [isDragging, setIsDragging] = useState(false)
  const [targetContainerId, setTargetContainerId] = useState<string | null>(null)
  const [targetSidebarBoard, setTargetSidebarBoard] = useState<string | null>(null)
  const [targetSidebarRoot, setTargetSidebarRoot] = useState<string | null>(null)
  
  // 高频状态：ref 存储，不触发 React 渲染
  const dragStateRef = useRef<DragState | null>(null)
  const pendingDragRef = useRef<PendingDrag | null>(null)
  
  // 上一次 hover 状态值，用于比较是否实际变化
  const prevTargetContainerIdRef = useRef<string | null>(null)
  const prevTargetKanbanIdRef = useRef<string | null>(null)
  const prevKanbanInsertIndexRef = useRef<number | null>(null)
  const prevTargetSidebarBoardRef = useRef<string | null>(null)
  const prevTargetSidebarRootRef = useRef<string | null>(null)
  
  // rAF 节流
  const rafIdRef = useRef<number>(0)
  const lastMouseEventRef = useRef<MouseEvent | null>(null)
  
  // 幽灵元素 DOM 直操
  const { createGhost, updateGhostPosition, updateGhostSize, removeGhost } = useDragGhost()
  
  // 上一次幽灵尺寸信息（用于检测是否需要更新）
  const prevGhostSizeRef = useRef<{ width: number; height: number; borderRadius: number } | null>(null)

  // ========== 卡片拖拽开始 ==========
  const handleCardDragStart = useCallback((card: CardLayout, e: React.MouseEvent) => {
    if (e.button !== 0) return
    
    // 连线创建模式下不启动拖拽
    if (useUIStore.getState().isCreatingLink) return
    
    const target = e.target as HTMLElement
    if (target.closest('button, input, [contenteditable]')) return
    
    e.preventDefault()
    e.stopPropagation()
    setSelectedCard(card.name)
    
    const cardElement = (e.currentTarget as HTMLElement).closest('[data-card-name]') as HTMLElement
    if (!cardElement) return
    
    const cardRect = cardElement.getBoundingClientRect()
    const cardType = card.type
    
    pendingDragRef.current = {
      draggedId: card.name,
      startX: e.clientX,
      startY: e.clientY,
      offsetX: e.clientX - cardRect.left,
      offsetY: e.clientY - cardRect.top,
      screenWidth: cardRect.width,
      screenHeight: cardRect.height,
      logicalWidth: card.displayMode === 'compact' ? DEFAULT_CARD_SIZE.compact.width : card.width,
      logicalHeight: card.displayMode === 'compact' ? DEFAULT_CARD_SIZE.compact.height : card.height,
      label: card.annotation?.label || getCardDisplayName(card),
      displayMode: card.displayMode,
      cardType,
    }
  }, [setSelectedCard])
  
  // ========== 外部拖拽注入（侧边栏/看板拖出使用） ==========
  const startExternalDrag = useCallback((params: ExternalDragParams) => {
    // 如果已经在拖拽中，忽略
    if (dragStateRef.current) return
    
    // 检测鼠标是否仍在侧边栏内
    const elementsAtPoint = document.elementsFromPoint(params.mouseX, params.mouseY)
    const isStillInSidebar = elementsAtPoint.some(el => (el as HTMLElement).closest?.('[data-sidebar]'))
    
    // 如果仍在侧边栏内，不进行目标检测，保持原始缩放
    let targetZoom = sourceAccumulatedZoom
    let targetContainerId = params.sourceContainerId || currentBoardPath
    
    if (!isStillInSidebar) {
      // 使用当前鼠标位置做初始目标检测
      const initialTargets = findAllTargetsAtPosition(
        params.mouseX, 
        params.mouseY, 
        params.draggedId, 
        params.sourceContainerId || currentBoardPath
      )
      const initialTargetContainer = initialTargets.targetContainer
      
      if (initialTargetContainer && initialTargetContainer.containerId !== (params.sourceContainerId || currentBoardPath)) {
        targetZoom = initialTargetContainer.accumulatedScale
        targetContainerId = initialTargetContainer.containerId
      }
    }
    
    const newDragState: DragState = {
      draggedId: params.draggedId,
      sourceContainerId: params.sourceContainerId || currentBoardPath,
      sourceViewport: { ...viewportRef.current },
      // 侧边栏没有缩放，sourceZoom 应该是 1；否则使用当前白板的累计缩放
      sourceZoom: params.isFromSidebar ? 1 : sourceAccumulatedZoom,
      startX: params.mouseX,
      startY: params.mouseY,
      offsetX: params.offsetX,
      offsetY: params.offsetY,
      screenWidth: params.screenWidth,
      screenHeight: params.screenHeight,
      logicalWidth: params.logicalWidth,
      logicalHeight: params.logicalHeight,
      label: params.label,
      displayMode: params.displayMode,
      cardType: params.cardType,
      targetZoom,
      targetContainerId,
      isFromSidebar: params.isFromSidebar,
      isFromKanban: params.isFromKanban,
    }
    
    dragStateRef.current = newDragState
    setDragState(newDragState)
    setIsDragging(true)
    pendingDragRef.current = null
    
    // 创建 DOM 幽灵元素
    const ghostSize = calculateGhostSize(
      params.screenWidth,
      params.screenHeight,
      newDragState.targetZoom,
      newDragState.sourceZoom
    )
    const pos = calculateGhostPosition(
      params.mouseX, params.mouseY, 
      params.offsetX, params.offsetY, 
      newDragState.targetZoom, newDragState.sourceZoom
    )
    
    const minSize = Math.min(ghostSize.width, ghostSize.height)
    let borderRadius = 8
    if (minSize < 60) {
      borderRadius = Math.max(4, Math.floor(minSize * 0.1))
    } else if (minSize < 100) {
      borderRadius = Math.max(6, Math.floor(minSize * 0.08))
    }
    
    createGhost({
      label: params.label,
      cardType: params.cardType,
      displayMode: params.displayMode,
      width: ghostSize.width,
      height: ghostSize.height,
      borderRadius,
      scaleFactor: newDragState.sourceZoom,
    })
    updateGhostPosition(pos.x, pos.y)
    prevGhostSizeRef.current = { width: ghostSize.width, height: ghostSize.height, borderRadius }
  }, [currentBoardPath, sourceAccumulatedZoom, viewportRef, createGhost, updateGhostPosition])
  
  // ========== rAF 节流的 mousemove 处理 ==========
  const processMouseMove = useCallback((e: MouseEvent) => {
    const pending = pendingDragRef.current
    const currentDragState = dragStateRef.current
    
    // 处理待确认的拖拽（阈值检测）
    if (pending && !currentDragState) {
      const dx = Math.abs(e.clientX - pending.startX)
      const dy = Math.abs(e.clientY - pending.startY)
      
      if (dx > DRAG_THRESHOLD || dy > DRAG_THRESHOLD) {
        const initialTargets = findAllTargetsAtPosition(
          e.clientX, 
          e.clientY, 
          pending.draggedId, 
          currentBoardPath
        )
        const initialTargetContainer = initialTargets.targetContainer
        
        // 记录多卡片拖拽的初始位置
        const multiDragInitialPositions = selectedCards.length > 1 && selectedCards.includes(pending.draggedId)
          ? effectiveBoard?.cards
              .filter(c => selectedCards.includes(c.name))
              .map(c => ({ name: c.name, x: c.x, y: c.y }))
          : undefined
        
        // 计算初始鼠标逻辑坐标
        const containerElement = containerRef.current
        let initialLogicalX: number | undefined
        let initialLogicalY: number | undefined
        if (containerElement) {
          const rect = containerElement.getBoundingClientRect()
          const vp = viewportRef.current
          initialLogicalX = (e.clientX - rect.left - vp.x) / vp.zoom
          initialLogicalY = (e.clientY - rect.top - vp.y) / vp.zoom
        }
        
        const newDragState: DragState = {
          draggedId: pending.draggedId,
          sourceContainerId: currentBoardPath,
          sourceViewport: { ...viewportRef.current },
          sourceZoom: sourceAccumulatedZoom,
          startX: pending.startX,
          startY: pending.startY,
          offsetX: pending.offsetX,
          offsetY: pending.offsetY,
          screenWidth: pending.screenWidth,
          screenHeight: pending.screenHeight,
          logicalWidth: pending.logicalWidth,
          logicalHeight: pending.logicalHeight,
          label: pending.label,
          displayMode: pending.displayMode,
          cardType: pending.cardType,
          targetZoom: initialTargetContainer && initialTargetContainer.containerId !== currentBoardPath
            ? initialTargetContainer.accumulatedScale 
            : sourceAccumulatedZoom,
          targetContainerId: initialTargetContainer?.containerId || currentBoardPath,
          multiDragInitialPositions,
          initialLogicalX,
          initialLogicalY,
        }
        
        dragStateRef.current = newDragState
        setDragState(newDragState)
        setIsDragging(true)
        pendingDragRef.current = null
        
        // 创建 DOM 幽灵元素
        const ghostSize = calculateGhostSize(
          pending.screenWidth,
          pending.screenHeight,
          newDragState.targetZoom,
          newDragState.sourceZoom
        )
        const pos = calculateGhostPosition(e.clientX, e.clientY, pending.offsetX, pending.offsetY, newDragState.targetZoom, newDragState.sourceZoom)
        
        const minSize = Math.min(ghostSize.width, ghostSize.height)
        let borderRadius = 8
        if (minSize < 60) {
          borderRadius = Math.max(4, Math.floor(minSize * 0.1))
        } else if (minSize < 100) {
          borderRadius = Math.max(6, Math.floor(minSize * 0.08))
        }
        
        createGhost({
          label: pending.label,
          cardType: pending.cardType,
          displayMode: pending.displayMode,
          width: ghostSize.width,
          height: ghostSize.height,
          borderRadius,
          scaleFactor: newDragState.sourceZoom,
        })
        updateGhostPosition(pos.x, pos.y)
        prevGhostSizeRef.current = { width: ghostSize.width, height: ghostSize.height, borderRadius }
      }
      return
    }
    
    // 处理正在进行的拖拽
    if (currentDragState) {
      // 合并目标检测：1次 elementsFromPoint
      const targets = findAllTargetsAtPosition(
        e.clientX, 
        e.clientY, 
        currentDragState.draggedId, 
        currentBoardPath
      )
      
      const targetContainer = targets.targetContainer
      const newTargetContainerId = targetContainer?.containerId || null
      const isOverOtherContainer = targetContainer && targetContainer.containerId !== currentBoardPath
      
      // 计算目标缩放
      let newTargetZoom: number
      if (targets.targetSidebarBoard || targets.targetSidebarRoot) {
        newTargetZoom = 1
      } else if (isOverOtherContainer) {
        newTargetZoom = targetContainer.accumulatedScale
      } else {
        // 目标是当前白板，使用当前白板的累计缩放
        newTargetZoom = sourceAccumulatedZoom
      }
      const newTargetContainerIdState = isOverOtherContainer ? newTargetContainerId : null
      
      // 更新 ref 中的坐标
      dragStateRef.current = {
        ...currentDragState,
        targetZoom: newTargetZoom,
        targetContainerId: isOverOtherContainer ? newTargetContainerId! : currentBoardPath,
      }
      
      // 直接 DOM 操作更新幽灵位置（零 React 开销）
      const pos = calculateGhostPosition(
        e.clientX, e.clientY,
        currentDragState.offsetX, currentDragState.offsetY,
        newTargetZoom, currentDragState.sourceZoom
      )
      updateGhostPosition(pos.x, pos.y)
      
      // 检测幽灵尺寸是否变化（跨容器缩放变化时）
      const ghostSize = calculateGhostSize(
        currentDragState.screenWidth,
        currentDragState.screenHeight,
        newTargetZoom,
        currentDragState.sourceZoom
      )
      const minSize = Math.min(ghostSize.width, ghostSize.height)
      let borderRadius = 8
      if (minSize < 60) {
        borderRadius = Math.max(4, Math.floor(minSize * 0.1))
      } else if (minSize < 100) {
        borderRadius = Math.max(6, Math.floor(minSize * 0.08))
      }
      
      if (prevGhostSizeRef.current &&
          (prevGhostSizeRef.current.width !== ghostSize.width ||
           prevGhostSizeRef.current.height !== ghostSize.height ||
           prevGhostSizeRef.current.borderRadius !== borderRadius)) {
        updateGhostSize(ghostSize.width, ghostSize.height, borderRadius, newTargetZoom)
        prevGhostSizeRef.current = { width: ghostSize.width, height: ghostSize.height, borderRadius }
      }
      
      // 低频状态：只在值实际变化时才 setState
      if (newTargetContainerIdState !== prevTargetContainerIdRef.current) {
        prevTargetContainerIdRef.current = newTargetContainerIdState
        setTargetContainerId(newTargetContainerIdState)
      }
      
      // 看板高亮检测
      const draggedCardInfo = effectiveBoard?.cards.find(c => c.name === currentDragState.draggedId)
      let newKanbanId: string | null = null
      let newInsertIndex: number | null = null
      
      // 同容器拖拽：检测当前白板中的看板
      if (targetContainer && targetContainer.containerId === currentBoardPath) {
        if (draggedCardInfo?.type !== 'board') {
          newKanbanId = targets.targetKanbanId
          if (newKanbanId) {
            const kanbanEl = document.querySelector(`[data-card-name="${newKanbanId}"][data-card-type="kanban"]`)
            const contentEl = kanbanEl?.querySelector('[data-kanban-content]') as HTMLElement | null
            if (contentEl) {
              newInsertIndex = calculateKanbanInsertIndex(contentEl, e.clientY)
            }
          }
        }
      }
      
      // 跨容器拖拽：检测目标容器中的看板
      if (targetContainer && targetContainer.containerId !== currentBoardPath) {
        // 跨容器时卡片不在 effectiveBoard 中，直接使用 targets.targetKanbanId
        newKanbanId = targets.targetKanbanId
        if (newKanbanId) {
          const kanbanEl = document.querySelector(`[data-card-name="${newKanbanId}"][data-card-type="kanban"]`)
          const contentEl = kanbanEl?.querySelector('[data-kanban-content]') as HTMLElement | null
          if (contentEl) {
            newInsertIndex = calculateKanbanInsertIndex(contentEl, e.clientY)
          }
        }
      }
      
      if (newKanbanId !== prevTargetKanbanIdRef.current) {
        prevTargetKanbanIdRef.current = newKanbanId
        setTargetKanbanId(newKanbanId)
      }
      if (newInsertIndex !== prevKanbanInsertIndexRef.current) {
        prevKanbanInsertIndexRef.current = newInsertIndex
        setKanbanInsertIndex(newInsertIndex)
      }
      
      // 侧边栏白板项
      const newSidebarBoard = targets.targetSidebarBoard
      if (newSidebarBoard !== prevTargetSidebarBoardRef.current) {
        prevTargetSidebarBoardRef.current = newSidebarBoard
        setTargetSidebarBoard(newSidebarBoard)
        useUIStore.getState().setDragOverSidebarBoard(newSidebarBoard)
      }
      
      // 侧边栏根目录
      const newSidebarRoot = targets.targetSidebarRoot
      if (newSidebarRoot !== prevTargetSidebarRootRef.current) {
        prevTargetSidebarRootRef.current = newSidebarRoot
        setTargetSidebarRoot(newSidebarRoot)
        useUIStore.getState().setDragOverSidebarRoot(!!newSidebarRoot)
      }
    }
  }, [effectiveBoard, currentBoardPath, sourceAccumulatedZoom, containerRef, viewportRef, selectedCards, createGhost, updateGhostPosition, updateGhostSize])
  
  // ========== 全局 mousemove/mouseup 事件处理 ==========
  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      // rAF 节流：保存最新事件，在下一帧处理
      lastMouseEventRef.current = e
      if (!rafIdRef.current) {
        rafIdRef.current = requestAnimationFrame(() => {
          rafIdRef.current = 0
          if (lastMouseEventRef.current) {
            processMouseMove(lastMouseEventRef.current)
          }
        })
      }
    }
    
    const handleMouseUp = async (e: MouseEvent) => {
      // 取消待处理的 rAF
      if (rafIdRef.current) {
        cancelAnimationFrame(rafIdRef.current)
        rafIdRef.current = 0
      }
      
      if (pendingDragRef.current) {
        pendingDragRef.current = null
      }
      
      const currentDragState = dragStateRef.current
      
      if (currentDragState) {
        // 移除 DOM 幽灵元素
        removeGhost()
        prevGhostSizeRef.current = null
        
        // ========== 侧边栏来源的拖拽释放 ==========
        if (currentDragState.isFromSidebar) {
          const { isFromSidebar } = currentDragState
          
          // 检查鼠标释放位置是否仍在侧边栏内 — 如果是，取消拖拽（不创建卡片）
          const elementsAtPoint = document.elementsFromPoint(e.clientX, e.clientY)
          const isStillInSidebar = elementsAtPoint.some(el => (el as HTMLElement).closest?.('[data-sidebar]'))
          
          if (isStillInSidebar) {
            // 鼠标仍在侧边栏内，取消拖拽
            dragStateRef.current = null
            setDragState(null)
            setIsDragging(false)
            setTargetContainerId(null)
            setTargetKanbanId(null)
            setKanbanInsertIndex(null)
            setTargetSidebarBoard(null)
            setTargetSidebarRoot(null)
            prevTargetContainerIdRef.current = null
            prevTargetKanbanIdRef.current = null
            prevKanbanInsertIndexRef.current = null
            prevTargetSidebarBoardRef.current = null
            prevTargetSidebarRootRef.current = null
            useUIStore.getState().endSidebarDrag()
            useUIStore.getState().setDragOverSidebarBoard(null)
            return
          }
          
          // 检测释放目标
          const targets = findAllTargetsAtPosition(
            e.clientX, e.clientY, 
            currentDragState.draggedId, 
            currentBoardPath
          )
          
          // 1. 释放在看板区域 → 加入看板（支持嵌入子白板里的看板）
          if (targets.targetKanbanId) {
            // 目标看板所属的白板：优先取鼠标所在容器，没有容器信息时回退到当前白板
            const targetBoardPath = normalizePath(targets.targetContainer?.containerId || currentBoardPath)
            const isCurrentTargetBoard = targetBoardPath === normalizePath(currentBoardPath)
            const filePathNorm = normalizePath(isFromSidebar.filePath)

            // 文件不在目标白板目录时，先移入该目录
            if (!filePathNorm.startsWith(targetBoardPath + '/')) {
              const moved = await moveFile(filePathNorm, targetBoardPath)
              if (!moved) {
                console.error('移动文件到白板目录失败:', isFromSidebar.filePath)
                // 刷新侧边栏列表（文件可能已被移动）
                await useBoardStore.getState().refreshWorkspaceItems()
                dragStateRef.current = null
                setDragState(null)
                setIsDragging(false)
                setTargetContainerId(null)
                setTargetKanbanId(null)
                setKanbanInsertIndex(null)
                setTargetSidebarBoard(null)
                setTargetSidebarRoot(null)
                prevTargetContainerIdRef.current = null
                prevTargetKanbanIdRef.current = null
                prevKanbanInsertIndexRef.current = null
                prevTargetSidebarBoardRef.current = null
                prevTargetSidebarRootRef.current = null
                useUIStore.getState().endSidebarDrag()
                useUIStore.getState().setDragOverSidebarBoard(null)
                return
              }
            }

            // 侧边栏拖入的文件不在目标白板的 cards 中时，需要先创建 CardLayout
            const newCard: CardLayout = {
              name: isFromSidebar.fileName,
              type: isFromSidebar.fileType,
              x: 0,
              y: 0,
              width: DEFAULT_CARD_SIZE.compact.width,
              height: DEFAULT_CARD_SIZE.compact.height,
              displayMode: 'compact',
            }

            if (isCurrentTargetBoard) {
              const latestBoard = useBoardStore.getState().currentBoard
              if (latestBoard && !latestBoard.cards.some(c => c.name === isFromSidebar.fileName)) {
                const newBoard = { ...latestBoard, cards: [...latestBoard.cards, newCard] }
                await saveBoardDataImmediate(latestBoard.path, newBoard)
                useBoardStore.setState({ currentBoard: newBoard })
              }
            } else {
              const targetBoard = await loadBoard(targetBoardPath)
              if (!targetBoard.cards.some(c => c.name === isFromSidebar.fileName)) {
                const newBoard = { ...targetBoard, cards: [...targetBoard.cards, newCard] }
                await saveBoardDataImmediate(targetBoardPath, newBoard)
                // 通知目标子白板刷新
                useBoardStore.getState().invalidateBoard(targetBoardPath)
              }
            }

            // 加入目标看板（拖拽过程中的插入位置存在 UI Store 中）
            const insertIdx = useUIStore.getState().kanbanInsertIndex ?? undefined
            await useBoardStore.getState().addCardToKanbanInBoard(
              targetBoardPath,
              targets.targetKanbanId,
              isFromSidebar.fileName,
              insertIdx
            )
            await useBoardStore.getState().refreshWorkspaceItems()
          }
          // 2. 释放在侧边栏白板项 → 移动文件
          else if (targets.targetSidebarBoard) {
            const targetPath = targets.targetSidebarBoard
            if (normalizePath(targetPath) !== normalizePath(isFromSidebar.filePath).replace(/\/[^/]+$/, '')) {
              const moved = await moveFile(normalizePath(isFromSidebar.filePath), normalizePath(targetPath))
              if (moved) {
                await useBoardStore.getState().refreshWorkspaceItems()
              } else {
                console.error('移动文件失败:', isFromSidebar.filePath, '→', targetPath)
                // 刷新侧边栏列表（文件可能已被移动）
                await useBoardStore.getState().refreshWorkspaceItems()
              }
            }
          }
          // 3. 释放在白板画布/子白板容器 → 创建卡片
          else {
            const board = useBoardStore.getState().currentBoard
            if (board) {
              // 确定目标容器
              const targetContainer = targets.targetContainer || (() => {
                const containerElement = containerRef.current
                if (!containerElement) return null
                return {
                  containerId: currentBoardPath,
                  containerType: 'board' as const,
                  accumulatedScale: sourceAccumulatedZoom,
                  viewport: { ...viewportRef.current },
                  containerElement,
                }
              })()
              
              if (targetContainer) {
                // 是否释放在子白板容器上
                const isOnSubBoard = targetContainer.containerId !== currentBoardPath
                
                if (isOnSubBoard) {
                  // 跨容器：先移动文件到目标白板，再在目标白板创建卡片
                  if (!normalizePath(isFromSidebar.filePath).startsWith(normalizePath(targetContainer.containerId) + '/')) {
                    const moved = await moveFile(normalizePath(isFromSidebar.filePath), normalizePath(targetContainer.containerId))
                    if (!moved) {
                      console.error('移动文件到目标白板失败:', isFromSidebar.filePath, '→', targetContainer.containerId)
                      // 刷新侧边栏列表（文件可能已被移动）
                      await useBoardStore.getState().refreshWorkspaceItems()
                      dragStateRef.current = null
                      setDragState(null)
                      setIsDragging(false)
                      setTargetContainerId(null)
                      setTargetKanbanId(null)
                      setKanbanInsertIndex(null)
                      setTargetSidebarBoard(null)
                      setTargetSidebarRoot(null)
                      prevTargetContainerIdRef.current = null
                      prevTargetKanbanIdRef.current = null
                      prevKanbanInsertIndexRef.current = null
                      prevTargetSidebarBoardRef.current = null
                      prevTargetSidebarRootRef.current = null
                      useUIStore.getState().endSidebarDrag()
                      useUIStore.getState().setDragOverSidebarBoard(null)
                      return
                    }
                  }
                  
                  // 在目标白板创建卡片（侧边栏来源的卡片不存在于源白板，不能使用 moveCardToContainer）
                  const dropPosition = calculateCrossContainerDropPosition({
                    mouseScreenX: e.clientX,
                    mouseScreenY: e.clientY,
                    targetContainerId: targetContainer.containerId,
                    targetContainerElement: targetContainer.containerElement,
                    targetViewport: targetContainer.viewport,
                    sourceInfo: {
                      accumulatedZoom: currentDragState.sourceZoom,
                      offsetX: currentDragState.offsetX,
                      offsetY: currentDragState.offsetY,
                      screenPixelWidth: currentDragState.screenWidth,
                      screenPixelHeight: currentDragState.screenHeight,
                    },
                  })
                  
                  // 直接加载目标白板并添加新卡片
                  const targetBoard = await loadBoard(targetContainer.containerId)
                  if (targetBoard) {
                    const newCard: CardLayout = {
                      name: isFromSidebar.fileName,
                      type: isFromSidebar.fileType,
                      x: dropPosition.x,
                      y: dropPosition.y,
                      width: dropPosition.width,
                      height: dropPosition.height,
                      displayMode: 'compact',
                    }
                    
                    const existingIndex = targetBoard.cards.findIndex(c => c.name === isFromSidebar.fileName)
                    const newCards = existingIndex >= 0
                      ? targetBoard.cards.map((c, i) => i === existingIndex ? { ...c, x: dropPosition.x, y: dropPosition.y } : c)
                      : [...targetBoard.cards, newCard]
                    
                    const newBoard = { ...targetBoard, cards: newCards }
                    await saveBoardDataImmediate(targetContainer.containerId, newBoard)
                    // 通知目标子白板刷新（只刷新该白板）
                    useBoardStore.getState().invalidateBoard(targetContainer.containerId)
                  }
                } else {
                  // 同白板：移动文件 + 创建卡片
                  const isInTargetBoard = normalizePath(isFromSidebar.filePath).startsWith(normalizePath(board.path) + '/')
                  if (!isInTargetBoard) {
                    const moved = await moveFile(normalizePath(isFromSidebar.filePath), normalizePath(board.path))
                    if (!moved) {
                      console.error('移动文件到白板目录失败:', isFromSidebar.filePath)
                      // 刷新侧边栏列表（文件可能已被移动）
                      await useBoardStore.getState().refreshWorkspaceItems()
                      dragStateRef.current = null
                      setDragState(null)
                      setIsDragging(false)
                      setTargetContainerId(null)
                      setTargetKanbanId(null)
                      setKanbanInsertIndex(null)
                      setTargetSidebarBoard(null)
                      setTargetSidebarRoot(null)
                      prevTargetContainerIdRef.current = null
                      prevTargetKanbanIdRef.current = null
                      prevKanbanInsertIndexRef.current = null
                      prevTargetSidebarBoardRef.current = null
                      prevTargetSidebarRootRef.current = null
                      useUIStore.getState().endSidebarDrag()
                      useUIStore.getState().setDragOverSidebarBoard(null)
                      return
                    }
                  }
                  
                  const dropPosition = calculateCrossContainerDropPosition({
                    mouseScreenX: e.clientX,
                    mouseScreenY: e.clientY,
                    targetContainerId: targetContainer.containerId,
                    targetContainerElement: targetContainer.containerElement,
                    targetViewport: targetContainer.viewport,
                    sourceInfo: {
                      accumulatedZoom: currentDragState.sourceZoom,
                      offsetX: currentDragState.offsetX,
                      offsetY: currentDragState.offsetY,
                      screenPixelWidth: currentDragState.screenWidth,
                      screenPixelHeight: currentDragState.screenHeight,
                    },
                  })
                  
                  const newCard: CardLayout = {
                    name: isFromSidebar.fileName,
                    type: isFromSidebar.fileType,
                    x: dropPosition.x,
                    y: dropPosition.y,
                    width: dropPosition.width,
                    height: dropPosition.height,
                    displayMode: 'compact',
                  }
                  
                  const existingIndex = board.cards.findIndex(c => c.name === isFromSidebar.fileName)
                  const newCards = existingIndex >= 0
                    ? board.cards.map((c, i) => i === existingIndex ? { ...c, x: dropPosition.x, y: dropPosition.y } : c)
                    : [...board.cards, newCard]
                  
                  const newBoard = { ...board, cards: newCards }
                  await saveBoardDataImmediate(board.path, newBoard)
                  useBoardStore.setState({ currentBoard: newBoard })
                }
              }
              
              await useBoardStore.getState().refreshWorkspaceItems()
            }
          }
          
          // 重置所有状态
          dragStateRef.current = null
          setDragState(null)
          setIsDragging(false)
          setTargetContainerId(null)
          setTargetKanbanId(null)
          setKanbanInsertIndex(null)
          setTargetSidebarBoard(null)
          setTargetSidebarRoot(null)
          prevTargetContainerIdRef.current = null
          prevTargetKanbanIdRef.current = null
          prevKanbanInsertIndexRef.current = null
          prevTargetSidebarBoardRef.current = null
          prevTargetSidebarRootRef.current = null
          useUIStore.getState().endSidebarDrag()
          useUIStore.getState().setDragOverSidebarBoard(null)
          return
        }
        
        // ========== 看板来源的拖拽释放 ==========
        if (currentDragState.isFromKanban) {
          const { removeCardRecord } = useBoardStore.getState()
          
          // 检查鼠标释放位置是否仍在原来看板内容区域内 — 如果是，取消拖拽（不移出卡片）
          const sourceKanbanEl = document.querySelector(`[data-card-name="${currentDragState.isFromKanban}"][data-card-type="kanban"]`)
          const sourceKanbanContentEl = sourceKanbanEl?.querySelector('[data-kanban-content]') as HTMLElement | null
          if (sourceKanbanContentEl) {
            const contentRect = sourceKanbanContentEl.getBoundingClientRect()
            const isStillInKanban =
              e.clientX >= contentRect.left &&
              e.clientX <= contentRect.right &&
              e.clientY >= contentRect.top &&
              e.clientY <= contentRect.bottom
            
            if (isStillInKanban) {
              // 鼠标仍在看板内，取消拖拽
              dragStateRef.current = null
              setDragState(null)
              setIsDragging(false)
              setTargetContainerId(null)
              setTargetKanbanId(null)
              setKanbanInsertIndex(null)
              setTargetSidebarBoard(null)
              setTargetSidebarRoot(null)
              prevTargetContainerIdRef.current = null
              prevTargetKanbanIdRef.current = null
              prevKanbanInsertIndexRef.current = null
              prevTargetSidebarBoardRef.current = null
              prevTargetSidebarRootRef.current = null
              useUIStore.getState().setDragOverSidebarBoard(null)
              return
            }
          }
          
          // 检测释放目标
          const targets = findAllTargetsAtPosition(
            e.clientX, e.clientY, 
            currentDragState.draggedId, 
            currentBoardPath
          )
          
          // 1. 释放在侧边栏子白板项 → 移动文件到子白板
          if (targets.targetSidebarBoard) {
            const targetPath = targets.targetSidebarBoard
            const cardFilePath = normalizePath(`${currentBoardPath}/${currentDragState.draggedId}`)
            // 检查目标路径是否与源路径相同
            if (normalizePath(targetPath) !== currentBoardPath) {
              const moved = await moveFile(cardFilePath, normalizePath(targetPath))
              if (moved) {
                // 文件已移出源白板目录：移除卡片记录，避免卡片以无文件形式回到画布
                await removeCardRecord(currentDragState.draggedId, currentBoardPath)
                await useBoardStore.getState().refreshWorkspaceItems()
              } else {
                console.error('移动文件到侧边栏子白板失败:', cardFilePath, '→', targetPath)
                // 刷新侧边栏列表（文件可能已被移动）
                await useBoardStore.getState().refreshWorkspaceItems()
              }
            }
          }
          // 2. 释放在侧边栏根目录 → 移动文件到工作区根目录
          else if (targets.targetSidebarRoot) {
            const targetPath = targets.targetSidebarRoot
            const cardFilePath = normalizePath(`${currentBoardPath}/${currentDragState.draggedId}`)
            // 检查目标路径是否与源路径相同
            if (normalizePath(targetPath) !== currentBoardPath) {
              const moved = await moveFile(cardFilePath, normalizePath(targetPath))
              if (moved) {
                // 文件已移出源白板目录：移除卡片记录，避免卡片以无文件形式回到画布
                await removeCardRecord(currentDragState.draggedId, currentBoardPath)
                await useBoardStore.getState().refreshWorkspaceItems()
              } else {
                console.error('移动文件到工作区根目录失败:', cardFilePath, '→', targetPath)
                // 刷新侧边栏列表（文件可能已被移动）
                await useBoardStore.getState().refreshWorkspaceItems()
              }
            }
          }
          // 3. 释放在另一个看板内 → 移入目标看板（包括嵌入子白板中的看板）
          else if (
            targets.targetKanbanId &&
            targets.targetKanbanId !== currentDragState.isFromKanban
          ) {
            const targetKanbanId = targets.targetKanbanId
            const targetKanbanEl = document.querySelector(
              `[data-card-name="${targetKanbanId}"][data-card-type="kanban"]`
            )
            const targetKanbanContentEl = targetKanbanEl?.querySelector('[data-kanban-content]') as HTMLElement | null
            // 用松手时的鼠标位置重新计算插入序号，与拖拽过程中的指示线保持一致
            const insertIdx = targetKanbanContentEl
              ? calculateKanbanInsertIndex(targetKanbanContentEl, e.clientY) ?? undefined
              : undefined

            const targetContainer = targets.targetContainer
            if (targetContainer && targetContainer.containerId !== currentBoardPath) {
              // 跨白板：先移动文件与卡片数据到目标白板，再加入目标看板
              const dropPosition = calculateCrossContainerDropPosition({
                mouseScreenX: e.clientX,
                mouseScreenY: e.clientY,
                targetContainerId: targetContainer.containerId,
                targetContainerElement: targetContainer.containerElement,
                targetViewport: targetContainer.viewport,
                sourceInfo: {
                  accumulatedZoom: currentDragState.sourceZoom,
                  offsetX: currentDragState.offsetX,
                  offsetY: currentDragState.offsetY,
                  screenPixelWidth: currentDragState.screenWidth,
                  screenPixelHeight: currentDragState.screenHeight,
                },
              })
              await moveCardToContainer(
                currentDragState.draggedId,
                targetContainer.containerId,
                {
                  x: dropPosition.x,
                  y: dropPosition.y,
                  width: dropPosition.width,
                  height: dropPosition.height,
                },
                isEmbedded ? currentBoardPath : undefined,
                { kanbanId: targetKanbanId, insertIndex: insertIdx }
              )
            } else {
              // 同一白板内：直接转移看板归属
              addCardToKanban(targetKanbanId, currentDragState.draggedId, insertIdx)
            }
          }
          // 4. 释放在白板画布/子白板容器
          else {
            const targetContainer = targets.targetContainer
            
            const effectiveTargetContainer = targetContainer || (() => {
              const containerElement = containerRef.current
              if (!containerElement) return null
              const viewport = { ...viewportRef.current }
              return {
                containerId: currentBoardPath,
                containerType: 'board' as const,
                accumulatedScale: sourceAccumulatedZoom,
                viewport,
                containerElement,
              }
            })()
            
            if (effectiveTargetContainer) {
              const dropPosition = calculateCrossContainerDropPosition({
                mouseScreenX: e.clientX,
                mouseScreenY: e.clientY,
                targetContainerId: effectiveTargetContainer.containerId,
                targetContainerElement: effectiveTargetContainer.containerElement,
                targetViewport: effectiveTargetContainer.viewport,
                sourceInfo: {
                  accumulatedZoom: currentDragState.sourceZoom,
                  offsetX: currentDragState.offsetX,
                  offsetY: currentDragState.offsetY,
                  screenPixelWidth: currentDragState.screenWidth,
                  screenPixelHeight: currentDragState.screenHeight,
                },
              })
              
              // 如果释放在子白板容器上，需要跨容器移动
              if (effectiveTargetContainer.containerId !== currentBoardPath) {
                await moveCardToContainer(
                  currentDragState.draggedId,
                  effectiveTargetContainer.containerId,
                  {
                    x: dropPosition.x,
                    y: dropPosition.y,
                    width: dropPosition.width,
                    height: dropPosition.height,
                  },
                  isEmbedded ? currentBoardPath : undefined
                )
                // moveCardToContainer 已从源白板（含源看板）移除卡片，无需再次移出看板
              } else {
                // 同白板：从看板移出并设置位置
                removeCardFromKanban(currentDragState.isFromKanban, currentDragState.draggedId, {
                  x: dropPosition.x,
                  y: dropPosition.y,
                })
              }
            }
          }
          
          // 重置所有状态
          dragStateRef.current = null
          setDragState(null)
          setIsDragging(false)
          setTargetContainerId(null)
          setTargetKanbanId(null)
          setKanbanInsertIndex(null)
          setTargetSidebarBoard(null)
          setTargetSidebarRoot(null)
          prevTargetContainerIdRef.current = null
          prevTargetKanbanIdRef.current = null
          prevKanbanInsertIndexRef.current = null
          prevTargetSidebarBoardRef.current = null
          prevTargetSidebarRootRef.current = null
          useUIStore.getState().setDragOverSidebarBoard(null)
          return
        }
        
        // ========== 白板内卡片拖拽释放（原有逻辑） ==========
        const card = effectiveBoard?.cards.find(c => c.name === currentDragState.draggedId)
        if (!card) {
          dragStateRef.current = null
          setDragState(null)
          setIsDragging(false)
          setTargetContainerId(null)
          setTargetSidebarRoot(null)
          prevTargetContainerIdRef.current = null
          prevTargetKanbanIdRef.current = null
          prevKanbanInsertIndexRef.current = null
          prevTargetSidebarBoardRef.current = null
          prevTargetSidebarRootRef.current = null
          useUIStore.getState().setDragOverSidebarBoard(null)
          return
        }
        
        // 检测释放目标
        const targets = findAllTargetsAtPosition(
          e.clientX, 
          e.clientY, 
          currentDragState.draggedId, 
          currentBoardPath
        )
        
        // 1. 释放在侧边栏子白板项 → 移动文件到子白板
        if (targets.targetSidebarBoard) {
          const targetPath = targets.targetSidebarBoard
          const cardFilePath = normalizePath(`${currentBoardPath}/${currentDragState.draggedId}`)
          // 检查目标路径是否与源路径相同
          if (normalizePath(targetPath) !== currentBoardPath) {
            const moved = await moveFile(cardFilePath, normalizePath(targetPath))
            if (moved) {
              // 直接从 store 获取最新的 currentBoard，避免闭包问题
              const latestBoard = useBoardStore.getState().currentBoard
              if (latestBoard && normalizePath(latestBoard.path) === normalizePath(currentBoardPath)) {
                const newCards = latestBoard.cards.filter(c => c.name !== currentDragState.draggedId)
                const newBoard = { ...latestBoard, cards: newCards }
                await saveBoardDataImmediate(currentBoardPath, newBoard)
                useBoardStore.setState({ currentBoard: newBoard })
              }
              await useBoardStore.getState().refreshWorkspaceItems()
              // 源白板是嵌入子白板时，通知它静默刷新
              if (isEmbedded) {
                useBoardStore.getState().invalidateBoard(currentBoardPath)
              }
            } else {
              console.error('移动文件到侧边栏子白板失败:', cardFilePath, '→', targetPath)
              // 刷新侧边栏列表（文件可能已被移动）
              await useBoardStore.getState().refreshWorkspaceItems()
            }
          }
        }
        // 2. 释放在侧边栏根目录 → 移动文件到工作区根目录
        else if (targets.targetSidebarRoot) {
          const targetPath = targets.targetSidebarRoot
          const cardFilePath = normalizePath(`${currentBoardPath}/${currentDragState.draggedId}`)
          // 检查目标路径是否与源路径相同
          if (normalizePath(targetPath) !== currentBoardPath) {
            const moved = await moveFile(cardFilePath, normalizePath(targetPath))
            if (moved) {
              // 直接从 store 获取最新的 currentBoard，避免闭包问题
              const latestBoard = useBoardStore.getState().currentBoard
              if (latestBoard && normalizePath(latestBoard.path) === normalizePath(currentBoardPath)) {
                const newCards = latestBoard.cards.filter(c => c.name !== currentDragState.draggedId)
                const newBoard = { ...latestBoard, cards: newCards }
                await saveBoardDataImmediate(currentBoardPath, newBoard)
                useBoardStore.setState({ currentBoard: newBoard })
              }
              await useBoardStore.getState().refreshWorkspaceItems()
              // 源白板是嵌入子白板时，通知它静默刷新
              if (isEmbedded) {
                useBoardStore.getState().invalidateBoard(currentBoardPath)
              }
            } else {
              console.error('移动文件到工作区根目录失败:', cardFilePath, '→', targetPath)
              // 刷新侧边栏列表（文件可能已被移动）
              await useBoardStore.getState().refreshWorkspaceItems()
            }
          }
        }
        // 3. 释放在白板画布/子白板容器
        else {
          const targetContainer = targets.targetContainer
          
          const effectiveTargetContainer = targetContainer || (() => {
            const containerElement = containerRef.current
            if (!containerElement) return null
            const viewport = { ...viewportRef.current }
            return {
              containerId: currentBoardPath,
              containerType: 'board' as const,
              accumulatedScale: sourceAccumulatedZoom,
              viewport,
              containerElement,
            }
          })()

          if (effectiveTargetContainer) {
            const dropPosition = calculateCrossContainerDropPosition({
              mouseScreenX: e.clientX,
              mouseScreenY: e.clientY,
              targetContainerId: effectiveTargetContainer.containerId,
              targetContainerElement: effectiveTargetContainer.containerElement,
              targetViewport: effectiveTargetContainer.viewport,
              sourceInfo: {
                accumulatedZoom: currentDragState.sourceZoom,
                offsetX: currentDragState.offsetX,
                offsetY: currentDragState.offsetY,
                screenPixelWidth: currentDragState.screenWidth,
                screenPixelHeight: currentDragState.screenHeight,
              },
            })
            
            if (effectiveTargetContainer.containerId !== currentDragState.sourceContainerId) {
              // 跨容器移动 — 先检测是否释放在看板区域
              const droppedCard = effectiveBoard?.cards.find(c => c.name === currentDragState.draggedId)
              const kanbanDropTarget = (droppedCard?.type !== 'board')
                ? findKanbanAtPosition(e.clientX, e.clientY, currentDragState.draggedId)
                : null

              // 计算目标看板内的插入位置
              let kanbanInsertIdx: number | undefined
              if (kanbanDropTarget) {
                const kanbanEl = document.querySelector(`[data-card-name="${kanbanDropTarget}"][data-card-type="kanban"]`)
                const contentEl = kanbanEl?.querySelector('[data-kanban-content]') as HTMLElement | null
                if (contentEl) {
                  kanbanInsertIdx = calculateKanbanInsertIndex(contentEl, e.clientY) ?? undefined
                }
              }

              // 移动卡片到目标白板；若释放在看板上，同时写入看板归属（一次性保存）
              await moveCardToContainer(
                currentDragState.draggedId, 
                effectiveTargetContainer.containerId, 
                {
                  x: dropPosition.x,
                  y: dropPosition.y,
                  width: dropPosition.width,
                  height: dropPosition.height,
                },
                isEmbedded ? currentBoardPath : undefined,
                kanbanDropTarget
                  ? { kanbanId: kanbanDropTarget, insertIndex: kanbanInsertIdx }
                  : undefined
              )
            } else {
              // 同容器内移动 — 检查是否释放在看板区域
              const droppedCard = effectiveBoard?.cards.find(c => c.name === currentDragState.draggedId)
              const kanbanDropTarget = (droppedCard?.type !== 'board')
                ? findKanbanAtPosition(e.clientX, e.clientY, currentDragState.draggedId)
                : null
              
              if (kanbanDropTarget) {
                let insertIdx: number | undefined
                const kanbanEl = document.querySelector(`[data-card-name="${kanbanDropTarget}"][data-card-type="kanban"]`)
                const contentEl = kanbanEl?.querySelector('[data-kanban-content]') as HTMLElement | null
                if (contentEl) {
                  insertIdx = calculateKanbanInsertIndex(contentEl, e.clientY) ?? undefined
                }
                addCardToKanban(kanbanDropTarget, currentDragState.draggedId, insertIdx)
              } else {
                // 正常的白板内移动
                const { multiDragInitialPositions, initialLogicalX, initialLogicalY } = currentDragState
                
                if (multiDragInitialPositions && multiDragInitialPositions.length > 1 && initialLogicalX !== undefined && initialLogicalY !== undefined) {
                  const containerElement = containerRef.current
                  if (containerElement) {
                    const rect = containerElement.getBoundingClientRect()
                    const vp = viewportRef.current
                    const currentLogicalX = (e.clientX - rect.left - vp.x) / vp.zoom
                    const currentLogicalY = (e.clientY - rect.top - vp.y) / vp.zoom
                    const dx = currentLogicalX - initialLogicalX
                    const dy = currentLogicalY - initialLogicalY
                    
                    for (const pos of multiDragInitialPositions) {
                      doUpdateCardPosition(pos.name, pos.x + dx, pos.y + dy, true)
                    }
                    const lastPos = multiDragInitialPositions[multiDragInitialPositions.length - 1]
                    doUpdateCardPosition(lastPos.name, lastPos.x + dx, lastPos.y + dy, false)
                  }
                } else {
                  doUpdateCardPosition(currentDragState.draggedId, dropPosition.x, dropPosition.y, false)
                }
              }
            }
          }
        }
        
        // 重置所有状态
        dragStateRef.current = null
        setDragState(null)
        setIsDragging(false)
        setTargetContainerId(null)
        setTargetKanbanId(null)
        setKanbanInsertIndex(null)
        setTargetSidebarBoard(null)
        setTargetSidebarRoot(null)
        prevTargetContainerIdRef.current = null
        prevTargetKanbanIdRef.current = null
        prevKanbanInsertIndexRef.current = null
        prevTargetSidebarBoardRef.current = null
        prevTargetSidebarRootRef.current = null
        useUIStore.getState().setDragOverSidebarBoard(null)
      }
    }
    
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && dragStateRef.current) {
        // 取消 rAF
        if (rafIdRef.current) {
          cancelAnimationFrame(rafIdRef.current)
          rafIdRef.current = 0
        }
        pendingDragRef.current = null
        removeGhost()
        prevGhostSizeRef.current = null
        dragStateRef.current = null
        setDragState(null)
        setIsDragging(false)
        setTargetContainerId(null)
        setTargetKanbanId(null)
        setKanbanInsertIndex(null)
        setTargetSidebarBoard(null)
        setTargetSidebarRoot(null)
        prevTargetContainerIdRef.current = null
        prevTargetKanbanIdRef.current = null
        prevKanbanInsertIndexRef.current = null
        prevTargetSidebarBoardRef.current = null
        prevTargetSidebarRootRef.current = null
        // 如果是侧边栏来源的拖拽，也要清理侧边栏状态
        useUIStore.getState().endSidebarDrag()
        useUIStore.getState().setDragOverSidebarBoard(null)
        useUIStore.getState().setDragOverSidebarBoard(null)
      }
    }
    
    document.addEventListener('mousemove', handleMouseMove)
    document.addEventListener('mouseup', handleMouseUp)
    document.addEventListener('keydown', handleKeyDown)
    
    return () => {
      document.removeEventListener('mousemove', handleMouseMove)
      document.removeEventListener('mouseup', handleMouseUp)
      document.removeEventListener('keydown', handleKeyDown)
      if (rafIdRef.current) {
        cancelAnimationFrame(rafIdRef.current)
        rafIdRef.current = 0
      }
    }
  }, [effectiveBoard, currentBoardPath, sourceAccumulatedZoom, doUpdateCardPosition, moveCardToContainer, addCardToKanban, removeCardFromKanban, isEmbedded, containerRef, viewportRef, processMouseMove, removeGhost])
  
  return {
    dragState,
    isDragging,
    targetContainerId,
    targetKanbanId,
    kanbanInsertIndex,
    targetSidebarBoard,
    targetSidebarRoot,
    ghostElement: null,  // 不再渲染 React 幽灵元素，由 DOM 直操管理
    handleCardDragStart,
    startExternalDrag,
  }
}
