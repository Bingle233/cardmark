/**
 * FullscreenEditor - 全屏编辑器组件
 * 
 * 功能：
 * - 全屏显示卡片内容
 * - 支持 Markdown/图片编辑
 * - ESC 键退出
 * - 标题编辑
 */

import { useState, useEffect, useCallback, useMemo } from 'react'
import { useUIStore, useBoardStore } from '@/stores'
import { getTypeIcon, ExpandIcon, CollapseIcon, CloseIcon } from '@/utils/icons'
import MarkdownContent from './Card/contents/MarkdownContent'
import ImageContent from './Card/contents/ImageContent'
import TextContent from './Card/contents/TextContent'

export default function FullscreenEditor() {
  const { fullscreenCard, closeFullscreen } = useUIStore()
  const { currentBoard, updateCardDisplayMode, renameCard } = useBoardStore()
  
  const [isEditingLabel, setIsEditingLabel] = useState(false)
  const [label, setLabel] = useState('')
  
  // 获取当前卡片
  const card = useMemo(() => {
    if (!currentBoard || !fullscreenCard) return null
    return currentBoard.cards.find(c => c.name === fullscreenCard)
  }, [currentBoard, fullscreenCard])
  
  // 同步标签
  useEffect(() => {
    if (card) {
      setLabel(card.name.replace(/\.[^.]+$/, ''))
    }
  }, [card])
  
  // ESC 键退出
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        closeFullscreen()
      }
    }
    
    if (fullscreenCard) {
      window.addEventListener('keydown', handleKeyDown)
    }
    
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [fullscreenCard, closeFullscreen])
  
  // 标签变更
  const handleLabelChange = useCallback(async (newLabel: string) => {
    if (!currentBoard || !card) return
    
    const ext = card.name.match(/\.[^.]+$/)?.[0] || ''
    const newName = newLabel + ext
    
    // 名称没变化，不操作
    if (newName === card.name) {
      setIsEditingLabel(false)
      return
    }
    
    await renameCard(card.name, newName)
    setIsEditingLabel(false)
  }, [renameCard, card])
  
  // 切换显示模式
  const toggleDisplayMode = useCallback(() => {
    if (!card) return
    const newMode = card.displayMode === 'compact' ? 'expanded' : 'compact'
    updateCardDisplayMode(card.name, newMode)
  }, [card, updateCardDisplayMode])
  
  // 不显示
  if (!fullscreenCard || !card) return null
  
  // 文件路径
  const filePath = currentBoard ? `${currentBoard.path}/${card.name}` : undefined
  
  // 获取图标组件
  const TypeIcon = getTypeIcon(card.type)
  
  return (
    <div className="fixed inset-0 z-[9999] flex flex-col bg-cream-50">
      {/* 标题栏 */}
      <div className="h-11 border-b border-ui-border flex items-center px-4 bg-cream-100 shrink-0">
        <TypeIcon className="w-5 h-5 text-cream-400 mr-2" />
        
        {/* 标签编辑 */}
        {isEditingLabel ? (
          <input
            type="text"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            onBlur={() => handleLabelChange(label)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                handleLabelChange(label)
              } else if (e.key === 'Escape') {
                setIsEditingLabel(false)
                setLabel(card.name.replace(/\.[^.]+$/, ''))
              }
            }}
            autoFocus
            className="bg-cream-50 text-base font-medium focus:outline-none focus:ring-1 focus:ring-primary-500 rounded px-2 py-0.5 flex-1 max-w-sm border border-ui-border"
          />
        ) : (
          <span
            className="text-base font-medium cursor-pointer hover:bg-cream-200 px-2 py-0.5 rounded"
            onDoubleClick={() => setIsEditingLabel(true)}
          >
            {label}
          </span>
        )}
        
        <div className="flex-1" />
        
        {/* 操作按钮 */}
        <div className="flex items-center gap-2">
          {/* 显示模式切换 */}
          <button
            onClick={toggleDisplayMode}
            className="px-3 py-1 bg-cream-50 border border-ui-border hover:bg-cream-200 rounded-md text-sm font-medium text-cream-600 transition-colors flex items-center gap-1"
            title={card.displayMode === 'compact' ? '展开' : '折叠'}
          >
            {card.displayMode === 'compact' ? <ExpandIcon className="w-4 h-4" /> : <CollapseIcon className="w-4 h-4" />}
            {card.displayMode === 'compact' ? '展开' : '折叠'}
          </button>
          
          {/* 关闭按钮 */}
          <button
            onClick={closeFullscreen}
            className="p-1.5 hover:bg-cream-200 rounded-md transition-colors"
            title="关闭 (ESC)"
          >
            <CloseIcon className="w-4 h-4 text-cream-400" />
          </button>
        </div>
      </div>
      
      {/* 内容区域 */}
      <div className="flex-1 overflow-hidden bg-cream-100">
        {card.type === 'markdown' && (
          <MarkdownContent
            cardId={card.name}
            filePath={filePath}
            defaultEditable={true}
          />
        )}
        
        {card.type === 'image' && (
          <ImageContent
            cardId={card.name}
            filePath={filePath}
          />
        )}
        
        {card.type === 'text' && (
          <TextContent filePath={filePath} />
        )}
        
        {card.type === 'board' && (
          <div className="w-full h-full flex items-center justify-center">
            <div className="text-center text-cream-400">
              <span className="text-4xl mb-4 block">📋</span>
              <p className="text-lg mb-2">子白板</p>
              <p className="text-sm">请在主界面中查看和编辑</p>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
