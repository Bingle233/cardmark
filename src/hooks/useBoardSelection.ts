/**
 * useBoardSelection - 白板框选与批量操作 Hook
 * 
 * 功能：
 * - 左键拖拽框选卡片
 * - 框选后选中卡片
 * - Ctrl+A 全选
 * - Escape 取消选中
 * - 批量删除（Delete/Backspace + 右键菜单）
 * - 支持子白板删除（直接操作文件系统和 board.json）
 */

import { useState, useRef, useCallback, useEffect, useMemo } from 'react'
import { Board } from '@/types'
import { useUIStore, useBoardStore } from '@/stores'
import { deleteFile, saveBoardData } from '@/services'

interface UseBoardSelectionOptions {
  /** 是否为嵌入的子白板 */
  isEmbedded: boolean
  /** 当前白板数据 */
  effectiveBoard: Board | null
  /** 视口 ref */
  viewportRef: React.MutableRefObject<{ x: number; y: number; zoom: number }>
  /** 容器 ref */
  containerRef: React.RefObject<HTMLDivElement | null>
  /** 统一选中卡片方法 */
  setSelectedCard: (name: string | null) => void
  /** 子白板路径（用于子白板删除） */
  boardPath?: string
  /** 刷新子白板数据的方法 */
  setLocalBoard?: (board: Board | null) => void
}

/** 删除子白板中的卡片 */
async function deleteCardsInSubBoard(
  boardPath: string,
  cardNames: string[],
  currentBoard: Board,
  setLocalBoard: (board: Board | null) => void
): Promise<boolean> {
  try {
    // 1. 删除物理文件（看板卡片跳过）
    const kanbanNames = new Set(
      currentBoard.cards.filter(c => c.type === 'kanban' && cardNames.includes(c.name)).map(c => c.name)
    )
    for (const cardName of cardNames) {
      if (kanbanNames.has(cardName)) continue
      const filePath = `${boardPath}/${cardName}`
      await deleteFile(filePath)
    }
    
    // 2. 从白板数据中移除卡片和关联连线
    const nameSet = new Set(cardNames)
    let cards = currentBoard.cards.filter(c => !nameSet.has(c.name))
    const links = (currentBoard.links || []).filter(
      link => !nameSet.has(link.fromCard) && !nameSet.has(link.toCard)
    )
    
    // 3. 同步删除看板数据 & 清理看板中对已删除卡片的引用
    const kanbans = kanbanNames.size > 0
      ? (currentBoard.kanbans || [])
          .filter(k => !kanbanNames.has(k.id))
          .map(k => ({
            ...k,
            cardNames: k.cardNames.filter(name => !nameSet.has(name)),
          }))
      : (currentBoard.kanbans || []).map(k => ({
          ...k,
          cardNames: k.cardNames.filter(name => !nameSet.has(name)),
        }))
    
    // 4. 释放属于被删除看板的卡片
    if (kanbanNames.size > 0) {
      cards = cards.map(c => kanbanNames.has(c.kanbanId || '') ? { ...c, kanbanId: undefined } : c)
    }
    
    const newBoard = { ...currentBoard, cards, links, kanbans }
    await saveBoardData(boardPath, newBoard)
    
    // 5. 刷新子白板数据
    setLocalBoard(newBoard)
    
    return true
  } catch (error) {
    console.error('删除子白板卡片失败:', error)
    return false
  }
}

export function useBoardSelection({
  isEmbedded,
  effectiveBoard,
  viewportRef,
  containerRef,
  setSelectedCard,
  boardPath,
  setLocalBoard,
}: UseBoardSelectionOptions) {
  const { 
    selectedCards, 
    toggleCardSelection, 
    clearCardSelection,
  } = useUIStore()
  const { deleteCards } = useBoardStore()
  
  const [isSelecting, setIsSelecting] = useState(false)
  const [selectionRect, setSelectionRect] = useState<{ startX: number; startY: number; endX: number; endY: number } | null>(null)
  const selectionStartRef = useRef({ x: 0, y: 0 })
  
  // ========== 框选开始（左键在空白区域按下）==========
  const handleSelectionStart = useCallback((e: React.MouseEvent) => {
    if (e.button !== 0 || isEmbedded) return
    
    const target = e.target as HTMLElement
    if (!target.closest('[data-card-name]') && !target.closest('button')) {
      const rect = containerRef.current?.getBoundingClientRect()
      const currentViewport = viewportRef.current
      if (rect) {
        const x = (e.clientX - rect.left - currentViewport.x) / currentViewport.zoom
        const y = (e.clientY - rect.top - currentViewport.y) / currentViewport.zoom
        
        selectionStartRef.current = { x, y }
        setIsSelecting(true)
        setSelectionRect({ startX: x, startY: y, endX: x, endY: y })
        clearCardSelection()
      }
    }
  }, [isEmbedded, containerRef, viewportRef, clearCardSelection])
  
  // ========== 框选拖动 ==========
  const handleSelectionMove = useCallback((e: React.MouseEvent) => {
    if (!isSelecting || !selectionRect) return
    
    const rect = containerRef.current?.getBoundingClientRect()
    const currentViewport = viewportRef.current
    if (rect) {
      const x = (e.clientX - rect.left - currentViewport.x) / currentViewport.zoom
      const y = (e.clientY - rect.top - currentViewport.y) / currentViewport.zoom
      
      setSelectionRect({
        startX: selectionStartRef.current.x,
        startY: selectionStartRef.current.y,
        endX: x,
        endY: y
      })
    }
  }, [isSelecting, selectionRect, containerRef, viewportRef])
  
  // ========== 框选结束 ==========
  const handleSelectionEnd = useCallback(() => {
    if (isSelecting && selectionRect && effectiveBoard) {
      const minX = Math.min(selectionRect.startX, selectionRect.endX)
      const maxX = Math.max(selectionRect.startX, selectionRect.endX)
      const minY = Math.min(selectionRect.startY, selectionRect.endY)
      const maxY = Math.max(selectionRect.startY, selectionRect.endY)
      
      effectiveBoard.cards.forEach(card => {
        const cardCenterX = card.x + card.width / 2
        const cardCenterY = card.y + card.height / 2
        
        if (cardCenterX >= minX && cardCenterX <= maxX && cardCenterY >= minY && cardCenterY <= maxY) {
          toggleCardSelection(card.name)
        }
      })
    }
    
    setIsSelecting(false)
    setSelectionRect(null)
  }, [isSelecting, selectionRect, effectiveBoard, toggleCardSelection])
  
  // ========== 计算框选矩形样式 ==========
  const selectionRectStyle = useMemo(() => {
    if (!selectionRect) return null
    
    const minX = Math.min(selectionRect.startX, selectionRect.endX)
    const minY = Math.min(selectionRect.startY, selectionRect.endY)
    const width = Math.abs(selectionRect.endX - selectionRect.startX)
    const height = Math.abs(selectionRect.endY - selectionRect.startY)
    
    return { left: minX, top: minY, width, height }
  }, [selectionRect])
  
  // ========== 键盘快捷键（Ctrl+A 全选 / Escape 取消 / Delete 删除）==========
  useEffect(() => {
    // 子白板：需要 boardPath 和 setLocalBoard 才能处理删除
    // 根白板：正常处理
    const canHandleShortcuts = !isEmbedded || (isEmbedded && boardPath && setLocalBoard && effectiveBoard)
    if (!canHandleShortcuts) return
    
    const handleKeyDown = async (e: KeyboardEvent) => {
      // Ctrl+A 全选
      if (e.ctrlKey && e.key === 'a' && effectiveBoard) {
        e.preventDefault()
        effectiveBoard.cards.forEach(card => {
          if (!selectedCards.includes(card.name)) {
            toggleCardSelection(card.name)
          }
        })
      }
      
      // Escape 取消选中
      if (e.key === 'Escape') {
        clearCardSelection()
        setSelectedCard(null)
      }
      
      // 批量删除
      if ((e.key === 'Delete' || e.key === 'Backspace') && selectedCards.length > 0) {
        // 确保不在输入框中
        const activeEl = document.activeElement
        if (activeEl && (activeEl.tagName === 'INPUT' || activeEl.tagName === 'TEXTAREA' || (activeEl as HTMLElement).isContentEditable)) {
          return
        }
        
        e.preventDefault()
        if (window.confirm(`确定要删除 ${selectedCards.length} 个选中的卡片吗？`)) {
          // 子白板：直接操作文件系统
          if (isEmbedded && boardPath && setLocalBoard && effectiveBoard) {
            await deleteCardsInSubBoard(boardPath, [...selectedCards], effectiveBoard, setLocalBoard)
          } else {
            // 根白板：使用 store 方法
            await deleteCards([...selectedCards])
          }
          clearCardSelection()
        }
      }
    }
    
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [effectiveBoard, selectedCards, toggleCardSelection, clearCardSelection, setSelectedCard, deleteCards, isEmbedded, boardPath, setLocalBoard])
  
  // ========== 批量删除方法（右键菜单调用）==========
  const handleBatchDelete = useCallback(async () => {
    if (selectedCards.length === 0) return
    
    if (!window.confirm(`确定要删除 ${selectedCards.length} 个选中的卡片吗？`)) return
    
    // 子白板：直接操作文件系统
    if (isEmbedded && boardPath && setLocalBoard && effectiveBoard) {
      await deleteCardsInSubBoard(boardPath, [...selectedCards], effectiveBoard, setLocalBoard)
    } else {
      // 根白板：使用 store 方法
      await deleteCards([...selectedCards])
    }
    clearCardSelection()
  }, [selectedCards, deleteCards, clearCardSelection, isEmbedded, boardPath, setLocalBoard, effectiveBoard])
  
  return {
    isSelecting,
    selectionRectStyle,
    selectedCards,
    handleSelectionStart,
    handleSelectionMove,
    handleSelectionEnd,
    handleBatchDelete,
  }
}
