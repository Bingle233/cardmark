/**
 * LinkAnchor - 连线锚点组件
 * 
 * 功能：
 * - 渲染在卡片四边中点的锚点小圆点
 * - 卡片选中时始终显示，非选中时 hover 显示
 * - 从锚点 mousedown 开始拖拽创建连线
 * 
 * 注意：锚点组件放在卡片 div 外部（和右键菜单同级），
 * 不受卡片 overflow-hidden 影响，通过绝对定位到白板坐标实现正确位置
 */

import { useCallback, useState, useRef } from 'react'
import { AnchorDirection } from '@/types/link'

interface LinkAnchorProps {
  /** 卡片名称 */
  cardName: string
  /** 卡片是否选中 */
  isSelected: boolean
  /** 卡片是否被 hover */
  isHovered: boolean
  /** 卡片 X 坐标（白板逻辑坐标） */
  cardX: number
  /** 卡片 Y 坐标（白板逻辑坐标） */
  cardY: number
  /** 卡片宽度 */
  cardWidth: number
  /** 卡片实际显示高度 */
  cardHeight: number
  /** 开始创建连线 */
  onStartLink: (cardName: string, direction: AnchorDirection) => void
}

/**
 * 四个锚点的方向和定位计算
 * 锚点圆点中心位于卡片边缘（一半在内一半在外）
 * 容器尺寸 16px，圆点中心在容器中心（偏移 8px）
 */
const ANCHOR_CONFIGS: { direction: AnchorDirection; getPosition: (x: number, y: number, w: number, h: number) => React.CSSProperties }[] = [
  { direction: 'top',    getPosition: (x, y, w, _h) => ({ left: x + w / 2, top: y - 8, transform: 'translateX(-50%)' }) },
  { direction: 'bottom', getPosition: (x, y, w, h)  => ({ left: x + w / 2, top: y + h - 8, transform: 'translateX(-50%)' }) },
  { direction: 'left',   getPosition: (x, y, _w, h) => ({ left: x - 8, top: y + h / 2, transform: 'translateY(-50%)' }) },
  { direction: 'right',  getPosition: (x, y, w, h)  => ({ left: x + w - 8, top: y + h / 2, transform: 'translateY(-50%)' }) },
]

export default function LinkAnchor({ cardName, isSelected, isHovered, cardX, cardY, cardWidth, cardHeight, onStartLink }: LinkAnchorProps) {
  // 锚点自身的 hover 状态（支持悬浮锚点时也显示锚点）
  const [isAnchorHovered, setIsAnchorHovered] = useState(false)
  const hoverCountRef = useRef(0)
  
  const handleMouseDown = useCallback((e: React.MouseEvent, direction: AnchorDirection) => {
    e.preventDefault()
    e.stopPropagation() // 防止触发卡片拖拽
    onStartLink(cardName, direction)
  }, [cardName, onStartLink])
  
  const handleAnchorEnter = useCallback(() => {
    hoverCountRef.current++
    setIsAnchorHovered(true)
  }, [])
  
  const handleAnchorLeave = useCallback(() => {
    hoverCountRef.current--
    if (hoverCountRef.current <= 0) {
      hoverCountRef.current = 0
      setIsAnchorHovered(false)
    }
  }, [])
  
  const showAnchors = isSelected || isHovered || isAnchorHovered
  
  return (
    <>
      {ANCHOR_CONFIGS.map(({ direction, getPosition }) => (
        <div
          key={direction}
          className={`
            absolute z-[110]
            w-4 h-4 flex items-center justify-center
            transition-opacity duration-150
            ${showAnchors ? 'opacity-100' : 'opacity-0 pointer-events-none'}
          `}
          style={{ 
            ...getPosition(cardX, cardY, cardWidth, cardHeight), 
            cursor: 'crosshair',
          }}
          onMouseEnter={handleAnchorEnter}
          onMouseLeave={handleAnchorLeave}
          onMouseDown={(e) => handleMouseDown(e, direction)}
          title="拖拽创建连线"
        >
          {/* 视觉锚点 - 银灰色 */}
          <div
            className={`
              rounded-full bg-cream-400
              transition-all duration-150
              ${isSelected 
                ? 'w-2.5 h-2.5 hover:w-3 hover:h-3 hover:bg-cream-500' 
                : 'w-2 h-2 hover:w-3 hover:h-3 hover:bg-cream-500'
              }
            `}
          />
        </div>
      ))}
    </>
  )
}
