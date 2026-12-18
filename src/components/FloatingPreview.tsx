/**
 * FloatingPreview - 轻量悬浮预览窗口
 * 
 * 功能：
 * - 250ms 延迟后显示（由 Sidebar 控制）
 * - 白色主题，轻量快速预览
 * - Markdown 只读渲染（Milkdown）
 * - 纯文本预览
 * - 图片预览
 * - 白板预览：显示文件夹下的文件列表
 * - 1 秒后自动滚动，无滚动条
 */

import { useState, useEffect, useRef, useCallback } from 'react'
import { FileInfo } from '@/types'
import { Editor, rootCtx, defaultValueCtx, editorViewOptionsCtx } from '@milkdown/core'
import { Milkdown, MilkdownProvider, useEditor } from '@milkdown/react'
import { commonmark } from '@milkdown/preset-commonmark'
import { gfm } from '@milkdown/preset-gfm'
import { nord } from '@milkdown/theme-nord'

interface FloatingPreviewProps {
  file: FileInfo | null
  position: { x: number; y: number }
}

/** 获取文件图标（文字版，适配白色主题） */
function getFileIcon(type: string): string {
  switch (type) {
    case 'text': return '📝'
    case 'markdown': return '📄'
    case 'image': return '🖼️'
    case 'board': return '📁'
    default: return '📄'
  }
}

/** 获取文件类型标签样式 */
function getTypeBadgeStyle(type: string): string {
  switch (type) {
    case 'markdown': return 'bg-blue-100 text-blue-700'
    case 'image': return 'bg-success-50 text-success-500'
    case 'board': return 'bg-amber-100 text-amber-700'
    default: return 'bg-cream-200 text-cream-600'
  }
}

/** 只读 Milkdown 渲染器 */
function ReadOnlyMilkdown({ content }: { content: string }) {
  useEditor((root) =>
    Editor.make()
      .config((ctx) => {
        ctx.set(rootCtx, root)
        ctx.set(defaultValueCtx, content)
        ctx.set(editorViewOptionsCtx, {
          editable: () => false,
          attributes: { class: 'milkdown-editor' },
        })
      })
      .config(nord)
      .use(commonmark)
      .use(gfm)
  )

  return (
    <div className="milkdown-wrapper floating-preview-scope">
      <Milkdown />
    </div>
  )
}

/** 只读 Milkdown 包装组件 */
function MilkdownPreview({ content }: { content: string }) {
  return (
    <MilkdownProvider>
      <ReadOnlyMilkdown content={content} />
    </MilkdownProvider>
  )
}

/** 移除 YAML frontmatter */
function stripFrontmatter(text: string): string {
  return text.replace(/^---\n[\s\S]*?\n---\n*/, '')
}

/** 白板内容：文件列表项 */
interface BoardItem {
  name: string
  type: string
}

export default function FloatingPreview({ file, position }: FloatingPreviewProps) {
  const [content, setContent] = useState<string>('')
  const [boardItems, setBoardItems] = useState<BoardItem[]>([])
  const [loading, setLoading] = useState(false)
  const contentRef = useRef<HTMLDivElement>(null)
  const autoScrollTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const autoScrollRafRef = useRef<number | null>(null)
  const pollTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const fallbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  // 标记当前是否正在自动滚动，防止重复启动
  const isScrollingRef = useRef(false)

  // 清理所有自动滚动相关的定时器和动画帧
  const clearAutoScroll = useCallback(() => {
    if (autoScrollTimerRef.current) {
      clearTimeout(autoScrollTimerRef.current)
      autoScrollTimerRef.current = null
    }
    if (autoScrollRafRef.current) {
      cancelAnimationFrame(autoScrollRafRef.current)
      autoScrollRafRef.current = null
    }
    if (pollTimerRef.current) {
      clearTimeout(pollTimerRef.current)
      pollTimerRef.current = null
    }
    if (fallbackTimerRef.current) {
      clearTimeout(fallbackTimerRef.current)
      fallbackTimerRef.current = null
    }
    isScrollingRef.current = false
  }, [])

  // 用 ref 保存 clearAutoScroll，供 useEffect 清理函数使用
  const clearAutoScrollRef = useRef(clearAutoScroll)
  clearAutoScrollRef.current = clearAutoScroll

  // 自动滚动逻辑：1 秒后开始，每帧滚动 1px，到底停止
  const startAutoScroll = useCallback(() => {
    if (isScrollingRef.current) return
    isScrollingRef.current = true

    autoScrollTimerRef.current = setTimeout(() => {
      autoScrollTimerRef.current = null
      const scrollStep = () => {
        const el = contentRef.current
        if (!el) {
          isScrollingRef.current = false
          return
        }

        // 滚到底部则停止
        if (el.scrollTop + el.clientHeight >= el.scrollHeight - 1) {
          autoScrollRafRef.current = null
          isScrollingRef.current = false
          return
        }

        // 每次滚动 1px（比 0.5px 更兼容各浏览器）
        el.scrollTop += 1
        autoScrollRafRef.current = requestAnimationFrame(scrollStep)
      }
      autoScrollRafRef.current = requestAnimationFrame(scrollStep)
    }, 1000)
  }, [])

  // 轮询检测 DOM 渲染完成后再启动自动滚动
  const tryStartAutoScroll = useCallback(() => {
    if (isScrollingRef.current) return

    const el = contentRef.current
    if (el && el.scrollHeight > el.clientHeight) {
      startAutoScroll()
    } else {
      // DOM 可能还没渲染完（尤其是 Milkdown），每 200ms 重试，最多 25 次（5秒）
      let attempts = 0
      const maxAttempts = 25
      const poll = () => {
        // 已被清理则停止
        if (!pollTimerRef.current) return
        attempts++
        const el = contentRef.current
        if (el && el.scrollHeight > el.clientHeight) {
          if (fallbackTimerRef.current) {
            clearTimeout(fallbackTimerRef.current)
            fallbackTimerRef.current = null
          }
          startAutoScroll()
        } else if (attempts < maxAttempts) {
          pollTimerRef.current = setTimeout(poll, 200)
        }
      }
      pollTimerRef.current = setTimeout(poll, 200)

      // 兜底方案：最晚 6 秒后无论溢出与否都启动滚动
      // 解决 Milkdown 极端慢渲染或高度计算异常的情况
      fallbackTimerRef.current = setTimeout(() => {
        fallbackTimerRef.current = null
        if (pollTimerRef.current) {
          clearTimeout(pollTimerRef.current)
          pollTimerRef.current = null
        }
        if (!isScrollingRef.current) {
          startAutoScroll()
        }
      }, 6000)
    }
  }, [startAutoScroll])

  // 加载文件内容
  const loadContent = useCallback(async () => {
    if (!file) {
      setContent('')
      setBoardItems([])
      return
    }

    setLoading(true)
    // 切换文件时清理旧的自动滚动状态
    clearAutoScroll()

    try {
      if (file.type === 'board') {
        const result = await window.electronAPI?.readDirectory(file.path)
        if (result?.files) {
          setBoardItems(result.files)
        } else {
          setBoardItems([])
        }
        setContent('')
      } else if (file.type === 'text' || file.type === 'markdown') {
        const result = await window.electronAPI?.readTextFile(file.path)
        if (result?.success && result.content) {
          const extractedContent = stripFrontmatter(result.content)
          setContent(extractedContent)
        } else {
          setContent('')
        }
        setBoardItems([])
      } else if (file.type === 'image') {
        const result = await window.electronAPI?.readBinaryFile(file.path)
        if (result?.success && result.data) {
          setContent(result.data)
        }
        setBoardItems([])
      } else {
        setContent('')
        setBoardItems([])
      }
    } catch (error) {
      console.error('加载文件内容失败:', error)
      setContent('')
      setBoardItems([])
    } finally {
      setLoading(false)
    }
  }, [file, clearAutoScroll])

  useEffect(() => {
    loadContent()
  }, [loadContent])

  // 内容加载完成后启动自动滚动（所有类型均支持）
  useEffect(() => {
    if (!loading && file && (content || boardItems.length > 0)) {
      requestAnimationFrame(() => {
        tryStartAutoScroll()
      })
    }
    return () => {
      clearAutoScrollRef.current()
    }
  }, [loading, file, content, boardItems])

  // 组件卸载时清理
  useEffect(() => {
    return () => {
      clearAutoScrollRef.current()
    }
  }, [])

  if (!file) return null

  return (
    <div
      className="fixed bg-cream-50 rounded-lg shadow-lg border border-ui-border z-[1000] overflow-hidden"
      style={{
        left: `${position.x + 20}px`,
        top: `${position.y}px`,
        width: '320px',
        maxHeight: '300px',
      }}
    >
      {/* 标题栏 */}
      <div className="flex items-center gap-2 px-3 py-2 border-b border-ui-border bg-cream-100">
        <span className="text-base flex-shrink-0">{getFileIcon(file.type)}</span>
        <span className="font-medium text-sm text-cream-600 truncate flex-1">
          {file.name}
        </span>
      </div>

      {/* 内容区域 - 隐藏滚动条 */}
      <div
        ref={contentRef}
        className="p-3 max-h-[252px] overflow-auto scrollbar-hide"
        style={{
          scrollbarWidth: 'none',
          msOverflowStyle: 'none',
        }}
      >
        <style>{`
          .scrollbar-hide::-webkit-scrollbar {
            display: none;
          }
          /* 确保 Milkdown 所有包裹层都不裁剪溢出，让内容正常溢出到外层滚动容器 */
          .floating-preview-scope.milkdown-wrapper,
          .floating-preview-scope.milkdown-wrapper .milkdown,
          .floating-preview-scope.milkdown-wrapper .editor,
          .floating-preview-scope.milkdown-wrapper .ProseMirror {
            overflow-y: visible !important;
            overflow-x: visible !important;
            max-height: none !important;
            height: auto !important;
          }
          .floating-preview-scope.milkdown-wrapper .milkdown-editor {
            font-size: 11px !important;
            line-height: 1.4 !important;
          }
          .floating-preview-scope.milkdown-wrapper .milkdown-editor h1 { font-size: 1.4em !important; margin: 0.4em 0 0.2em !important; }
          .floating-preview-scope.milkdown-wrapper .milkdown-editor h2 { font-size: 1.25em !important; margin: 0.4em 0 0.2em !important; }
          .floating-preview-scope.milkdown-wrapper .milkdown-editor h3 { font-size: 1.1em !important; margin: 0.3em 0 0.15em !important; }
          .floating-preview-scope.milkdown-wrapper .milkdown-editor p { margin: 0.2em 0 !important; }
          .floating-preview-scope.milkdown-wrapper .milkdown-editor ul, .floating-preview-scope.milkdown-wrapper .milkdown-editor ol { margin: 0.2em 0 !important; padding-left: 1.2em !important; }
          .floating-preview-scope.milkdown-wrapper .milkdown-editor blockquote { margin: 0.2em 0 !important; padding: 0.2em 0.6em !important; }
          .floating-preview-scope.milkdown-wrapper .milkdown-editor code { font-size: 0.9em !important; }
          .floating-preview-scope.milkdown-wrapper .milkdown-editor pre { margin: 0.2em 0 !important; padding: 0.4em !important; font-size: 0.9em !important; }
        `}</style>
        {loading ? (
          <div className="flex items-center justify-center py-4 text-cream-400 gap-2">
            <span className="text-xs">加载中...</span>
          </div>
        ) : file.type === 'board' ? (
          /* 白板预览：文件列表 */
          boardItems.length > 0 ? (
            <div className="space-y-1">
              {boardItems.map((item) => (
                <div
                  key={item.name}
                  className="flex items-center gap-2 px-2 py-1 rounded hover:bg-cream-200 text-xs"
                >
                  <span className="flex-shrink-0">{getFileIcon(item.type)}</span>
                  <span className="truncate text-cream-600 flex-1">{item.name}</span>
                  <span className={`text-xs px-1.5 py-0.5 rounded ${getTypeBadgeStyle(item.type)}`}>
                    {item.type === 'board' ? '白板' : item.type === 'markdown' ? 'MD' : item.type === 'image' ? '图片' : '文本'}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-cream-400 text-xs text-center py-2">空白板</p>
          )
        ) : file.type === 'markdown' ? (
          <div className="text-xs">
            {content ? (
              <MilkdownPreview content={content} />
            ) : (
              <p className="text-cream-400">暂无内容</p>
            )}
          </div>
        ) : file.type === 'text' ? (
          <div className="text-xs text-cream-600 whitespace-pre-wrap">
            {content || <span className="text-cream-400">暂无内容</span>}
          </div>
        ) : file.type === 'image' ? (
          content ? (
            <img
              src={content}
              alt={file.name}
              className="max-w-full rounded"
            />
          ) : (
            <p className="text-cream-400 text-xs">图片预览</p>
          )
        ) : (
          <p className="text-cream-400 text-xs">文件预览</p>
        )}
      </div>
    </div>
  )
}
