/**
 * CardContent - 卡片内容区容器组件
 * 
 * 功能：
 * - 根据卡片类型渲染对应的内容组件
 * - 管理内容加载状态
 * - 提供统一的错误处理
 */

import { Suspense, lazy } from 'react'
import { CardLayout } from '@/types'

// 懒加载内容组件
const TextContent = lazy(() => import('./contents/TextContent'))
const MarkdownContent = lazy(() => import('./contents/MarkdownContent'))
const ImageContent = lazy(() => import('./contents/ImageContent'))

interface CardContentProps {
  card: CardLayout
  filePath?: string
  onSave?: () => void
  /** 看板模式：内容区高度自适应，图片宽度占满 */
  kanbanMode?: boolean
}

/** 加载中占位组件 */
function LoadingPlaceholder() {
  return (
    <div className="flex items-center justify-center h-full text-cream-400 p-4">
      <div className="flex flex-col items-center gap-2">
        <div className="w-6 h-6 border-2 border-cream-300 border-t-primary-500 rounded-full animate-spin" />
        <span className="text-sm">加载中...</span>
      </div>
    </div>
  )
}

/** 错误占位组件 */
function ErrorPlaceholder({ message }: { message: string }) {
  return (
    <div className="flex items-center justify-center h-full text-danger-400 p-4">
      <div className="flex flex-col items-center gap-2">
        <span className="text-2xl">⚠️</span>
        <span className="text-sm">{message}</span>
      </div>
    </div>
  )
}

/** 渲染内容组件 */
function renderContent(card: CardLayout, filePath?: string, onSave?: () => void, kanbanMode?: boolean) {
  switch (card.type) {
    case 'text':
      return <TextContent filePath={filePath} kanbanMode={kanbanMode} />
    
    case 'markdown':
      return (
        <MarkdownContent
          cardId={card.name}
          filePath={filePath}
          onSave={onSave}
        />
      )
    
    case 'image':
      return (
        <ImageContent
          cardId={card.name}
          filePath={filePath}
          kanbanMode={kanbanMode}
        />
      )
    
    default:
      return (
        <ErrorPlaceholder message={`未知内容类型: ${card.type}`} />
      )
  }
}

export default function CardContent({ card, filePath, onSave, kanbanMode }: CardContentProps) {
  return (
    <div className={`${kanbanMode ? 'bg-cream-50 flex flex-col' : 'h-full overflow-hidden bg-cream-50 flex flex-col'}`}>
      <Suspense fallback={<LoadingPlaceholder />}>
        {renderContent(card, filePath, onSave, kanbanMode)}
      </Suspense>
    </div>
  )
}
