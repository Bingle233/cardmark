/**
 * MarkdownContent - Markdown 内容渲染器
 * 
 * 功能：
 * - Milkdown 所见即所得编辑（统一渲染器，编辑/预览样式一致）
 * - 自动保存（带 YAML frontmatter 元数据）
 * - 点击进入编辑模式，失焦退出编辑模式（Typora 体验）
 * - 通过 editable 切换只读/编辑，无需销毁重建编辑器
 */

import { useState, useEffect, useCallback, useRef } from 'react'
import { Editor, rootCtx, defaultValueCtx, editorViewOptionsCtx } from '@milkdown/core'
import { Milkdown, MilkdownProvider, useEditor } from '@milkdown/react'
import { commonmark } from '@milkdown/preset-commonmark'
import { gfm } from '@milkdown/preset-gfm'
import { nord } from '@milkdown/theme-nord'
import { listener, listenerCtx } from '@milkdown/plugin-listener'
import { history } from '@milkdown/plugin-history'

interface MarkdownContentProps {
  cardId: string
  contentPath?: string
  filePath?: string
  onSave?: (content: string) => void
  /** 默认是否可编辑（全屏模式默认 true，卡片内默认 false） */
  defaultEditable?: boolean
}

/** Milkdown 编辑器内部组件 */
function MilkdownEditorInner({ 
  value, 
  onChange, 
  onFocus,
  onBlur,
  defaultEditable = false
}: { 
  value: string
  onChange: (markdown: string) => void
  onFocus?: () => void
  onBlur?: () => void
  defaultEditable?: boolean
}) {
  const onChangeRef = useRef(onChange)
  const onFocusRef = useRef(onFocus)
  const onBlurRef = useRef(onBlur)
  const editableRef = useRef(defaultEditable)

  // 保持回调引用最新
  useEffect(() => {
    onChangeRef.current = onChange
    onFocusRef.current = onFocus
    onBlurRef.current = onBlur
  }, [onChange, onFocus, onBlur])

  // 初始化 Milkdown 编辑器
  useEditor((root) =>
    Editor.make()
      .config((ctx) => {
        ctx.set(rootCtx, root)
        ctx.set(defaultValueCtx, value)
        // 动态控制 editable 状态
        ctx.set(editorViewOptionsCtx, {
          editable: () => editableRef.current,
          attributes: { class: 'milkdown-editor' },
        })
        // 监听内容变化
        ctx.get(listenerCtx).markdownUpdated((_ctx, markdown) => {
          onChangeRef.current(markdown)
        })
      })
      .config(nord)
      .use(commonmark)
      .use(gfm)
      .use(history)
      .use(listener)
  )

  /** 进入编辑模式 */
  const enterEditMode = useCallback((container: HTMLElement) => {
    editableRef.current = true
    const prosemirror = container.querySelector('.ProseMirror') as HTMLElement | null
    if (prosemirror) {
      prosemirror.setAttribute('contenteditable', 'true')
      prosemirror.focus()
      // 如果点击的不是 ProseMirror 内部（即白色区域），将光标定位到内容末尾
      const selection = window.getSelection()
      if (!selection || selection.rangeCount === 0 || !prosemirror.contains(selection.anchorNode)) {
        // 将光标移到编辑器内容末尾
        const range = document.createRange()
        range.selectNodeContents(prosemirror)
        range.collapse(false) // false = collapse to end
        selection?.removeAllRanges()
        selection?.addRange(range)
      }
    }
    onFocusRef.current?.()
  }, [])

  /** 退出编辑模式 */
  const exitEditMode = useCallback((container: HTMLElement) => {
    editableRef.current = false
    const prosemirror = container.querySelector('.ProseMirror') as HTMLElement | null
    if (prosemirror) {
      prosemirror.setAttribute('contenteditable', 'false')
    }
    onBlurRef.current?.()
  }, [])

  return (
    <div
      className="milkdown-wrapper h-full"
      onDoubleClick={(e) => {
        // 只读模式下双击进入编辑
        if (!editableRef.current) {
          e.stopPropagation()
          enterEditMode(e.currentTarget)
        }
      }}
      onBlur={(e) => {
        // 检查焦点是否离开编辑器
        if (editableRef.current && !e.currentTarget.contains(e.relatedTarget)) {
          exitEditMode(e.currentTarget)
        }
      }}
    >
      <Milkdown />
    </div>
  )
}

/** Milkdown 编辑器包装组件 */
function MilkdownEditor(props: { 
  value: string
  onChange: (markdown: string) => void
  onFocus?: () => void
  onBlur?: () => void
  defaultEditable?: boolean
}) {
  return (
    <MilkdownProvider>
      <MilkdownEditorInner {...props} />
    </MilkdownProvider>
  )
}

/** 移除 YAML frontmatter */
function stripFrontmatter(text: string): string {
  return text.replace(/^---\n[\s\S]*?\n---\n*/, '')
}

/** 添加 YAML frontmatter 元数据 */
function withFrontmatter(cardId: string, content: string): string {
  return `---\n_nodeId: ${cardId}\nupdatedAt: ${Date.now()}\n---\n\n${content}`
}

/** Markdown 内容渲染器主组件 */
export default function MarkdownContent({ 
  cardId, 
  contentPath: _contentPath, 
  filePath,
  onSave,
  defaultEditable = false
}: MarkdownContentProps) {
  const [content, setContent] = useState('')
  const [isLoading, setIsLoading] = useState(false)
  const [editorKey, setEditorKey] = useState(0)
  const isDirtyRef = useRef(false)

  // 加载 Markdown 内容
  const loadContent = useCallback(async () => {
    if (!filePath) return

    setIsLoading(true)
    try {
      const result = await window.electronAPI?.readTextFile(filePath)
      if (result?.success && result.content) {
        // 移除 YAML frontmatter（如果有）
        const extractedContent = stripFrontmatter(result.content)
        setContent(extractedContent)
      } else {
        setContent('')
      }
    } catch (error) {
      console.error('加载 Markdown 内容失败:', error)
      setContent('')
    } finally {
      setIsLoading(false)
    }
  }, [filePath])

  useEffect(() => {
    loadContent()
  }, [loadContent])

  // 保存内容（带 frontmatter 元数据）
  const handleSaveContent = useCallback(async (newContent: string) => {
    setContent(newContent)
    isDirtyRef.current = true
    
    if (filePath) {
      try {
        const contentToSave = withFrontmatter(cardId, newContent)
        await window.electronAPI?.writeTextFile(filePath, contentToSave)
        onSave?.(newContent)
      } catch (error) {
        console.error('保存 Markdown 内容失败:', error)
      }
    }
  }, [filePath, cardId, onSave])

  // 进入编辑模式（focus 触发，无需额外操作）
  const handleFocus = useCallback(() => {
    // Milkdown 内部已处理 editable 切换
  }, [])

  // 退出编辑模式（blur 触发）
  const handleBlur = useCallback(() => {
    // 如果内容有变更，重新加载确保同步
    if (isDirtyRef.current) {
      isDirtyRef.current = false
      // 不需要重新加载，内容已在 onChange 中同步
    }
  }, [])

  // 当 filePath 变化时重建编辑器以同步内容
  useEffect(() => {
    setEditorKey(k => k + 1)
  }, [filePath])

  if (isLoading) {
    return (
      <div className="flex flex-col items-center justify-center h-full text-cream-400 p-4 gap-2">
        <span className="text-2xl">⏳</span>
        <span className="text-sm">加载中...</span>
      </div>
    )
  }

  return (
    <div className="h-full overflow-hidden bg-cream-50 flex flex-col">
      <MilkdownEditor
        key={editorKey}
        value={content}
        onChange={handleSaveContent}
        onFocus={handleFocus}
        onBlur={handleBlur}
        defaultEditable={defaultEditable}
      />
      {/* 空内容提示 */}
      {!content && (
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
          <p className="text-cream-400 text-sm">双击开始编写内容...</p>
        </div>
      )}
    </div>
  )
}
