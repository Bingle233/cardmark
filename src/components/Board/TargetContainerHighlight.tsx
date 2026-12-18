/**
 * TargetContainerHighlight - 目标容器高亮组件
 * 
 * 功能：
 * - 在拖拽过程中高亮显示目标容器
 * - 显示动画边框和四角高亮
 * - 使用 Portal 渲染到 body
 */

import { createPortal } from 'react-dom'
import { querySelectorByContainerId } from '@/utils'

interface TargetContainerHighlightProps {
  /** 目标容器 ID */
  containerId: string
}

/** 目标容器高亮组件 */
export default function TargetContainerHighlight({ containerId }: TargetContainerHighlightProps) {
  // 获取目标容器的 DOM 元素
  const targetElement = querySelectorByContainerId(containerId)
  
  if (!targetElement) return null
  
  const rect = targetElement.getBoundingClientRect()
  
  return createPortal(
    <div
      className="fixed pointer-events-none z-[9998]"
      style={{
        left: rect.left,
        top: rect.top,
        width: rect.width,
        height: rect.height,
      }}
    >
      {/* 选中框 - 使用动画边框效果 */}
      <div className="absolute inset-0 border-2 border-primary-500 rounded-lg animate-pulse" />
      
      {/* 四角高亮 */}
      <div className="absolute -top-1 -left-1 w-3 h-3 border-t-2 border-l-2 border-primary-500 rounded-tl" />
      <div className="absolute -top-1 -right-1 w-3 h-3 border-t-2 border-r-2 border-primary-500 rounded-tr" />
      <div className="absolute -bottom-1 -left-1 w-3 h-3 border-b-2 border-l-2 border-primary-500 rounded-bl" />
      <div className="absolute -bottom-1 -right-1 w-3 h-3 border-b-2 border-r-2 border-primary-500 rounded-br" />
    </div>,
    document.body
  )
}
