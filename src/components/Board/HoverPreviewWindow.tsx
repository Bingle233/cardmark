/**
 * HoverPreviewWindow - 悬浮预览窗口组件
 *
 * 功能：
 * - 紧凑卡片悬浮预览（markdown/image/text/board/kanban）
 * - 标题栏可拖动窗口位置
 * - 八向拖拽手柄改变窗口大小
 * - 窗口生成位置规避超出视口边界
 * - 支持两种定位模式：跟随白板 / 屏幕固定
 * - 支持 data-hover-preview 属性（供滚轮事件识别）
 */

import { useState, useEffect, useRef, useCallback, useMemo } from 'react'
import { createPortal } from 'react-dom'
import { CardLayout } from '@/types'
import { HoverPreviewPositionMode } from '@/stores'
import MarkdownContent from '@/components/Card/contents/MarkdownContent'
import ImageContent from '@/components/Card/contents/ImageContent'

/** 窗口默认尺寸 */
const DEFAULT_WINDOW_WIDTH = 380
const DEFAULT_WINDOW_HEIGHT = 450
/** 窗口最小尺寸 */
const MIN_WINDOW_WIDTH = 200
const MIN_WINDOW_HEIGHT = 150
/** 窗口最大尺寸 */
const MAX_WINDOW_WIDTH = 800
const MAX_WINDOW_HEIGHT = 900
/** 标题栏高度（用于计算内容区最大高度） */
const TITLE_BAR_HEIGHT = 40
const VIEWPORT_PADDING = 8

/** 缩放方向类型 */
type ResizeDirection = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw'

/** 八向缩放手柄配置 —— 边手柄覆盖整条边，角手柄 zIndex 更高以便优先响应 */
const RESIZE_HANDLES: { direction: ResizeDirection; style: React.CSSProperties; className: string }[] = [
  // 四角手柄 —— zIndex: 20，优先于边手柄
  { direction: 'nw', style: { top: -3, left: -3, width: 12, height: 12, zIndex: 20 }, className: 'cursor-nw-resize' },
  { direction: 'ne', style: { top: -3, right: -3, width: 12, height: 12, zIndex: 20 }, className: 'cursor-ne-resize' },
  { direction: 'se', style: { bottom: -3, right: -3, width: 12, height: 12, zIndex: 20 }, className: 'cursor-se-resize' },
  { direction: 'sw', style: { bottom: -3, left: -3, width: 12, height: 12, zIndex: 20 }, className: 'cursor-sw-resize' },
  // 四边手柄 —— 覆盖整条边，zIndex: 10
  { direction: 'n', style: { top: -3, left: 0, width: '100%', height: 6, zIndex: 10 }, className: 'cursor-n-resize' },
  { direction: 's', style: { bottom: -3, left: 0, width: '100%', height: 6, zIndex: 10 }, className: 'cursor-s-resize' },
  { direction: 'e', style: { right: -3, top: 0, height: '100%', width: 6, zIndex: 10 }, className: 'cursor-e-resize' },
  { direction: 'w', style: { left: -3, top: 0, height: '100%', width: 6, zIndex: 10 }, className: 'cursor-w-resize' },
]

interface HoverPreviewWindowProps {
  /** 预览的卡片数据 */
  cardData: CardLayout
  /** 初始位置（根据 positionMode 解释为白板坐标或屏幕坐标） */
  position: { x: number; y: number }
  /** 是否固定 */
  pinned: boolean
  /** 当前缩放（仅 follow-board 模式使用） */
  zoom: number
  /** 白板路径 */
  boardPath: string
  /** 定位模式 */
  positionMode: HoverPreviewPositionMode
  /** 关闭回调 */
  onClose: () => void
  /** 固定切换回调 */
  onPinToggle: () => void
  /** 鼠标进入窗口回调 */
  onMouseEnter: () => void
  /** 鼠标离开窗口回调 */
  onMouseLeave: () => void
}

/** 悬浮预览用的轻量文本预览组件 */
function HoverTextPreview({ filePath }: { filePath: string }) {
  const [content, setContent] = useState('')
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    window.electronAPI?.readTextFile(filePath).then((result: { success: boolean; content?: string }) => {
      if (result?.success && result.content) {
        setContent(result.content)
      }
    }).catch(() => setContent(''))
  }, [filePath])

  // 自动保存逻辑（带防抖，500ms 后保存）
  const handleContentChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const newContent = e.target.value
    setContent(newContent)

    // 清除之前的定时器
    if (saveTimerRef.current) {
      clearTimeout(saveTimerRef.current)
    }

    // 设置新的保存定时器
    saveTimerRef.current = setTimeout(async () => {
      try {
        await window.electronAPI?.writeTextFile(filePath, newContent)
      } catch (error) {
        console.error('自动保存文本内容失败:', error)
      }
    }, 500)
  }

  // 组件卸载时清理定时器
  useEffect(() => {
    return () => {
      if (saveTimerRef.current) {
        clearTimeout(saveTimerRef.current)
      }
    }
  }, [])

  return (
    <textarea
      className="w-full flex-1 p-3 text-sm text-cream-600 resize-none outline-none font-mono bg-transparent"
      value={content}
      onChange={handleContentChange}
      onBlur={async () => {
        // 失焦时立即保存最后一次更改
        if (saveTimerRef.current) {
          clearTimeout(saveTimerRef.current)
        }
        try {
          await window.electronAPI?.writeTextFile(filePath, content)
        } catch (error) {
          console.error('保存文本内容失败:', error)
        }
      }}
      autoFocus
    />
  )
}

export default function HoverPreviewWindow({
  cardData,
  position,
  pinned,
  zoom,
  boardPath,
  positionMode,
  onClose,
  onPinToggle,
  onMouseEnter,
  onMouseLeave,
}: HoverPreviewWindowProps) {
  // 窗口尺寸状态
  const [windowSize, setWindowSize] = useState({ width: DEFAULT_WINDOW_WIDTH, height: DEFAULT_WINDOW_HEIGHT })

  // 拖动偏移（根据模式解释为白板逻辑坐标或屏幕像素坐标）
  const [dragOffset, setDragOffset] = useState({ x: 0, y: 0 })
  const [isDragging, setIsDragging] = useState(false)
  const dragStartRef = useRef({ mouseScreenX: 0, mouseScreenY: 0, offsetStartX: 0, offsetStartY: 0 })
  const windowRef = useRef<HTMLDivElement>(null)

  // 缩放状态
  const [isResizingWindow, setIsResizing] = useState(false)
  const resizeRafRef = useRef<number | null>(null)
  const resizeStartRef = useRef<{
    mouseX: number
    mouseY: number
    width: number
    height: number
    posX: number
    posY: number
    direction: ResizeDirection
  } | null>(null)

  // 是否为屏幕固定模式
  const isFixedScreen = positionMode === 'fixed-screen'

  // 初始位置（只在 position 变化时计算）
  const initialPosition = useMemo(() => {
    if (isFixedScreen) {
      let x = position.x
      let y = position.y

      if (x + DEFAULT_WINDOW_WIDTH > window.innerWidth - VIEWPORT_PADDING) {
        x = window.innerWidth - DEFAULT_WINDOW_WIDTH - VIEWPORT_PADDING
      }
      if (x < VIEWPORT_PADDING) {
        x = VIEWPORT_PADDING
      }
      if (y + DEFAULT_WINDOW_HEIGHT > window.innerHeight - VIEWPORT_PADDING) {
        y = window.innerHeight - DEFAULT_WINDOW_HEIGHT - VIEWPORT_PADDING
      }
      if (y < VIEWPORT_PADDING) {
        y = VIEWPORT_PADDING
      }

      return { x, y }
    } else {
      return { x: position.x, y: position.y }
    }
  }, [position, isFixedScreen])

  // 最终位置 = 初始位置 + 拖动偏移
  const finalPosition = useMemo(() => {
    return {
      x: initialPosition.x + dragOffset.x,
      y: initialPosition.y + dragOffset.y,
    }
  }, [initialPosition, dragOffset])

  // 用 ref 保存最新值，供 resize 事件回调读取（避免 useCallback 闭包过期）
  const windowSizeRef = useRef(windowSize)
  windowSizeRef.current = windowSize
  const finalPositionRef = useRef(finalPosition)
  finalPositionRef.current = finalPosition
  const initialPositionRef = useRef(initialPosition)
  initialPositionRef.current = initialPosition
  const zoomRef = useRef(zoom)
  zoomRef.current = zoom
  const isFixedScreenRef = useRef(isFixedScreen)
  isFixedScreenRef.current = isFixedScreen

  // 内容区高度 = 窗口高度 - 标题栏高度
  const contentHeight = windowSize.height - TITLE_BAR_HEIGHT

  // 标题栏拖动处理
  const handleTitleMouseDown = useCallback((e: React.MouseEvent) => {
    e.preventDefault()
    e.stopPropagation()
    setIsDragging(true)
    dragStartRef.current = {
      mouseScreenX: e.clientX,
      mouseScreenY: e.clientY,
      offsetStartX: dragOffset.x,
      offsetStartY: dragOffset.y,
    }
  }, [dragOffset])

  // 标题栏拖动事件监听
  useEffect(() => {
    if (!isDragging) return

    const handleMouseMove = (e: MouseEvent) => {
      const dx = e.clientX - dragStartRef.current.mouseScreenX
      const dy = e.clientY - dragStartRef.current.mouseScreenY

      if (isFixedScreen) {
        setDragOffset({
          x: dragStartRef.current.offsetStartX + dx,
          y: dragStartRef.current.offsetStartY + dy,
        })
      } else {
        // 跟随白板模式：转换为白板逻辑坐标偏移
        setDragOffset({
          x: dragStartRef.current.offsetStartX + dx / zoom,
          y: dragStartRef.current.offsetStartY + dy / zoom,
        })
      }
    }

    const handleMouseUp = () => {
      setIsDragging(false)
    }

    window.addEventListener('mousemove', handleMouseMove)
    window.addEventListener('mouseup', handleMouseUp)
    return () => {
      window.removeEventListener('mousemove', handleMouseMove)
      window.removeEventListener('mouseup', handleMouseUp)
    }
  }, [isDragging, zoom, isFixedScreen])

  // 卡片位置变化时重置偏移（仅跟随白板模式）
  useEffect(() => {
    if (isFixedScreen) return
    setDragOffset({ x: 0, y: 0 })
  }, [position.x, position.y, isFixedScreen])

  // 缩放开始处理 —— 从 ref 读取所有动态值，依赖只保留 isFixedScreen，
  // 避免因 windowSize/finalPosition 变化导致 useCallback 重建引起闭包过期
  const handleResizeStart = useCallback((e: React.MouseEvent, direction: ResizeDirection) => {
    e.preventDefault()
    e.stopPropagation()

    // 从 ref 读取最新值，而非依赖闭包
    const ws = windowSizeRef.current
    const fp = finalPositionRef.current

    setIsResizing(true)
    resizeStartRef.current = {
      mouseX: e.clientX,
      mouseY: e.clientY,
      width: ws.width,
      height: ws.height,
      posX: fp.x,
      posY: fp.y,
      direction,
    }

    const handleMouseMove = (moveEvent: MouseEvent) => {
      if (!resizeStartRef.current) return

      const start = resizeStartRef.current
      const currentZoom = zoomRef.current
      const currentIsFixed = isFixedScreenRef.current

      // 跟随白板模式下，鼠标偏移需除以 zoom 转换为逻辑坐标
      const rawDx = moveEvent.clientX - start.mouseX
      const rawDy = moveEvent.clientY - start.mouseY
      const deltaX = currentIsFixed ? rawDx : rawDx / currentZoom
      const deltaY = currentIsFixed ? rawDy : rawDy / currentZoom
      const dir = start.direction

      let newWidth = start.width
      let newHeight = start.height
      let newX = start.posX
      let newY = start.posY

      // 水平方向缩放
      if (dir.includes('e')) {
        newWidth = Math.min(MAX_WINDOW_WIDTH, Math.max(MIN_WINDOW_WIDTH, start.width + deltaX))
      } else if (dir.includes('w')) {
        const proposedWidth = start.width - deltaX
        if (proposedWidth >= MIN_WINDOW_WIDTH) {
          newWidth = Math.min(MAX_WINDOW_WIDTH, proposedWidth)
          newX = start.posX + deltaX
        } else {
          newWidth = MIN_WINDOW_WIDTH
          newX = start.posX + (start.width - MIN_WINDOW_WIDTH)
        }
      }

      // 垂直方向缩放
      if (dir.includes('s')) {
        newHeight = Math.min(MAX_WINDOW_HEIGHT, Math.max(MIN_WINDOW_HEIGHT, start.height + deltaY))
      } else if (dir.includes('n')) {
        const proposedHeight = start.height - deltaY
        if (proposedHeight >= MIN_WINDOW_HEIGHT) {
          newHeight = Math.min(MAX_WINDOW_HEIGHT, proposedHeight)
          newY = start.posY + deltaY
        } else {
          newHeight = MIN_WINDOW_HEIGHT
          newY = start.posY + (start.height - MIN_WINDOW_HEIGHT)
        }
      }

      // 使用 RAF 优化性能
      if (!resizeRafRef.current) {
        resizeRafRef.current = requestAnimationFrame(() => {
          setWindowSize({ width: newWidth, height: newHeight })
          // n/w 方向缩放时需同步更新位置偏移
          if (newX !== start.posX || newY !== start.posY) {
            const currentInitialPos = initialPositionRef.current
            setDragOffset({
              x: newX - currentInitialPos.x,
              y: newY - currentInitialPos.y,
            })
          }
          resizeRafRef.current = null
        })
      }
    }

    const handleMouseUp = (upEvent: MouseEvent) => {
      // 取消待处理的 RAF
      if (resizeRafRef.current) {
        cancelAnimationFrame(resizeRafRef.current)
        resizeRafRef.current = null
      }

      // 最终尺寸更新
      if (resizeStartRef.current) {
        const start = resizeStartRef.current
        const currentZoom = zoomRef.current
        const currentIsFixed = isFixedScreenRef.current

        const rawDx = upEvent.clientX - start.mouseX
        const rawDy = upEvent.clientY - start.mouseY
        const deltaX = currentIsFixed ? rawDx : rawDx / currentZoom
        const deltaY = currentIsFixed ? rawDy : rawDy / currentZoom
        const dir = start.direction

        let finalWidth = start.width
        let finalHeight = start.height
        let finalX = start.posX
        let finalY = start.posY

        if (dir.includes('e')) {
          finalWidth = Math.min(MAX_WINDOW_WIDTH, Math.max(MIN_WINDOW_WIDTH, start.width + deltaX))
        } else if (dir.includes('w')) {
          const proposedWidth = start.width - deltaX
          if (proposedWidth >= MIN_WINDOW_WIDTH) {
            finalWidth = Math.min(MAX_WINDOW_WIDTH, proposedWidth)
            finalX = start.posX + deltaX
          } else {
            finalWidth = MIN_WINDOW_WIDTH
            finalX = start.posX + (start.width - MIN_WINDOW_WIDTH)
          }
        }

        if (dir.includes('s')) {
          finalHeight = Math.min(MAX_WINDOW_HEIGHT, Math.max(MIN_WINDOW_HEIGHT, start.height + deltaY))
        } else if (dir.includes('n')) {
          const proposedHeight = start.height - deltaY
          if (proposedHeight >= MIN_WINDOW_HEIGHT) {
            finalHeight = Math.min(MAX_WINDOW_HEIGHT, proposedHeight)
            finalY = start.posY + deltaY
          } else {
            finalHeight = MIN_WINDOW_HEIGHT
            finalY = start.posY + (start.height - MIN_WINDOW_HEIGHT)
          }
        }

        setWindowSize({ width: finalWidth, height: finalHeight })
        if (finalX !== start.posX || finalY !== start.posY) {
          setDragOffset({
            x: finalX - initialPositionRef.current.x,
            y: finalY - initialPositionRef.current.y,
          })
        }
      }

      setIsResizing(false)
      resizeStartRef.current = null
      document.removeEventListener('mousemove', handleMouseMove)
      document.removeEventListener('mouseup', handleMouseUp)
    }

    document.addEventListener('mousemove', handleMouseMove)
    document.addEventListener('mouseup', handleMouseUp)
  }, []) // 依赖为空 —— 所有动态值通过 ref 读取

  // 清理 RAF
  useEffect(() => {
    return () => {
      if (resizeRafRef.current) {
        cancelAnimationFrame(resizeRafRef.current)
      }
    }
  }, [])

  const displayName = cardData.annotation?.label || cardData.name.replace(/\.[^.]+$/, '')

  // 窗口内容组件（两种模式共用）
  const windowContent = (
    <div
      ref={windowRef}
      data-hover-preview
      className={`bg-cream-50 rounded-lg shadow-xl border border-ui-border overflow-hidden relative flex flex-col${isResizingWindow ? ' select-none' : ''}`}
      style={{ width: windowSize.width, height: windowSize.height }}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
    >
      {/* 标题栏 - 可拖动 */}
      <div
        className="flex items-center px-3 py-2 border-b border-ui-border bg-cream-100 shrink-0 cursor-move select-none"
        onMouseDown={handleTitleMouseDown}
      >
        {/* 左侧：固定按钮 */}
        <button
          onClick={(e) => { e.stopPropagation(); onPinToggle() }}
          className={`
            p-1 rounded transition-colors flex-shrink-0
            ${pinned ? 'bg-primary-500 text-white' : 'text-cream-400 hover:bg-cream-200'}
          `}
          title={pinned ? '取消固定' : '固定窗口'}
        >
          <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="12" y1="17" x2="12" y2="22" /><path d="M5 17h14v-1.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V6h1a2 2 0 0 0 0-4H8a2 2 0 0 0 0 4h1v4.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24Z" /></svg>
        </button>
        {/* 中间：标题（居中显示） */}
        <div className="flex-1 text-center min-w-0 px-2">
          <span className="font-medium text-sm text-cream-600 truncate block">
            {displayName}
          </span>
        </div>
        {/* 右侧：关闭按钮 */}
        <button
          onClick={(e) => { e.stopPropagation(); onClose() }}
          className="p-1 text-cream-400 hover:bg-cream-200 rounded transition-colors flex-shrink-0"
          title="关闭"
        >
          <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" /></svg>
        </button>
      </div>

      {/* 内容区域 —— flex-1 填满标题栏以外的剩余空间，flex flex-col 让子元素也能用 flex-1 撑满 */}
      <div className="overflow-auto flex-1 flex flex-col" style={{ maxHeight: contentHeight }}>
        {cardData.type === 'markdown' && (
          <MarkdownContent
            cardId={cardData.name}
            filePath={`${boardPath}/${cardData.name}`}
            defaultEditable={true}
          />
        )}

        {cardData.type === 'image' && (
          <ImageContent
            cardId={cardData.name}
            filePath={`${boardPath}/${cardData.name}`}
          />
        )}

        {cardData.type === 'text' && (
          <HoverTextPreview
            filePath={`${boardPath}/${cardData.name}`}
          />
        )}

        {(cardData.type === 'board' || cardData.type === 'kanban') && (
          <div className="flex flex-col items-center justify-center py-8 text-cream-400">
            <span className="text-sm">
              {cardData.type === 'board' ? '子白板容器' : '看板容器'}
            </span>
            <span className="text-xs text-cream-300 mt-1">请在主界面中查看</span>
          </div>
        )}
      </div>

      {/* 八向缩放手柄 —— 尺寸由内联 style 控制，边手柄覆盖整条边 */}
      {RESIZE_HANDLES.map(({ direction, style, className }) => (
        <div
          key={direction}
          className={`absolute ${className}`}
          style={style}
          onMouseDown={(e) => handleResizeStart(e, direction)}
        />
      ))}
    </div>
  )

  // 屏幕固定模式：使用 Portal 渲染到 body，确保 position:fixed 相对于视口
  if (isFixedScreen) {
    return createPortal(
      <div
        style={{
          position: 'fixed',
          left: finalPosition.x,
          top: finalPosition.y,
          zIndex: 1000,
        }}
      >
        {windowContent}
      </div>,
      document.body
    )
  }

  // 跟随白板模式：渲染在白板容器内，使用 transform 抵消缩放
  return (
    <div
      style={{
        position: 'absolute',
        left: finalPosition.x,
        top: finalPosition.y,
        transform: `scale(${1 / zoom})`,
        transformOrigin: 'top left',
        zIndex: 1000,
      }}
    >
      {windowContent}
    </div>
  )
}
