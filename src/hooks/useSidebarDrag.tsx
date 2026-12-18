/**
 * useSidebarDrag - 侧边栏文件拖拽 Hook（统一版）
 * 
 * 核心变化：
 * - 阈值检测后，调用 useBoardDrag 的 startExternalDrag 注入
 * - 不再自己处理 mousemove/mouseup 的落点计算
 * - 所有坐标系统由 useBoardDrag 统一接管
 */

import { useRef, useEffect } from 'react'
import { useUIStore } from '@/stores'
import type { ExternalDragParams } from './useBoardDrag'

/** 拖拽阈值（像素） */
const DRAG_THRESHOLD = 5

interface UseSidebarDragOptions {
  /** useBoardDrag 的外部拖拽注入方法 */
  startExternalDrag: (params: ExternalDragParams) => void
  /** 当前白板的源容器累计缩放 */
  sourceAccumulatedZoom: number
  /** 是否启用（默认 true，嵌套白板应设为 false） */
  enabled?: boolean
}

export function useSidebarDrag({
  startExternalDrag,
  sourceAccumulatedZoom,
  enabled = true,
}: UseSidebarDragOptions) {
  const sidebarDrag = useUIStore((s) => s.sidebarDrag)
  const endSidebarDrag = useUIStore((s) => s.endSidebarDrag)

  // 跟踪是否已经注入到 useBoardDrag
  const injectedRef = useRef(false)
  
  // 监听 sidebarDrag 变化来重置注入标记
  const prevSidebarDragRef = useRef(sidebarDrag)
  useEffect(() => {
    if (!sidebarDrag && prevSidebarDragRef.current) {
      // sidebarDrag 从有到无（可能是 useBoardDrag 的 mouseup 处理中调用了 endSidebarDrag）
      injectedRef.current = false
    }
    prevSidebarDragRef.current = sidebarDrag
  }, [sidebarDrag])

  // ========== 阈值检测 + 注入 useBoardDrag ==========
  useEffect(() => {
    // 如果未启用，不注册事件监听器
    if (!enabled) return
    
    const handleMouseMove = (e: MouseEvent) => {
      const pendingDrag = useUIStore.getState().sidebarDrag
      if (!pendingDrag) return
      
      // 如果已经注入到 useBoardDrag，不再处理
      if (injectedRef.current) return
      
      const dx = Math.abs(e.clientX - pendingDrag.mouseX)
      const dy = Math.abs(e.clientY - pendingDrag.mouseY)
      
      if (dx > DRAG_THRESHOLD || dy > DRAG_THRESHOLD) {
        // 注入 useBoardDrag（startExternalDrag 会创建幽灵元素）
        // 使用侧边栏项的实际大小和实际偏移
        injectedRef.current = true
        startExternalDrag({
          draggedId: pendingDrag.fileName,
          label: pendingDrag.fileName.replace(/\.[^.]+$/, ''),
          cardType: pendingDrag.fileType,
          displayMode: 'compact',
          logicalWidth: pendingDrag.itemWidth,
          logicalHeight: pendingDrag.itemHeight,
          sourceContainerId: '',  // 侧边栏无源容器
          mouseX: e.clientX,
          mouseY: e.clientY,
          // 使用实际的偏移量
          offsetX: pendingDrag.offsetX,
          offsetY: pendingDrag.offsetY,
          screenWidth: pendingDrag.itemWidth,
          screenHeight: pendingDrag.itemHeight,
          isFromSidebar: {
            fileName: pendingDrag.fileName,
            fileType: pendingDrag.fileType,
            filePath: pendingDrag.filePath,
          },
        })
      }
    }
    
    const handleMouseUp = () => {
      const pendingDrag = useUIStore.getState().sidebarDrag
      
      // 如果已经注入到 useBoardDrag，mouseup 由 useBoardDrag 处理
      if (injectedRef.current) return
      
      // 没有超过阈值就松开了 — 直接清理
      if (pendingDrag) {
        endSidebarDrag()
      }
    }

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && injectedRef.current) {
        // Escape 取消时，useBoardDrag 会处理清理（包括调用 endSidebarDrag）
        injectedRef.current = false
      }
    }
    
    document.addEventListener('mousemove', handleMouseMove)
    document.addEventListener('mouseup', handleMouseUp)
    document.addEventListener('keydown', handleKeyDown)
    
    return () => {
      document.removeEventListener('mousemove', handleMouseMove)
      document.removeEventListener('mouseup', handleMouseUp)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [startExternalDrag, endSidebarDrag, sourceAccumulatedZoom, enabled])

  return {
    /** 侧边栏拖拽是否已激活 */
    isDragging: !!sidebarDrag,
  }
}
