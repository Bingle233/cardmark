/**
 * CardLinks - 卡片连线组件
 * 
 * 功能：
 * - 渲染卡片之间的连线（贝塞尔曲线 + 箭头）
 * - 连线创建时的引导线（贝塞尔曲线，白板逻辑坐标）
 * - 右键删除连线
 */

import { useState, useEffect, useRef, memo, useId } from 'react'
import { useBoardStore, useUIStore } from '@/stores'
import { CardLayout, CardLink, AnchorDirection, COMPACT_HEIGHT } from '@/types'
import { normalizePath } from '@/utils'

interface CardLinksProps {
  cards: CardLayout[]
  /** 连线数据（不传则从 currentBoard 读取） */
  links?: CardLink[]
  /** 当前白板路径（用于判断连线引导线是否属于本白板） */
  boardPath?: string
  /** 当前白板累计缩放（含父级），用于右键菜单坐标换算和反向缩放 */
  accumulatedZoom?: number
  /** 删除连线实现（嵌入子白板传本地实现；不传则使用 store） */
  onDeleteLink?: (linkId: string) => void
}

/** 获取卡片的实际显示高度（紧凑模式使用 COMPACT_HEIGHT） */
function getDisplayHeight(card: CardLayout): number {
  return card.displayMode === 'compact' ? COMPACT_HEIGHT : card.height
}

/**
 * 根据锚点方向计算锚点在白板逻辑坐标中的位置
 * 返回锚点圆点中心位置（位于卡片边缘）
 */
function getAnchorPosition(card: CardLayout, direction: AnchorDirection) {
  const h = getDisplayHeight(card)
  switch (direction) {
    case 'top':    return { x: card.x + card.width / 2, y: card.y }
    case 'bottom': return { x: card.x + card.width / 2, y: card.y + h }
    case 'left':   return { x: card.x, y: card.y + h / 2 }
    case 'right':  return { x: card.x + card.width, y: card.y + h / 2 }
  }
}

/** 计算从卡片中心到边缘的交点 */
function getEdgePoint(
  center: { x: number; y: number },
  width: number,
  height: number,
  target: { x: number; y: number }
) {
  const dx = target.x - center.x
  const dy = target.y - center.y
  const angle = Math.atan2(dy, dx)

  const halfW = width / 2
  const halfH = height / 2

  const absCos = Math.abs(Math.cos(angle))
  const absSin = Math.abs(Math.sin(angle))

  let edgeX: number, edgeY: number

  if (halfW * absSin <= halfH * absCos) {
    edgeX = center.x + halfW * Math.sign(dx)
    edgeY = center.y + halfW * Math.tan(angle) * Math.sign(dx)
  } else {
    edgeY = center.y + halfH * Math.sign(dy)
    edgeX = center.x + halfH / Math.tan(angle) * Math.sign(dy)
  }

  return { x: edgeX, y: edgeY }
}

/** 根据目标位置推断最近的锚点方向 */
function inferAnchorDirection(
  card: CardLayout,
  target: { x: number; y: number }
): AnchorDirection {
  const h = getDisplayHeight(card)
  const cx = card.x + card.width / 2
  const cy = card.y + h / 2
  const dx = target.x - cx
  const dy = target.y - cy
  const angle = Math.atan2(dy, dx) * 180 / Math.PI

  if (angle >= -45 && angle < 45) return 'right'
  if (angle >= 45 && angle < 135) return 'bottom'
  if (angle >= 135 || angle < -135) return 'left'
  return 'top'
}

/** 锚点方向的偏移向量 */
const DIR_OFFSET: Record<AnchorDirection, { x: number; y: number }> = {
  top:    { x: 0, y: -1 },
  bottom: { x: 0, y: 1 },
  left:   { x: -1, y: 0 },
  right:  { x: 1, y: 0 },
}

/**
 * 计算三次贝塞尔曲线的控制点
 * 
 * 规则：控制点从锚点沿方向延伸，偏移距离 = 两点距离的 40% 和 50px 取较大值
 */
function getBezierControlPoints(
  from: { x: number; y: number },
  to: { x: number; y: number },
  fromDir: AnchorDirection,
  toDir: AnchorDirection
) {
  const dist = Math.sqrt((to.x - from.x) ** 2 + (to.y - from.y) ** 2)
  const offset = Math.max(dist * 0.4, 50)

  const cp1 = {
    x: from.x + DIR_OFFSET[fromDir].x * offset,
    y: from.y + DIR_OFFSET[fromDir].y * offset,
  }
  const cp2 = {
    x: to.x + DIR_OFFSET[toDir].x * offset,
    y: to.y + DIR_OFFSET[toDir].y * offset,
  }

  return { cp1, cp2 }
}

/** 生成贝塞尔曲线的 SVG path d 属性 */
function bezierPath(
  from: { x: number; y: number },
  to: { x: number; y: number },
  fromDir: AnchorDirection,
  toDir: AnchorDirection
): string {
  const { cp1, cp2 } = getBezierControlPoints(from, to, fromDir, toDir)
  return `M ${from.x} ${from.y} C ${cp1.x} ${cp1.y} ${cp2.x} ${cp2.y} ${to.x} ${to.y}`
}

/** 计算连线的起终点和方向 */
function getLinkEndpoints(
  fromCard: CardLayout,
  toCard: CardLayout,
  fromAnchor: AnchorDirection | undefined,
  toAnchor: AnchorDirection | undefined
) {
  const fromH = getDisplayHeight(fromCard)
  const toH = getDisplayHeight(toCard)
  const fromCenter = { x: fromCard.x + fromCard.width / 2, y: fromCard.y + fromH / 2 }
  const toCenter = { x: toCard.x + toCard.width / 2, y: toCard.y + toH / 2 }

  let from: { x: number; y: number }
  let effectiveFromDir: AnchorDirection
  if (fromAnchor) {
    from = getAnchorPosition(fromCard, fromAnchor)
    effectiveFromDir = fromAnchor
  } else {
    from = getEdgePoint(fromCenter, fromCard.width, fromH, toCenter)
    effectiveFromDir = inferAnchorDirection(fromCard, toCenter)
  }

  let to: { x: number; y: number }
  let effectiveToDir: AnchorDirection
  if (toAnchor) {
    to = getAnchorPosition(toCard, toAnchor)
    effectiveToDir = toAnchor
  } else {
    to = getEdgePoint(toCenter, toCard.width, toH, fromCenter)
    effectiveToDir = inferAnchorDirection(toCard, fromCenter)
  }

  return { from, to, fromDir: effectiveFromDir, toDir: effectiveToDir }
}

/** 计算连线路径（贝塞尔曲线） */
function calculateLinkPath(
  fromCard: CardLayout,
  toCard: CardLayout,
  fromAnchor: AnchorDirection | undefined,
  toAnchor: AnchorDirection | undefined
): string {
  const { from, to, fromDir, toDir } = getLinkEndpoints(fromCard, toCard, fromAnchor, toAnchor)
  return bezierPath(from, to, fromDir, toDir)
}

/** 卡片连线组件 - 支持贝塞尔曲线、箭头、引导线、右键删除 */
export default memo(CardLinks)

function CardLinks({ cards, links: linksProp, boardPath, accumulatedZoom, onDeleteLink }: CardLinksProps) {
  const { currentBoard, deleteLink } = useBoardStore()
  const { isCreatingLink, linkStartCard, linkStartBoardPath, linkStartAnchor, linkMousePos } = useUIStore()
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; linkId: string } | null>(null)
  const menuRef = useRef<HTMLDivElement>(null)

  // 每个 CardLinks 实例使用独立的 marker id，避免多个白板同时渲染时 id 冲突
  const markerBaseId = useId().replace(/:/g, '')
  const arrowId = `cardmark-arrow-${markerBaseId}`
  const guideArrowId = `cardmark-arrow-guide-${markerBaseId}`

  const links = linksProp ?? currentBoard?.links ?? []
  const deleteLinkFn = onDeleteLink ?? deleteLink
  const effectiveZoom = accumulatedZoom || 1

  // 只有发起连线的白板才显示引导线；嵌入子白板各自使用自己的路径与坐标
  const activeBoardPath = normalizePath(boardPath || currentBoard?.path || '')
  const isLinkSourceBoard = isCreatingLink && (
    linkStartBoardPath
      ? normalizePath(linkStartBoardPath) === activeBoardPath
      : normalizePath(currentBoard?.path || '') === activeBoardPath
  )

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

  // 计算引导线（连线创建中，使用白板逻辑坐标）
  const guideLine = (() => {
    if (!isLinkSourceBoard || !linkStartCard) return null

    const startCard = cards.find(c => c.name === linkStartCard)
    if (!startCard) return null

    const startH = getDisplayHeight(startCard)
    const toPos = linkMousePos || { x: startCard.x + startCard.width / 2, y: startCard.y + startH / 2 }

    // 起点位置
    let from: { x: number; y: number }
    let fromDir: AnchorDirection
    if (linkStartAnchor) {
      from = getAnchorPosition(startCard, linkStartAnchor)
      fromDir = linkStartAnchor
    } else {
      const fromCenter = { x: startCard.x + startCard.width / 2, y: startCard.y + startH / 2 }
      from = getEdgePoint(fromCenter, startCard.width, startH, toPos)
      fromDir = inferAnchorDirection(startCard, toPos)
    }

    // 终点方向：从终点朝向起点
    const toDir = inferAnchorDirection({ x: toPos.x - 50, y: toPos.y - 50, width: 100, height: 100 } as CardLayout, from)

    const path = bezierPath(from, toPos, fromDir, toDir)

    return { path }
  })()

  // 右键菜单位置（白板逻辑坐标）
  const contextMenuStyle = contextMenu ? {
    position: 'absolute' as const,
    left: contextMenu.x,
    top: contextMenu.y,
    transform: `scale(${1 / effectiveZoom})`,
    transformOrigin: 'top left' as const,
    zIndex: 200,
  } : null

  return (
    <>
      <svg
        className="absolute"
        style={{
          zIndex: 9998,
          left: 0,
          top: 0,
          width: 1,
          height: 1,
          overflow: 'visible',
        }}
      >
        {/* SVG 箭头 marker 定义 */}
        <defs>
          <marker
            id={arrowId}
            markerWidth="10"
            markerHeight="7"
            refX="9"
            refY="3.5"
            orient="auto"
            markerUnits="strokeWidth"
          >
            <polygon points="0 0, 10 3.5, 0 7" fill="#a09880" />
          </marker>
          {/* 引导线用的半透明箭头 */}
          <marker
            id={guideArrowId}
            markerWidth="10"
            markerHeight="7"
            refX="9"
            refY="3.5"
            orient="auto"
            markerUnits="strokeWidth"
          >
            <polygon points="0 0, 10 3.5, 0 7" fill="#c4b998" />
          </marker>
        </defs>
        
        {/* 渲染已有连线 */}
        {links.map(link => {
          const fromCard = cards.find(c => c.name === link.fromCard)
          const toCard = cards.find(c => c.name === link.toCard)
          if (!fromCard || !toCard) return null

          const path = calculateLinkPath(fromCard, toCard, link.fromAnchor, link.toAnchor)
          // 连线统一使用银灰色，忽略存储的颜色值
          const color = '#a09880'
          const style = link.style || 'solid'

          return (
            <g key={link.id}>
              {/* 透明的粗线用于更容易点击 */}
              <path
                d={path}
                stroke="transparent"
                strokeWidth="20"
                fill="none"
                className="cursor-pointer pointer-events-auto"
                onContextMenu={(e) => {
                  e.preventDefault()
                  e.stopPropagation()
                  
                  // 参考卡片右键菜单：计算鼠标相对于 SVG 原点的白板逻辑坐标偏移
                  // svgRect 已经包含了 viewport 偏移，所以只需 (clientXY - rect) / zoom
                  const svg = e.currentTarget.closest('svg')!
                  const svgRect = svg.getBoundingClientRect()
                  const logicalX = (e.clientX - svgRect.left) / effectiveZoom + 10
                  const logicalY = (e.clientY - svgRect.top) / effectiveZoom + 10
                  
                  setContextMenu({ x: logicalX, y: logicalY, linkId: link.id })
                }}
              />
              {/* 可见的连线 */}
              <path
                d={path}
                stroke={color}
                strokeWidth="2"
                fill="none"
                strokeDasharray={style === 'dashed' ? '5,5' : 'none'}
                markerEnd={`url(#${arrowId})`}
                className="transition-all duration-150 pointer-events-none"
              />
            </g>
          )
        })}
        
        {/* 连线创建引导线（贝塞尔曲线） */}
        {guideLine && (
          <path
            d={guideLine.path}
            stroke="#c4b998"
            strokeWidth="3"
            fill="none"
            strokeDasharray="8,4"
            markerEnd={`url(#${guideArrowId})`}
            className="pointer-events-none"
            opacity={0.8}
          />
        )}
      </svg>
      
      {/* 右键菜单 — 使用白板逻辑坐标定位，参考卡片右键菜单 */}
      {contextMenu && contextMenuStyle && (
        <div 
          ref={menuRef}
          className="absolute z-50 bg-cream-50 border border-ui-border rounded-lg shadow-dropdown py-1 min-w-[120px]"
          style={contextMenuStyle}
          onClick={(e) => e.stopPropagation()}
        >
          <button
            onClick={() => {
              deleteLinkFn(contextMenu.linkId)
              setContextMenu(null)
            }}
            className="w-full px-3 py-1.5 text-left text-sm text-danger-500 hover:bg-danger-50 flex items-center gap-2"
          >
            <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="3 6 5 6 21 6" /><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" /></svg>
            删除连线
          </button>
        </div>
      )}
    </>
  )
}
