/**
 * dragUtils - 拖拽计算工具函数
 * 
 * 功能：
 * - 几何计算
 * - 容器查找
 * - 位置计算（跨容器坐标转换）
 * - 嵌套检测
 * - 累积缩放计算（DOM 遍历方式）
 * 
 * 设计原则：
 * - DOM 遍历优先：通过 parentElement 向上遍历 DOM 树计算累计缩放，不依赖路径字符串匹配
 * - 数据层优先：viewport 从 DOM data 属性读取（由组件实时写入），不解析 CSS transform
 * - 可靠性优先：通过 data-viewport-* 属性传递视口数据，避免 transform 解析失败
 */

import { normalizePath, querySelectorByContainerId } from './pathHelpers'

/** 检查点是否在矩形内 */
export function isPointInRect(
  x: number,
  y: number,
  rect: { x: number; y: number; width: number; height: number }
): boolean {
  return x >= rect.x && x <= rect.x + rect.width && y >= rect.y && y <= rect.y + rect.height
}

/** 检查鼠标是否移动超过阈值 */
export function hasMouseMoved(
  startX: number,
  startY: number,
  currentX: number,
  currentY: number,
  threshold: number = 5
): boolean {
  const deltaX = currentX - startX
  const deltaY = currentY - startY
  return Math.sqrt(deltaX * deltaX + deltaY * deltaY) > threshold
}

/**
 * 从 DOM 元素出发，沿 parentElement 向上遍历到根白板，
 * 收集所有带 data-container-id 的祖先元素，
 * 从根到目标累乘每层的 viewport.zoom
 * 
 * 这是核心的 DOM 遍历函数，不依赖路径字符串匹配，
 * 天然兼容 Windows 路径和特殊字符。
 * 
 * @param element 目标 DOM 元素（通常是一个带 data-container-id 的容器元素或卡片元素）
 * @param rootContainerId 可选，根白板的 containerId。如果指定，只计算到该根白板为止
 * @returns 累积缩放比例、深度、根容器ID
 */
export function calculateAccumulatedScaleFromElement(
  element: HTMLElement,
  rootContainerId?: string
): { scale: number; depth: number; rootId: string | null } {
  const containerChain: HTMLElement[] = []
  let rootId: string | null = null

  // 从当前元素向上遍历 DOM 树，收集所有带 data-container-id 的祖先
  let current: HTMLElement | null = element
  while (current) {
    const containerId = current.getAttribute('data-container-id')
    if (containerId) {
      containerChain.unshift(current) // 从外到内排列
      rootId = containerId // 最后一个（最外层）就是根

      // 如果指定了根容器 ID，且已经找到，停止继续向上
      if (rootContainerId && containerId === rootContainerId) {
        break
      }
    }
    current = current.parentElement
  }

  // 从根到目标累乘 zoom
  let scale = 1
  for (const el of containerChain) {
    const zoom = getViewportZoomFromElement(el)
    scale *= zoom
  }

  return {
    scale,
    depth: containerChain.length,
    rootId,
  }
}

/**
 * 计算累积缩放比例（兼容路径字符串调用方式）
 * 
 * 内部通过 DOM 遍历实现：
 * 1. 通过 querySelectorByContainerId 找到路径对应的 DOM 元素
 * 2. 从该元素沿 parentElement 向上遍历，累乘所有 data-viewport-zoom
 * 
 * @param boardPath 目标白板路径
 * @param rootBoardPath 可选，根白板路径。如果指定，只计算到该根白板为止
 * @returns 累积缩放比例；如果找不到对应 DOM 元素返回 1
 */
export function calculateAccumulatedScale(
  boardPath: string,
  rootBoardPath?: string
): number {
  const containerElement = querySelectorByContainerId(boardPath)
  if (!containerElement) {
    // 路径没有对应的 DOM 元素，无法计算
    return 1
  }

  const result = calculateAccumulatedScaleFromElement(containerElement, rootBoardPath)
  return result.scale
}

/**
 * 从 DOM 元素的 data 属性读取视口缩放值
 * 
 * 优先从 data-viewport-zoom 属性读取（由组件实时写入），
 * 这比解析 CSS transform 字符串更可靠。
 */
function getViewportZoomFromElement(element: HTMLElement): number {
  const zoomStr = element.getAttribute('data-viewport-zoom')
  if (zoomStr) {
    const zoom = parseFloat(zoomStr)
    if (!isNaN(zoom) && zoom > 0) return zoom
  }
  return 1
}

/**
 * 获取元素的累积缩放比例（从 DOM computedStyle 计算）
 * 备用方案：当 data 属性不可用时使用
 */
export function calculateAccumulatedScaleFromDOM(element: HTMLElement | null): number {
  if (!element) return 1

  let scale = 1
  let current: HTMLElement | null = element

  while (current) {
    // 优先从 data 属性读取
    const zoomStr = current.getAttribute('data-viewport-zoom')
    if (zoomStr) {
      const zoom = parseFloat(zoomStr)
      if (!isNaN(zoom) && zoom > 0) {
        scale *= zoom
      }
    } else {
      // 备用：从 computedStyle 读取
      const style = window.getComputedStyle(current)
      const transform = style.transform

      if (transform && transform !== 'none') {
        const match = transform.match(/matrix\(([^)]+)\)/)
        if (match) {
          const values = match[1].split(',').map((v) => parseFloat(v.trim()))
          if (values.length >= 1) {
            const scaleValue = values[0]
            if (!isNaN(scaleValue) && scaleValue > 0) {
              scale *= scaleValue
            }
          }
        }
      }
    }

    current = current.parentElement
  }

  if (isNaN(scale) || scale <= 0) {
    scale = 1
  }

  return scale
}

/**
 * 检查是否可以嵌套
 * 
 * 文件系统路径天然防止循环嵌套（子路径不能是父路径的祖先），
 * 只需检查不能放入自身和祖先路径。
 */
export function canNestInContainer(
  sourceBoardPath: string,
  targetBoardPath: string
): { canNest: boolean; reason?: string } {
  const normalizedSource = normalizePath(sourceBoardPath)
  const normalizedTarget = normalizePath(targetBoardPath)
  
  if (normalizedSource === normalizedTarget) {
    return { canNest: false, reason: '不能将卡片放入自身' }
  }

  // 检查目标是否是源的后代（路径检查）
  if (normalizedTarget.startsWith(normalizedSource + '/')) {
    return { canNest: false, reason: '不能将卡片放入自身的子白板中' }
  }

  return { canNest: true }
}

/**
 * 从 DOM 获取当前根容器 ID
 */
export function getRootContainerFromDOM(x: number, y: number, excludeIds: string[] = []): string | null {
  const elements = document.elementsFromPoint(x, y)
  
  // 从最内层到最外层，返回最后一个有 data-container-id 的元素（即根容器）
  let rootId: string | null = null
  for (const el of elements) {
    const htmlEl = el as HTMLElement
    const containerId = htmlEl.getAttribute('data-container-id')
    
    if (containerId && !excludeIds.includes(containerId)) {
      rootId = containerId
    }
  }
  
  return rootId
}

/**
 * 从卡片元素获取根容器 ID
 */
export function getRootContainerFromElement(cardElement: HTMLElement): string | null {
  let current: HTMLElement | null = cardElement
  let rootId: string | null = null

  while (current) {
    const containerId = current.getAttribute('data-container-id')
    if (containerId) {
      rootId = containerId
    }
    current = current.parentElement
  }

  return rootId
}

/**
 * 目标容器检测结果
 */
export interface TargetContainerResult {
  containerId: string
  containerType: 'board'
  accumulatedScale: number
  viewport: { x: number; y: number; zoom: number }
  containerElement: HTMLElement
}

/**
 * 查找鼠标位置下的目标容器
 * 
 * 检测逻辑（参照旧版，DOM 遍历方式）：
 * 1. 使用 elementsFromPoint 获取鼠标位置下的元素堆栈
 * 2. 遍历堆栈，找到第一个具有 data-container-id 属性的元素
 * 3. 排除被拖拽卡片自身
 * 4. 检查是否可以嵌套（防止循环嵌套）
 * 5. 从找到的元素通过 DOM 遍历获取视口信息和累计缩放
 * 
 * @param mouseX 鼠标屏幕X坐标
 * @param mouseY 鼠标屏幕Y坐标
 * @param draggedCardName 被拖拽卡片的名称
 * @param currentBoardPath 当前白板路径
 */
export function findTargetContainer(
  mouseX: number,
  mouseY: number,
  draggedCardName: string,
  currentBoardPath: string
): TargetContainerResult | null {
  const elements = document.elementsFromPoint(mouseX, mouseY)
  
  // 构造被拖拽卡片对应的白板路径（如果是白板卡片），规范化路径
  const draggedBoardPath = normalizePath(`${currentBoardPath}/${draggedCardName}`)
  
  for (const el of elements) {
    const htmlEl = el as HTMLElement
    const containerId = htmlEl.getAttribute('data-container-id')
    
    // 如果没有容器ID，继续查找下一个元素
    if (!containerId) continue
    
    // 排除被拖拽卡片自身（容器卡片被拖拽时，不能放入自己）
    // containerId 是完整路径，draggedBoardPath 也是完整路径，才能正确比较
    if (containerId === draggedBoardPath) continue
    
    // 检查是否可以嵌套
    const nestCheck = canNestInContainer(draggedBoardPath, containerId)
    if (!nestCheck.canNest) continue
    
    // 获取容器元素
    const containerElement = querySelectorByContainerId(containerId)
    if (!containerElement) continue
    
    // 获取视口信息（从 data 属性读取，比解析 transform 可靠）
    const viewport = getViewportFromElement(containerElement)
    
    // 通过 DOM 遍历计算累计缩放（不依赖路径字符串匹配）
    const { scale: accumulatedScale } = calculateAccumulatedScaleFromElement(containerElement)
    
    return {
      containerId,
      containerType: 'board' as const,
      accumulatedScale,
      viewport,
      containerElement,
    }
  }
  
  return null
}

/**
 * 计算跨容器拖拽的落点位置
 * 
 * 完整的8步坐标转换（参照旧版，DOM 遍历方式）：
 * 1. 获取目标容器累计缩放（通过 DOM 遍历）
 * 2. 计算父容器累计缩放 = 目标 / 目标自身zoom
 * 3. 鼠标相对内容区域的屏幕距离
 * 4. 转换为内容区域像素距离（÷ 父容器累计缩放）
 * 5. 计算鼠标逻辑坐标 = (内容像素 - viewport.x) / zoom
 * 6. 计算卡片逻辑偏移 = offsetX / 源累计缩放
 * 7. 最终逻辑位置 = 鼠标逻辑坐标 - 卡片逻辑偏移
 * 8. 卡片逻辑大小 = 屏幕像素 / 源累计缩放 + 边界检查
 */
export function calculateCrossContainerDropPosition(params: {
  mouseScreenX: number
  mouseScreenY: number
  targetContainerId: string
  targetContainerElement: HTMLElement
  targetViewport?: { x: number; y: number; zoom: number }
  sourceInfo: {
    accumulatedZoom: number
    offsetX: number
    offsetY: number
    screenPixelWidth: number
    screenPixelHeight: number
  }
}): { x: number; y: number; width: number; height: number } {
  const {
    mouseScreenX,
    mouseScreenY,
    targetContainerElement,
    targetViewport: providedViewport,
    sourceInfo,
  } = params

  if (!targetContainerElement || !sourceInfo.accumulatedZoom) {
    return { x: 0, y: 0, width: 200, height: 45 }
  }

  // 通过 DOM 遍历计算目标容器的累计缩放
  const { scale: targetAccumulatedZoom } = calculateAccumulatedScaleFromElement(targetContainerElement)
  const targetViewport = providedViewport || getViewportFromElement(targetContainerElement)
  // 步骤2：计算父容器累计缩放（不包括目标容器自己）
  const parentAccumulatedZoom = targetAccumulatedZoom / (targetViewport.zoom || 1)
  
  // 步骤3：计算鼠标相对于容器的屏幕距离（注意：必须用容器rect而非content-area rect，
  // 因为content-area有transform，其rect已包含viewport偏移，而步骤5还会再减viewport偏移，
  // 使用容器rect避免重复减去viewport偏移）
  const containerRect = targetContainerElement.getBoundingClientRect()
  const relativeScreenX = mouseScreenX - containerRect.left
  const relativeScreenY = mouseScreenY - containerRect.top

  // 步骤4：转换为内容区域像素距离
  const contentPixelX = relativeScreenX / (parentAccumulatedZoom || 1)
  const contentPixelY = relativeScreenY / (parentAccumulatedZoom || 1)

  // 步骤5：计算鼠标逻辑坐标
  const mouseLogicalX = (contentPixelX - targetViewport.x) / (targetViewport.zoom || 1)
  const mouseLogicalY = (contentPixelY - targetViewport.y) / (targetViewport.zoom || 1)

  // 步骤6：计算卡片逻辑偏移
  const cardOffsetLogicalX = sourceInfo.offsetX / (sourceInfo.accumulatedZoom || 1)
  const cardOffsetLogicalY = sourceInfo.offsetY / (sourceInfo.accumulatedZoom || 1)

  // 步骤7：计算最终逻辑位置
  const logicalX = mouseLogicalX - cardOffsetLogicalX
  const logicalY = mouseLogicalY - cardOffsetLogicalY

  // 步骤8：计算卡片的逻辑大小（屏幕像素大小 / 源容器累计缩放）
  const logicalWidth = sourceInfo.screenPixelWidth / (sourceInfo.accumulatedZoom || 1)
  const logicalHeight = sourceInfo.screenPixelHeight / (sourceInfo.accumulatedZoom || 1)

  // 边界检查：只限制尺寸范围，不限制位置（支持无限画布）
  const safeWidth = Math.max(50, Math.min(logicalWidth, 2000))
  const safeHeight = Math.max(30, Math.min(logicalHeight, 1500))

  return {
    x: logicalX,
    y: logicalY,
    width: safeWidth,
    height: safeHeight,
  }
}

/**
 * 计算幽灵元素尺寸
 * 
 * 公式：幽灵元素大小 = 卡片屏幕像素大小 × (目标容器累计缩放 / 源容器累计缩放)
 */
export function calculateGhostSize(
  screenPixelWidth: number,
  screenPixelHeight: number,
  targetAccumulatedZoom: number,
  sourceAccumulatedZoom: number
): { width: number; height: number } {
  const scaleRatio = targetAccumulatedZoom / sourceAccumulatedZoom
  return {
    width: screenPixelWidth * scaleRatio,
    height: screenPixelHeight * scaleRatio,
  }
}

/**
 * 计算幽灵元素位置（考虑缩放变化）
 */
export function calculateGhostPosition(
  mouseX: number,
  mouseY: number,
  offsetX: number,
  offsetY: number,
  targetZoom: number,
  sourceZoom: number
): { x: number; y: number } {
  const scaleRatio = targetZoom / sourceZoom
  return {
    x: mouseX - offsetX * scaleRatio,
    y: mouseY - offsetY * scaleRatio,
  }
}

/**
 * 查找鼠标位置下的容器
 */
export function findContainerAtPosition(
  x: number,
  y: number,
  excludeIds: string[] = []
): string | null {
  const elements = document.elementsFromPoint(x, y)

  for (const el of elements) {
    const htmlEl = el as HTMLElement
    const containerId = htmlEl.getAttribute('data-container-id')

    if (containerId && !excludeIds.includes(containerId)) {
      return containerId
    }
  }

  return null
}

/**
 * 从 DOM 元素的 data 属性读取视口数据
 * 
 * 优先从 data-viewport-* 属性读取（由组件实时写入），
 * 这比解析 CSS transform 字符串更可靠。
 * 
 * 如果 data 属性不存在，回退到 getViewportFromDOM 解析 transform。
 */
export function getViewportFromElement(element: HTMLElement): { x: number; y: number; zoom: number } {
  // 优先从 data 属性读取
  const xStr = element.getAttribute('data-viewport-x')
  const yStr = element.getAttribute('data-viewport-y')
  const zoomStr = element.getAttribute('data-viewport-zoom')
  
  if (xStr && yStr && zoomStr) {
    const x = parseFloat(xStr)
    const y = parseFloat(yStr)
    const zoom = parseFloat(zoomStr)
    
    if (!isNaN(x) && !isNaN(y) && !isNaN(zoom) && zoom > 0) {
      return { x, y, zoom }
    }
  }
  
  // 回退：从 content-area 的 transform 解析
  return getViewportFromDOM(element)
}

/**
 * 从 DOM 读取容器的实时视口数据
 * 备用方案：解析 CSS transform
 * 
 * 注意：此方法不如 data 属性可靠，仅作为回退使用
 */
export function getViewportFromDOM(containerElement: HTMLElement): { x: number; y: number; zoom: number } {
  const contentArea = containerElement.querySelector('[data-content-area]') as HTMLElement

  if (!contentArea) {
    return { x: 0, y: 0, zoom: 1 }
  }

  const transform = contentArea.style.transform
  
  // 默认视口值
  let viewport = { x: 0, y: 0, zoom: 1 }

  // 优先使用 DOMMatrix API 解析（更可靠）
  try {
    const matrix = new DOMMatrix(transform)
    viewport.x = matrix.m41 || 0
    viewport.y = matrix.m42 || 0
    viewport.zoom = Math.abs(matrix.a) || 1
  } catch {
    // 备选：使用正则表达式解析
    const translateMatch = transform.match(/translate\(([-\d.e+]+)px,\s*([-\d.e+]+)px\)/i)
    if (translateMatch) {
      viewport.x = parseFloat(translateMatch[1])
      viewport.y = parseFloat(translateMatch[2])
    } else {
      const matrixMatch = transform.match(/matrix\(([^)]+)\)/)
      if (matrixMatch) {
        const values = matrixMatch[1].split(',').map((v) => parseFloat(v.trim()))
        if (values.length >= 6) {
          viewport.x = values[4] || 0
          viewport.y = values[5] || 0
          viewport.zoom = Math.abs(values[0]) || 1
        }
      }
    }

    if (!transform.includes('matrix(')) {
      const scaleMatch = transform.match(/scale\(([-\d.e+]+)\)/i)
      if (scaleMatch) {
        viewport.zoom = Math.abs(parseFloat(scaleMatch[1]))
      }
    }
  }

  // 安全检查
  if (isNaN(viewport.x)) viewport.x = 0
  if (isNaN(viewport.y)) viewport.y = 0
  if (isNaN(viewport.zoom) || viewport.zoom <= 0) viewport.zoom = 1

  return viewport
}

/**
 * 检查鼠标位置是否落在某个看板卡片的 DOM 区域内
 * @returns 看板ID（即看板卡片的 name），如果不在看板区域则返回 null
 */
export function findKanbanAtPosition(mouseX: number, mouseY: number, excludeCardName: string): string | null {
  const elements = document.elementsFromPoint(mouseX, mouseY)
  
  for (const el of elements) {
    const htmlEl = el as HTMLElement
    const kanbanEl = htmlEl.closest('[data-card-type="kanban"]') as HTMLElement | null
    if (kanbanEl) {
      const kanbanId = kanbanEl.getAttribute('data-card-name')
      if (kanbanId && kanbanId !== excludeCardName) {
        return kanbanId
      }
    }
  }
  
  return null
}

/**
 * 检测鼠标位置是否落在侧边栏的白板项上
 * @returns 白板路径，如果不在侧边栏白板项上则返回 null
 */
export function findSidebarBoardItem(mouseX: number, mouseY: number): string | null {
  const elements = document.elementsFromPoint(mouseX, mouseY)
  
  for (const el of elements) {
    const htmlEl = el as HTMLElement
    const sidebarItem = htmlEl.closest('[data-sidebar-board]') as HTMLElement | null
    if (sidebarItem) {
      return sidebarItem.getAttribute('data-sidebar-board')
    }
  }
  
  return null
}

/**
 * 合并目标检测结果 — 一次 elementsFromPoint 返回容器、看板、侧边栏三项
 * 
 * 优化：将原来的 3 次 elementsFromPoint 调用合并为 1 次，
 * 减少每帧 DOM hit testing 的开销。
 */
export interface AllTargetsResult {
  targetContainer: TargetContainerResult | null
  targetKanbanId: string | null
  targetSidebarBoard: string | null
  targetSidebarRoot: string | null  // 侧边栏根目录（工作区）
}

export function findAllTargetsAtPosition(
  mouseX: number,
  mouseY: number,
  draggedCardName: string,
  currentBoardPath: string
): AllTargetsResult {
  const elements = document.elementsFromPoint(mouseX, mouseY)
  
  let targetContainer: TargetContainerResult | null = null
  let targetKanbanId: string | null = null
  let targetSidebarBoard: string | null = null
  let targetSidebarRoot: string | null = null
  
  const draggedBoardPath = normalizePath(`${currentBoardPath}/${draggedCardName}`)
  
  for (const el of elements) {
    const htmlEl = el as HTMLElement
    
    // 检测侧边栏白板项（只取第一个）
    if (!targetSidebarBoard) {
      const sidebarItem = htmlEl.closest('[data-sidebar-board]') as HTMLElement | null
      if (sidebarItem) {
        targetSidebarBoard = sidebarItem.getAttribute('data-sidebar-board')
      }
    }
    
    // 检测看板（只取第一个，排除自身）
    if (!targetKanbanId) {
      const kanbanEl = htmlEl.closest('[data-card-type="kanban"]') as HTMLElement | null
      if (kanbanEl) {
        const kanbanId = kanbanEl.getAttribute('data-card-name')
        if (kanbanId && kanbanId !== draggedCardName) {
          targetKanbanId = kanbanId
        }
      }
    }
    
    // 检测目标容器（取第一个可嵌套的）
    if (!targetContainer) {
      const containerId = htmlEl.getAttribute('data-container-id')
      if (containerId && containerId !== draggedBoardPath) {
        const nestCheck = canNestInContainer(draggedBoardPath, containerId)
        if (nestCheck.canNest) {
          const containerElement = querySelectorByContainerId(containerId)
          if (containerElement) {
            const viewport = getViewportFromElement(containerElement)
            const { scale: accumulatedScale } = calculateAccumulatedScaleFromElement(containerElement)
            targetContainer = {
              containerId,
              containerType: 'board' as const,
              accumulatedScale,
              viewport,
              containerElement,
            }
          }
        }
      }
    }
    
    // 检测侧边栏根目录（鼠标在侧边栏内，但不在具体白板项上）
    if (!targetSidebarRoot && !targetSidebarBoard) {
      const sidebarEl = htmlEl.closest('[data-sidebar]') as HTMLElement | null
      if (sidebarEl) {
        const rootPath = sidebarEl.getAttribute('data-sidebar-root')
        if (rootPath) {
          targetSidebarRoot = rootPath
        }
      }
    }
  }
  
  return { targetContainer, targetKanbanId, targetSidebarBoard, targetSidebarRoot }
}

/**
 * 计算看板内插入索引
 * 根据鼠标Y坐标在看板内容区域的位置，计算应插入的索引
 * @returns 插入索引（0 到 kanban.cardNames.length）
 */
export function calculateKanbanInsertIndex(
  contentElement: HTMLElement,
  mouseY: number
): number | null {
  const itemElements = contentElement.querySelectorAll('[data-kanban-item]')
  for (let i = 0; i < itemElements.length; i++) {
    const el = itemElements[i] as HTMLElement
    const rect = el.getBoundingClientRect()
    const midY = rect.top + rect.height / 2
    if (mouseY < midY) {
      return i
    }
  }
  return itemElements.length
}

/**
 * 计算放置指示器位置
 */
export function calculateDropIndicator(
  dropInfo: {
    targetId: string
    position: 'before' | 'after' | 'child'
  },
  elementRect: DOMRect
): { x: number; y: number; width: number } | null {
  if (!dropInfo) return null

  switch (dropInfo.position) {
    case 'before':
      return {
        x: elementRect.left,
        y: elementRect.top - 2,
        width: elementRect.width,
      }
    case 'after':
      return {
        x: elementRect.left,
        y: elementRect.bottom + 2,
        width: elementRect.width,
      }
    case 'child':
      return null
    default:
      return null
  }
}
