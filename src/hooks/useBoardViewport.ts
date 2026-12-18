/**
 * useBoardViewport - 白板视口管理 Hook（性能优化版）
 * 
 * 功能：
 * - 视口缩放（滚轮，以鼠标位置为中心）
 * - 视口平移（右键拖动，原生事件 + rAF，绕过 React）
 * - 本地 state + ref 管理，防抖写入全局 store
 * - 子白板使用本地视口，根白板同步 uiStore
 * 
 * 性能优化：
 * - 平移使用原生 document.addEventListener，彻底绕过 React 合成事件
 * - rAF 节流确保每帧最多一次 DOM 变换
 * - translate3d 强制 GPU 加速，无需 will-change 的创建/销毁开销
 */

import { useState, useRef, useCallback, useEffect } from 'react'
import { useUIStore, useBoardStore } from '@/stores'
import { saveBoardData } from '@/services'

/** 检查从 target 到 boundary 之间是否存在可滚动的祖先元素，且在指定方向上还有滚动空间 */
function findScrollableAncestor(
  target: HTMLElement,
  boundary: HTMLElement,
  deltaY: number
): HTMLElement | null {
  let el: HTMLElement | null = target
  while (el && el !== boundary) {
    // textarea 等原生表单元素自身可滚动
    const tagName = el.tagName.toLowerCase()
    if ((tagName === 'textarea' || tagName === 'select') && el.scrollHeight > el.clientHeight) {
      if (deltaY > 0 && el.scrollTop + el.clientHeight < el.scrollHeight) return el
      if (deltaY < 0 && el.scrollTop > 0) return el
    }

    const style = getComputedStyle(el)
    const overflowY = style.overflowY

    // 检查垂直方向是否可滚动
    if ((overflowY === 'auto' || overflowY === 'scroll') && el.scrollHeight > el.clientHeight) {
      if (deltaY > 0 && el.scrollTop + el.clientHeight < el.scrollHeight) return el
      if (deltaY < 0 && el.scrollTop > 0) return el
    }

    el = el.parentElement
  }
  return null
}

interface UseBoardViewportOptions {
  /** 是否为嵌入的子白板 */
  isEmbedded: boolean
  /** 依赖的 board 数据（变化时重新绑定滚轮事件） */
  boardDependency: unknown
  /** 子白板路径（用于持久化视口，仅子白板需要） */
  boardPath?: string
  /** 父白板的累计缩放值（用于校正右键拖动距离，默认 1） */
  parentAccumulatedZoom?: number
  /** 视口实时更新回调（平移/缩放过程中每帧调用，用于同步背景层等非 React 管辖的 DOM） */
  onViewportUpdate?: (viewport: { x: number; y: number; zoom: number }) => void
}

export function useBoardViewport({ isEmbedded, boardDependency, boardPath, parentAccumulatedZoom = 1, onViewportUpdate }: UseBoardViewportOptions) {
  // 全局 store
  const { 
    viewport: storeViewport, 
    setViewport: setStoreViewport, 
  } = useUIStore()
  
  // ========== 子白板本地视口 ==========
  const [localViewport, setLocalViewport] = useState({ x: 0, y: 0, zoom: 1 })
  
  // 父白板缩放 ref（供原生事件处理函数读取最新值）
  const parentZoomRef = useRef(parentAccumulatedZoom)
  useEffect(() => { parentZoomRef.current = parentAccumulatedZoom }, [parentAccumulatedZoom])
  
  // 视口更新回调 ref（避免 nativePanMove 依赖回调导致重建）
  const onViewportUpdateRef = useRef(onViewportUpdate)
  useEffect(() => { onViewportUpdateRef.current = onViewportUpdate }, [onViewportUpdate])
  
  // ========== 视口状态：本地 state + ref，防抖写入全局 store ==========
  const [viewport, setViewportLocal] = useState(isEmbedded ? localViewport : storeViewport)
  const viewportRef = useRef(viewport)
  
  useEffect(() => {
    viewportRef.current = viewport
  }, [viewport])
  
  // 根白板：同步 store 视口
  useEffect(() => {
    if (!isEmbedded) {
      setViewportLocal(storeViewport)
    }
  }, [storeViewport, isEmbedded])
  
  // 防抖写入 store（仅根白板）+ 子白板持久化
  const viewportUpdateTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  
  const updateStoreViewport = useCallback((newViewport: { x: number; y: number; zoom: number }) => {
    if (isEmbedded) {
      setLocalViewport(newViewport)
      // 子白板也持久化视口到 .board.json
      if (boardPath) {
        if (viewportUpdateTimerRef.current) {
          clearTimeout(viewportUpdateTimerRef.current)
        }
        viewportUpdateTimerRef.current = setTimeout(() => {
          // 子白板不在 currentBoard 中，需要直接保存
          import('@/services').then(({ loadBoard }) => {
            loadBoard(boardPath).then(subBoard => {
              const newBoard = { ...subBoard, viewport: newViewport }
              saveBoardData(boardPath, newBoard)
            })
          })
        }, 500)
      }
      return
    }
    if (viewportUpdateTimerRef.current) {
      clearTimeout(viewportUpdateTimerRef.current)
    }
    viewportUpdateTimerRef.current = setTimeout(() => {
      setStoreViewport(newViewport)
      // 持久化视口到 .board.json
      useBoardStore.getState().updateViewport(newViewport)
    }, 300)
  }, [setStoreViewport, isEmbedded, boardPath])
  
  // 清理防抖定时器
  useEffect(() => {
    return () => {
      if (viewportUpdateTimerRef.current) {
        clearTimeout(viewportUpdateTimerRef.current)
      }
    }
  }, [])
  
  // ========== 平移状态 ==========
  const isPanningRef = useRef(false)  // 用 ref 追踪当前是否在平移中
  const [isPanning, setIsPanning] = useState(false)
  const panStartRef = useRef({ x: 0, y: 0, startX: 0, startY: 0 })
  
  // 平移时直接操作 DOM，绕过 React 渲染管线
  const contentRef = useRef<HTMLDivElement | null>(null)
  const rafIdRef = useRef<number>(0)
  const lastPanEventRef = useRef<MouseEvent | null>(null)  // 存储最新的鼠标事件，rAF 回调中消费
  
  // ========== 容器 ref ==========
  const containerRef = useRef<HTMLDivElement>(null)
  
  // ========== 滚轮缩放（以鼠标位置为中心）==========
  useEffect(() => {
    const container = containerRef.current
    if (!container) return

    const handleWheel = (e: WheelEvent) => {
      // 检查滚轮是否发生在卡片内的可滚动区域
      const target = e.target as HTMLElement
      
      // 1. 检查悬浮预览窗口
      const previewElement = target.closest('[data-hover-preview]')
      if (previewElement) {
        const scrollable = findScrollableAncestor(target, previewElement as HTMLElement, e.deltaY)
        if (scrollable) {
          return
        }
      }
      
      // 2. 检查卡片
      const cardElement = target.closest('[data-card-name]')
      if (cardElement) {
        const scrollable = findScrollableAncestor(target, cardElement as HTMLElement, e.deltaY)
        if (scrollable) {
          // 卡片内容区可滚动，不拦截，让滚动传递给卡片内容
          return
        }
      }

      e.preventDefault()
      e.stopPropagation()
      
      const currentViewport = viewportRef.current
      const rect = container.getBoundingClientRect()
      const mouseX = e.clientX - rect.left - currentViewport.x
      const mouseY = e.clientY - rect.top - currentViewport.y
      
      const delta = e.deltaY > 0 ? 0.9 : 1.1
      const newZoom = Math.max(0.1, Math.min(3, currentViewport.zoom * delta))
      
      const scaleRatio = newZoom / currentViewport.zoom
      const newX = e.clientX - rect.left - mouseX * scaleRatio
      const newY = e.clientY - rect.top - mouseY * scaleRatio
      
      const newViewport = { x: newX, y: newY, zoom: newZoom }
      setViewportLocal(newViewport)
      updateStoreViewport(newViewport)
    }

    container.addEventListener('wheel', handleWheel, { passive: false })
    return () => {
      container.removeEventListener('wheel', handleWheel)
    }
  }, [updateStoreViewport, boardDependency])
  
  // ========== 原生鼠标移动处理（rAF 节流 + translate3d GPU 加速）==========
  // 绕过 React 合成事件系统，彻底消除合成事件创建/委托的开销
  const nativePanMove = useCallback((e: MouseEvent) => {
    if (!isPanningRef.current) return
    
    // 保存最新事件；后续 mousemove 继续更新 lastPanEventRef，但不再排队新的 rAF
    lastPanEventRef.current = e
    if (!rafIdRef.current) {
      rafIdRef.current = requestAnimationFrame(() => {
        rafIdRef.current = 0
        const latestEvent = lastPanEventRef.current
        if (!latestEvent || !isPanningRef.current) return
        
        // 计算偏移量（除以父白板缩放，子白板嵌套场景下校正距离）
        const pz = parentZoomRef.current
        const dx = (latestEvent.clientX - panStartRef.current.x) / pz
        const dy = (latestEvent.clientY - panStartRef.current.y) / pz
        const newX = panStartRef.current.startX + dx
        const newY = panStartRef.current.startY + dy
        
        // 更新 ref 中的视口位置
        viewportRef.current = { x: newX, y: newY, zoom: viewportRef.current.zoom }
        
        // translate3d 强制 GPU 合成层，无需 will-change 的反复创建/销毁
        if (contentRef.current) {
          contentRef.current.style.transform = `translate3d(${newX}px, ${newY}px, 0) scale(${viewportRef.current.zoom})`
        }
        
        // 通知外部视口已更新（用于同步背景层等非 React 管辖的 DOM）
        onViewportUpdateRef.current?.(viewportRef.current)
      })
    }
  }, [])
  
  // ========== 原生鼠标释放处理（需在 handlePanStart 之前声明）==========
  const nativePanEnd = useCallback(() => {
    // 取消待处理的 RAF
    if (rafIdRef.current) {
      cancelAnimationFrame(rafIdRef.current)
      rafIdRef.current = 0
    }
    lastPanEventRef.current = null
    
    // 移除原生监听器
    document.removeEventListener('mousemove', nativePanMove)
    document.removeEventListener('mouseup', nativePanEnd)
    
    if (!isPanningRef.current) return
    isPanningRef.current = false
    setIsPanning(false)
    
    // 更新 React 状态（只触发一次渲染，用于下次平移起点和 UI 同步）
    setViewportLocal(viewportRef.current)
    updateStoreViewport(viewportRef.current)
  }, [updateStoreViewport])
  
  // ========== 视口平移开始（右键按下）==========
  const handlePanStart = useCallback((e: React.MouseEvent) => {
    if (e.button !== 2) return
    
    // 检查是否点击了卡片（卡片有自己的右键处理）
    const target = e.target as HTMLElement
    const clickedCard = target.closest('[data-card-name]')
    if (clickedCard && containerRef.current?.contains(clickedCard)) {
      return
    }
    
    e.preventDefault()
    e.stopPropagation()
    
    isPanningRef.current = true
    setIsPanning(true)
    panStartRef.current = { x: e.clientX, y: e.clientY, startX: viewportRef.current.x, startY: viewportRef.current.y }
    
    // 获取内容区域引用，用于 DOM 直操
    contentRef.current = containerRef.current?.querySelector('[data-content-area]') as HTMLDivElement | null
    
    // 注册原生 mousemove/mouseup 监听器，绕过 React 合成事件系统
    document.addEventListener('mousemove', nativePanMove)
    document.addEventListener('mouseup', nativePanEnd)
  }, [nativePanMove, nativePanEnd])
  
  // ========== 视口平移结束（兼容 React onMouseUp / onMouseLeave）==========
  // 由于原生 mouseup 已优先触发清理，此函数设计为幂等
  const handlePanEnd = useCallback(() => {
    if (!isPanningRef.current) return
    
    // 取消待处理的 RAF
    if (rafIdRef.current) {
      cancelAnimationFrame(rafIdRef.current)
      rafIdRef.current = 0
    }
    lastPanEventRef.current = null
    
    // 移除原生监听器
    document.removeEventListener('mousemove', nativePanMove)
    document.removeEventListener('mouseup', nativePanEnd)
    
    isPanningRef.current = false
    setIsPanning(false)
    setViewportLocal(viewportRef.current)
    updateStoreViewport(viewportRef.current)
  }, [nativePanMove, nativePanEnd, updateStoreViewport])
  
  // 组件卸载时清理原生监听器，防止内存泄漏
  useEffect(() => {
    return () => {
      document.removeEventListener('mousemove', nativePanMove)
      document.removeEventListener('mouseup', nativePanEnd)
      if (rafIdRef.current) {
        cancelAnimationFrame(rafIdRef.current)
      }
    }
  }, [nativePanMove, nativePanEnd])
  
  // ========== 初始化视口（从 board 数据）==========
  const initializeViewport = useCallback((viewportData: { x: number; y: number; zoom: number }) => {
    setViewportLocal(viewportData)
    if (isEmbedded) {
      setLocalViewport(viewportData)
    } else {
      setStoreViewport(viewportData)
    }
  }, [isEmbedded, setStoreViewport])
  
  // handlePanMove 已废弃：平移由原生事件处理，不再需要 React onMouseMove
  // 保留此空函数以兼容 API 结构
  const handlePanMove = useCallback(() => {}, [])
  
  return {
    viewport,
    viewportRef,
    containerRef,
    isPanning,
    setViewportLocal,
    updateStoreViewport,
    handlePanStart,
    handlePanMove,
    handlePanEnd,
    initializeViewport,
  }
}