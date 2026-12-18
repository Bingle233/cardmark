/**
 * TextContent - 文本内容渲染器
 * 
 * 功能：
 * - 显示和编辑纯文本内容
 * - 支持双击进入编辑模式
 * - 自动保存
 */

import { useState, useEffect, useRef, useCallback } from 'react'
import { readFileContent, writeFileContent } from '@/services'

interface TextContentProps {
  filePath?: string
  /** 看板模式：高度自适应内容 */
  kanbanMode?: boolean
}

export default function TextContent({ filePath, kanbanMode }: TextContentProps) {
  const [content, setContent] = useState('')
  const [isEditing, setIsEditing] = useState(false)
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  
  // 加载内容
  useEffect(() => {
    if (!filePath) {
      setIsLoading(false)
      return
    }
    
    const loadContent = async () => {
      setIsLoading(true)
      setError(null)
      try {
        const text = await readFileContent(filePath)
        setContent(text)
      } catch (err) {
        console.error('加载文本内容失败:', err)
        setError('加载失败')
      } finally {
        setIsLoading(false)
      }
    }
    
    loadContent()
  }, [filePath])
  
  // 聚焦输入框
  useEffect(() => {
    if (isEditing && textareaRef.current) {
      textareaRef.current.focus()
      textareaRef.current.select()
      // 看板模式下初始化高度
      if (kanbanMode) {
        textareaRef.current.style.height = 'auto'
        textareaRef.current.style.height = textareaRef.current.scrollHeight + 'px'
      }
    }
  }, [isEditing, kanbanMode])
  
  // 看板模式：textarea 自动调整高度
  const handleAutoResize = useCallback(() => {
    const el = textareaRef.current
    if (!el || !kanbanMode) return
    el.style.height = 'auto'
    el.style.height = el.scrollHeight + 'px'
  }, [kanbanMode])
  
  // 保存内容
  const saveContent = async () => {
    if (!filePath) return
    
    try {
      await writeFileContent(filePath, content)
    } catch (err) {
      console.error('保存文本内容失败:', err)
    }
  }
  
  // 双击进入编辑模式
  const handleDoubleClick = (e: React.MouseEvent) => {
    e.stopPropagation()
    setIsEditing(true)
  }
  
  // 编辑完成
  const handleBlur = async () => {
    setIsEditing(false)
    await saveContent()
  }
  
  // 键盘事件
  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      setIsEditing(false)
    }
    e.stopPropagation()
  }
  
  // 加载中
  if (isLoading) {
    return (
      <div className="flex flex-col items-center justify-center h-full text-cream-400 p-4 gap-2">
        <span className="text-2xl">⏳</span>
        <span className="text-sm">加载中...</span>
      </div>
    )
  }
  
  // 错误状态
  if (error) {
    return (
      <div className="flex flex-col items-center justify-center h-full text-danger-400 p-4 gap-2">
        <span className="text-2xl">⚠️</span>
        <span className="text-sm">{error}</span>
      </div>
    )
  }
  
  // 编辑模式
  if (isEditing) {
    return (
      <textarea
        ref={textareaRef}
        value={content}
        onChange={(e) => {
          setContent(e.target.value)
          handleAutoResize()
        }}
        onBlur={handleBlur}
        onKeyDown={handleKeyDown}
        className={`w-full p-2 border-none outline-none resize-none text-sm bg-card-content leading-relaxed ${kanbanMode ? '' : 'h-full'}`}
        style={kanbanMode ? { minHeight: '60px' } : undefined}
        placeholder="输入文本内容..."
        onClick={(e) => e.stopPropagation()}
      />
    )
  }
  
  // 查看模式
  return (
    <div
      className={`w-full p-2 text-sm text-slate-700 whitespace-pre-wrap cursor-text overflow-auto leading-relaxed bg-card-content ${kanbanMode ? '' : 'h-full'}`}
      onDoubleClick={handleDoubleClick}
    >
      {content || (
        <span className="text-slate-400">双击编辑内容...</span>
      )}
    </div>
  )
}
