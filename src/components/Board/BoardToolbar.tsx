import { useState } from 'react'
import { useBoardStore, useUIStore } from '@/stores'
import { getFileName, findEmptyPosition, normalizePath } from '@/utils'
import { readSubDirectories, saveBoardData, createDirectory } from '@/services'
import { MarkdownIcon, TextFileIcon, ImageIcon, BoardIcon, KanbanIcon } from '@/utils/icons'
import type { CardLayout } from '@/types'

/** 白板专用工具栏 - 在当前白板中新建卡片 */
export default function BoardToolbar() {
  const { currentBoard, createCard, createKanban, goToParentBoard, canGoToParent, openBoard, workspacePath } = useBoardStore()
  const viewport = useUIStore((state) => state.viewport)
  const [showCreateMenu, setShowCreateMenu] = useState(false)
  const [isCreating, setIsCreating] = useState(false)
  
  /** 解析面包屑路径 - 只显示白板层级，不包含工作区根 */
  const breadcrumbs = (() => {
    if (!currentBoard || !workspacePath) return []
    const normalizedCurrent = normalizePath(currentBoard.path)
    const normalizedWorkspace = normalizePath(workspacePath)
    
    // 从当前白板路径中去掉工作区根前缀，得到相对路径
    if (!normalizedCurrent.startsWith(normalizedWorkspace)) return []
    const relativePath = normalizedCurrent.slice(normalizedWorkspace.length).replace(/^\//, '')
    if (!relativePath) return [] // 就在工作区根，不需要面包屑
    
    const parts = relativePath.split('/').filter(Boolean)
    return parts.map((part, index) => ({
      name: part,
      path: `${normalizedWorkspace}/${parts.slice(0, index + 1).join('/')}`,
    }))
  })()
  
  /** 创建 Markdown 卡片 */
  const handleCreateMarkdown = async () => {
    if (!currentBoard) return
    setIsCreating(true)
    await createCard('markdown', undefined, viewport)
    setIsCreating(false)
    setShowCreateMenu(false)
  }
  
  /** 创建文本卡片 */
  const handleCreateText = async () => {
    if (!currentBoard) return
    setIsCreating(true)
    await createCard('text', undefined, viewport)
    setIsCreating(false)
    setShowCreateMenu(false)
  }
  
  /** 创建图片卡片 */
  const handleCreateImage = async () => {
    if (!currentBoard) return
    setIsCreating(true)
    try {
      // 图片需要通过对话框选择
      const { openDialog, writeBinaryFile } = await import('@/services')
      const result = await openDialog({
        title: '选择图片',
        filters: [{ name: '图片', extensions: ['png', 'jpg', 'jpeg', 'gif', 'webp'] }],
        properties: ['openFile']
      })
      
      if (!result.canceled && result.filePaths && result.filePaths[0]) {
        // 读取选择的图片
        const { readBinaryFile } = await import('@/services')
        const imageData = await readBinaryFile(result.filePaths[0])
        if (imageData.success && imageData.data) {
          // 获取文件名（兼容 Windows 路径）
          const fileName = getFileName(result.filePaths[0])
          const targetPath = `${currentBoard.path}/${fileName}`
          await writeBinaryFile(targetPath, imageData.data)
          
          // 手动创建卡片并设置视口中心位置，避免 refreshBoard 导致位置不可控
          const position = findEmptyPosition(currentBoard.cards, viewport)
          const newCard: CardLayout = {
            name: fileName,
            type: 'image',
            x: position.x,
            y: position.y,
            width: 300,
            height: 200,
            displayMode: 'expanded',
          }
          
          const newBoard = {
            ...currentBoard,
            cards: [...currentBoard.cards, newCard]
          }
          await saveBoardData(currentBoard.path, newBoard)
          useBoardStore.setState({ currentBoard: newBoard })
        }
      }
    } catch (error) {
      console.error('创建图片失败:', error)
    }
    setIsCreating(false)
    setShowCreateMenu(false)
  }
  
  /** 创建子白板卡片 */
  const handleCreateSubBoard = async () => {
    if (!currentBoard) return
    setIsCreating(true)
    try {
      // 子白板在当前白板目录下创建
      const baseName = '新建子白板'
      let name = baseName
      let index = 1
      // 从文件系统获取子目录列表来检查同名
      const existingChildren = await readSubDirectories(currentBoard.path)
      while (existingChildren.some(child => {
        const childName = getFileName(child)
        return childName === name || childName === `${name}.json`
      })) {
        name = `${baseName} ${index}`
        index++
      }

      // 1. 创建目录
      await createDirectory(`${currentBoard.path}/${name}`)

      // 2. 在当前白板中添加 type:'board' 的卡片条目
      const position = findEmptyPosition(currentBoard.cards, viewport, 400, 300)
      const newCard: CardLayout = {
        name,
        type: 'board',
        x: position.x,
        y: position.y,
        width: 400,
        height: 300,
        displayMode: 'expanded',
      }

      const newBoard = {
        ...currentBoard,
        cards: [...currentBoard.cards, newCard]
      }

      // 3. 保存白板数据（包含新的卡片条目）
      await saveBoardData(currentBoard.path, newBoard)

      // 4. 更新状态
      useBoardStore.setState({ currentBoard: newBoard })
    } catch (error) {
      console.error('创建子白板失败:', error)
    }
    setIsCreating(false)
    setShowCreateMenu(false)
  }
  
  /** 创建看板 */
  const handleCreateKanban = async () => {
    if (!currentBoard) return
    setIsCreating(true)
    try {
      await createKanban(undefined, viewport)
    } catch (error) {
      console.error('创建看板失败:', error)
    }
    setIsCreating(false)
    setShowCreateMenu(false)
  }
  
  if (!currentBoard) return null
  
  return (
    <div className="absolute top-4 left-4 flex items-center gap-2 z-10">
      {/* 返回上一级按钮 */}
      <button
        onClick={() => goToParentBoard()}
        disabled={!canGoToParent()}
        className="p-1.5 bg-cream-100 rounded-lg shadow-card hover:bg-cream-200 border border-ui-border disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
        title="返回上一级白板"
      >
        <svg width="16" height="16" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg">
          <path d="M10 3L5 8L10 13" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
        </svg>
      </button>
      
      {/* 面包屑导航 - 只显示白板层级 */}
      {breadcrumbs.length > 0 && (
        <div className="flex items-center gap-1 px-2 py-1 bg-cream-100 rounded-lg shadow-card border border-ui-border text-sm">
          {breadcrumbs.map((crumb, index) => (
            <span key={crumb.path} className="flex items-center gap-1">
              {index > 0 && <span className="text-cream-300">/</span>}
              {index < breadcrumbs.length - 1 ? (
                <button
                  onClick={() => openBoard(crumb.path)}
                  className="text-cream-400 hover:text-primary-600 hover:underline transition-colors truncate max-w-[120px]"
                  title={crumb.name}
                >
                  {crumb.name}
                </button>
              ) : (
                <span className="text-cream-600 font-medium truncate max-w-[150px]" title={crumb.name}>
                  {crumb.name}
                </span>
              )}
            </span>
          ))}
        </div>
      )}
      
      {/* 新建卡片按钮 */}
      <div className="relative">
        <button
          onClick={() => setShowCreateMenu(!showCreateMenu)}
          disabled={isCreating}
          className="px-3 py-1.5 bg-cream-100 rounded-lg shadow-card hover:bg-cream-200 text-sm font-medium border border-ui-border disabled:opacity-50"
        >
          {isCreating ? '创建中...' : '+ 新建卡片'}
        </button>
        
        {/* 下拉菜单 */}
        {showCreateMenu && (
          <div className="absolute top-full left-0 mt-1 bg-cream-50 rounded-lg shadow-dropdown py-1 min-w-[160px] z-20 border border-ui-border">
            <button
              onClick={handleCreateMarkdown}
              className="w-full px-3 py-1.5 text-left text-sm hover:bg-cream-200 flex items-center gap-2 text-cream-600"
            >
              <MarkdownIcon className="w-4 h-4 text-cream-400" />
              <span>Markdown</span>
            </button>
            <button
              onClick={handleCreateText}
              className="w-full px-3 py-1.5 text-left text-sm hover:bg-cream-200 flex items-center gap-2 text-cream-600"
            >
              <TextFileIcon className="w-4 h-4 text-cream-400" />
              <span>文本文件</span>
            </button>
            <button
              onClick={handleCreateImage}
              className="w-full px-3 py-1.5 text-left text-sm hover:bg-cream-200 flex items-center gap-2 text-cream-600"
            >
              <ImageIcon className="w-4 h-4 text-cream-400" />
              <span>图片</span>
            </button>
            <div className="border-t my-1 border-ui-border" />
            <button
              onClick={handleCreateSubBoard}
              className="w-full px-3 py-1.5 text-left text-sm hover:bg-cream-200 flex items-center gap-2 text-cream-600"
            >
              <BoardIcon className="w-4 h-4 text-cream-400" />
              <span>子白板</span>
            </button>
            <button
              onClick={handleCreateKanban}
              className="w-full px-3 py-1.5 text-left text-sm hover:bg-cream-200 flex items-center gap-2 text-cream-600"
            >
              <KanbanIcon className="w-4 h-4 text-cream-400" />
              <span>看板</span>
            </button>
          </div>
        )}
      </div>
      
      {/* 点击其他地方关闭菜单 */}
      {showCreateMenu && (
        <div 
          className="fixed inset-0 z-10" 
          onClick={() => setShowCreateMenu(false)}
        />
      )}
    </div>
  )
}
