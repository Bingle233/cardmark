import { useRef, useEffect, useState, useCallback } from 'react'
import { useBoardStore, useUIStore } from '@/stores'

interface MiniMapProps {
  /** 白板容器的 ref，用于获取实际尺寸 */
  containerRef: React.RefObject<HTMLDivElement | null>
}

/** 小地图组件 */
export default function MiniMap({ containerRef }: MiniMapProps) {
  const { currentBoard } = useBoardStore()
  const { viewport, setViewport } = useUIStore()
  const canvasRef = useRef<HTMLCanvasElement>(null)
  
  const MAP_WIDTH = 200
  const MAP_HEIGHT = 150
  const PADDING = 20
  
  // 容器尺寸状态（响应式）
  const [containerSize, setContainerSize] = useState({ width: 800, height: 600 })
  
  // 监听容器尺寸变化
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
    
    // 使用 ResizeObserver 监听容器尺寸变化
    const observer = new ResizeObserver(updateSize)
    if (containerRef.current) {
      observer.observe(containerRef.current)
    }
    
    return () => observer.disconnect()
  }, [containerRef])
  
  // 计算边界
  const getBounds = useCallback(() => {
    if (!currentBoard || currentBoard.cards.length === 0) {
      return { minX: 0, minY: 0, maxX: 1000, maxY: 800 }
    }
    
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity
    for (const card of currentBoard.cards) {
      minX = Math.min(minX, card.x)
      minY = Math.min(minY, card.y)
      maxX = Math.max(maxX, card.x + card.width)
      maxY = Math.max(maxY, card.y + card.height)
    }
    
    return {
      minX: minX - PADDING,
      minY: minY - PADDING,
      maxX: maxX + PADDING,
      maxY: maxY + PADDING,
    }
  }, [currentBoard])
  
  // 绘制小地图
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || !currentBoard) return
    
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    
    const bounds = getBounds()
    const scaleX = MAP_WIDTH / (bounds.maxX - bounds.minX)
    const scaleY = MAP_HEIGHT / (bounds.maxY - bounds.minY)
    const scale = Math.min(scaleX, scaleY)
    
    // 清空画布
    ctx.clearRect(0, 0, MAP_WIDTH, MAP_HEIGHT)
    
    // 绘制背景
    ctx.fillStyle = '#f3f4f6'
    ctx.fillRect(0, 0, MAP_WIDTH, MAP_HEIGHT)
    
    // 绘制卡片
    ctx.fillStyle = '#d1d5db'
    for (const card of currentBoard.cards) {
      const x = (card.x - bounds.minX) * scale
      const y = (card.y - bounds.minY) * scale
      const w = card.width * scale
      const h = card.height * scale
      ctx.fillRect(x, y, w, h)
    }
    
    // 绘制视口
    ctx.strokeStyle = '#8b7355'
    ctx.lineWidth = 2
    
    const containerWidth = containerSize.width
    const containerHeight = containerSize.height
    
    const viewX = (-viewport.x / viewport.zoom - bounds.minX) * scale
    const viewY = (-viewport.y / viewport.zoom - bounds.minY) * scale
    const viewW = (containerWidth / viewport.zoom) * scale
    const viewH = (containerHeight / viewport.zoom) * scale
    
    ctx.strokeRect(viewX, viewY, viewW, viewH)
  }, [currentBoard, viewport, containerSize, getBounds])
  
  // 点击跳转
  const handleClick = (e: React.MouseEvent) => {
    const canvas = canvasRef.current
    if (!canvas || !currentBoard) return
    
    const rect = canvas.getBoundingClientRect()
    const x = e.clientX - rect.left
    const y = e.clientY - rect.top
    
    const bounds = getBounds()
    const scaleX = MAP_WIDTH / (bounds.maxX - bounds.minX)
    const scaleY = MAP_HEIGHT / (bounds.maxY - bounds.minY)
    const scale = Math.min(scaleX, scaleY)
    
    // 计算目标位置
    const targetX = x / scale + bounds.minX
    const targetY = y / scale + bounds.minY
    
    // 更新视口（以点击位置为中心）
    const containerWidth = containerSize.width
    const containerHeight = containerSize.height
    setViewport({
      x: -targetX * viewport.zoom + containerWidth / 2,
      y: -targetY * viewport.zoom + containerHeight / 2,
      zoom: viewport.zoom,
    })
  }
  
  if (!currentBoard) return null
  
  return (
    <div className="bg-cream-50 rounded-lg shadow-lg overflow-hidden border border-ui-border">
      <canvas
        ref={canvasRef}
        width={MAP_WIDTH}
        height={MAP_HEIGHT}
        className="cursor-pointer"
        onClick={handleClick}
      />
    </div>
  )
}
