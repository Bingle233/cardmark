import { useState, useRef, useEffect, useCallback, useMemo } from 'react'
import { useBoardStore, useUIStore } from '@/stores'
import { selectFolder, deleteFile, renameFile } from '@/services'
import FloatingPreview from '@/components/FloatingPreview'
import { FileInfo } from '@/types'
import {
  LayoutColumnFillIcon,
  PlusIcon,
  FolderIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  BoardIcon,
  FileIcon,
  MoreIcon,
} from '@/utils/icons'
import CardHeader from '@/components/Card/CardHeader'

/** 侧边栏最小/最大宽度 */
const MIN_SIDEBAR_WIDTH = 180
const MAX_SIDEBAR_WIDTH = 480

/** 右键菜单状态 */
interface ContextMenuState {
  x: number
  y: number
  itemPath: string
  itemType: 'board' | 'file'
  itemName: string
}

/** 侧边栏组件 - 显示工作区根目录下的白板和文件列表 */
export default function Sidebar() {
  const { currentBoard, workspacePath, workspaceItems, openBoard, createSubBoard, loadWorkspace } = useBoardStore()
  const { isSidebarOpen, toggleSidebar, sidebarWidth, setSidebarWidth } = useUIStore()
  const startSidebarDrag = useUIStore((s) => s.startSidebarDrag)
  const sidebarDrag = useUIStore((s) => s.sidebarDrag)
  const dragOverSidebarBoard = useUIStore((s) => s.dragOverSidebarBoard)
  const dragOverSidebarRoot = useUIStore((s) => s.dragOverSidebarRoot)
  const [isCreating, setIsCreating] = useState(false)
  const [isSelecting, setIsSelecting] = useState(false)

  // 分组折叠状态
  const [boardsExpanded, setBoardsExpanded] = useState(true)
  const [filesExpanded, setFilesExpanded] = useState(true)
  // 工作区菜单展开状态
  const [workspaceMenuOpen, setWorkspaceMenuOpen] = useState(false)

  // 悬浮预览状态
  const [hoveredFile, setHoveredFile] = useState<FileInfo | null>(null)
  const [mousePosition, setMousePosition] = useState({ x: 0, y: 0 })
  const hoverTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  // 右键菜单状态
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null)
  // 重命名状态：正在重命名的项目路径
  const [renamingItem, setRenamingItem] = useState<string | null>(null)

  // 拖动调整侧边栏宽度：记录起始位置和宽度
  const resizeStartRef = useRef<{ x: number; width: number } | null>(null)
  // 工作区菜单引用（用于点击外部关闭）
  const workspaceMenuRef = useRef<HTMLDivElement>(null)
  // 工作区菜单的 fixed 定位坐标
  const [menuPosition, setMenuPosition] = useState<{ top: number; left: number } | null>(null)

  /** 开始拖动调整侧边栏宽度 */
  const handleResizeStart = useCallback((e: React.MouseEvent) => {
    e.preventDefault()
    e.stopPropagation()
    resizeStartRef.current = { x: e.clientX, width: sidebarWidth }

    const handleMouseMove = (moveEvent: MouseEvent) => {
      if (!resizeStartRef.current) return
      const deltaX = moveEvent.clientX - resizeStartRef.current.x
      const newWidth = Math.min(MAX_SIDEBAR_WIDTH, Math.max(MIN_SIDEBAR_WIDTH, resizeStartRef.current.width + deltaX))
      setSidebarWidth(newWidth)
    }

    const handleMouseUp = () => {
      resizeStartRef.current = null
      document.removeEventListener('mousemove', handleMouseMove)
      document.removeEventListener('mouseup', handleMouseUp)
      document.body.style.userSelect = ''
      document.body.style.cursor = ''
    }

    document.body.style.userSelect = 'none'
    document.body.style.cursor = 'col-resize'
    document.addEventListener('mousemove', handleMouseMove)
    document.addEventListener('mouseup', handleMouseUp)
  }, [sidebarWidth, setSidebarWidth])

  // 组件卸载时清除定时器
  useEffect(() => {
    return () => {
      if (hoverTimerRef.current) clearTimeout(hoverTimerRef.current)
    }
  }, [])

  // 点击空白处关闭右键菜单和工作区菜单
  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      setContextMenu(null)
      if (workspaceMenuRef.current && !workspaceMenuRef.current.contains(e.target as Node)) {
        setWorkspaceMenuOpen(false)
      }
    }
    if (contextMenu || workspaceMenuOpen) {
      window.addEventListener('click', handleClick)
    }
    return () => window.removeEventListener('click', handleClick)
  }, [contextMenu, workspaceMenuOpen])

  /** 选择工作区 */
  const handleSelectWorkspace = async () => {
    setIsSelecting(true)
    const folderPath = await selectFolder()
    setIsSelecting(false)

    if (folderPath) {
      await loadWorkspace(folderPath)
    }
  }

  /** 创建新白板（在工作区根目录下） */
  const handleCreateSubBoard = async () => {
    setIsCreating(true)
    await createSubBoard()
    setIsCreating(false)
  }

  /** 右键菜单事件处理 */
  const handleContextMenu = (e: React.MouseEvent, item: { path: string; type: 'board' | 'file'; name: string }) => {
    e.preventDefault()
    e.stopPropagation()
    setContextMenu({
      x: e.clientX,
      y: e.clientY,
      itemPath: item.path,
      itemType: item.type,
      itemName: item.name,
    })
  }

  /** 删除项目 */
  const handleDeleteItem = async (item: ContextMenuState) => {
    const isBoard = item.itemType === 'board'
    const label = item.itemName.replace(/\.[^.]+$/, '')
    const confirmed = isBoard
      ? window.confirm(`确定要删除白板「${label}」吗？\n这将删除本地文件夹和其中的所有文件！`)
      : window.confirm(`确定要删除文件「${label}」吗？\n此操作将删除本地文件！`)

    if (!confirmed) return

    const success = await deleteFile(item.itemPath)
    if (success) {
      await loadWorkspace(workspacePath!)
    }
    setContextMenu(null)
  }

  /** 重命名项目 - 触发 CardHeader 编辑模式 */
  const handleRenameItem = (item: ContextMenuState) => {
    setRenamingItem(item.itemPath)
    setContextMenu(null)
  }

  /** 重命名完成回调 */
  const handleLabelChange = async (itemPath: string, oldName: string, newLabel: string) => {
    const ext = oldName.match(/\.[^.]+$/)?.[0] || ''
    const newName = newLabel + ext
    if (newName === oldName) return

    const newPath = itemPath.replace(/[^/\\]+$/, newName)
    const success = await renameFile(itemPath, newPath)
    if (success) {
      // 如果重命名的是当前打开的白板，需要重新打开新路径
      if (currentBoard?.path === itemPath) {
        await openBoard(newPath)
      }
      await loadWorkspace(workspacePath!)
    }
  }

  // 按类型分组项目
  const { boardItems, fileItems } = useMemo(() => {
    const boards = workspaceItems.filter((i) => i.type === 'board')
    const files = workspaceItems.filter((i) => i.type === 'file')
    return { boardItems: boards, fileItems: files }
  }, [workspaceItems])

  /** 渲染单个项目卡片 */
  const renderItem = (item: (typeof workspaceItems)[0]) => {
    const isCurrentBoard = currentBoard?.path === item.path
    // 高亮：来自拖拽的悬停目标
    const isDropHighlighted = dragOverSidebarBoard === item.path

    const fileInfo: FileInfo = {
      name: item.name,
      type: item.type === 'board' ? 'board' : item.fileType || 'text',
      path: item.path,
    }

    return (
      <div
        key={item.path}
        data-sidebar-board={item.type === 'board' ? item.path : undefined}
        className={`
          relative rounded-card overflow-hidden transition-all select-none
          ${isDropHighlighted
            ? 'bg-primary-100 ring-2 ring-primary-400'
            : isCurrentBoard
              ? 'bg-primary-50'
              : 'hover:bg-cream-200'
          }
        `}
        onClick={() => item.type === 'board' && openBoard(item.path)}
        onMouseDown={(e) => {
          // 文件项：通过 UI Store 启动原生鼠标拖拽
          if (item.type === 'file' && item.fileType && e.button === 0) {
            e.preventDefault()
            // 计算鼠标相对于侧边栏项元素的偏移量
            const rect = e.currentTarget.getBoundingClientRect()
            const offsetX = e.clientX - rect.left
            const offsetY = e.clientY - rect.top
            startSidebarDrag({
              fileName: item.name,
              fileType: item.fileType,
              filePath: item.path,
              mouseX: e.clientX,
              mouseY: e.clientY,
              offsetX,
              offsetY,
              itemWidth: rect.width,
              itemHeight: rect.height,
            })
          }
        }}
        onContextMenu={(e) => handleContextMenu(e, item)}
        onMouseEnter={(e) => {
          if (sidebarDrag) return // 拖拽中不触发预览
          if (hoverTimerRef.current) clearTimeout(hoverTimerRef.current)
          setMousePosition({ x: e.clientX, y: e.clientY })
          hoverTimerRef.current = setTimeout(() => {
            setHoveredFile(fileInfo)
          }, 250)
        }}
        onMouseLeave={() => {
          if (hoverTimerRef.current) {
            clearTimeout(hoverTimerRef.current)
            hoverTimerRef.current = null
          }
          setHoveredFile(null)
        }}
      >
        {/* 当前白板左侧指示条 */}
        {isCurrentBoard && (
          <div className="absolute left-0 top-1 bottom-1 w-1 bg-primary-500 rounded-full" />
        )}
        <div className={isCurrentBoard ? 'pl-2' : ''}>
          <CardHeader
            cardName={item.name}
            cardType={item.type === 'board' ? 'board' : item.fileType || 'text'}
            displayMode="compact"
            variant="sidebar"
            startEditing={renamingItem === item.path}
            onEditingDone={() => setRenamingItem(null)}
            onLabelChange={(newLabel) => handleLabelChange(item.path, item.name, newLabel)}
          />
        </div>
      </div>
    )
  }

  /** 渲染分组标题 */
  const renderGroupHeader = (
    title: string,
    count: number,
    icon: React.ReactNode,
    isExpanded: boolean,
    onToggle: () => void
  ) => (
    <button
      onClick={onToggle}
      className="w-full flex items-center gap-2 px-2 py-1.5 text-sm font-semibold text-cream-500 hover:text-cream-600 transition-colors"
    >
      {isExpanded ? (
        <ChevronDownIcon className="w-3.5 h-3.5 flex-shrink-0" />
      ) : (
        <ChevronRightIcon className="w-3.5 h-3.5 flex-shrink-0" />
      )}
      <span className="flex items-center gap-1.5">
        {icon}
        <span>{title}</span>
      </span>
      <span className="text-xs text-cream-400 font-normal ml-auto">{count}</span>
    </button>
  )

  // ========== 收起状态 ==========
  if (!isSidebarOpen) {
    return (
      <div className="w-12 h-full bg-cream-100 border-r border-ui-border flex flex-col items-center py-3 gap-2" style={{ borderRightWidth: 'var(--border-width-middle)' }}>
        {/* 展开按钮 */}
        <button
          onClick={toggleSidebar}
          className="p-2 hover:bg-cream-200 rounded-card-sm transition-colors"
          title="展开侧边栏"
        >
          <LayoutColumnFillIcon className="w-4 h-4 text-cream-500" />
        </button>

        <div className="w-6 h-px bg-cream-300" />

        {/* 工作区图标 */}
        <button
          onClick={handleSelectWorkspace}
          className="p-2 hover:bg-cream-200 rounded-card-sm transition-colors"
          title={workspacePath || '选择工作区'}
        >
          <FolderIcon className="w-4 h-4 text-cream-500" />
        </button>

        {/* 新建白板按钮 */}
        {workspacePath && (
          <button
            onClick={handleCreateSubBoard}
            disabled={isCreating}
            className="p-2 hover:bg-cream-200 rounded-card-sm transition-colors disabled:opacity-50"
            title="新建白板"
          >
            <PlusIcon className="w-4 h-4 text-cream-500" />
          </button>
        )}

        <div className="w-6 h-px bg-cream-300" />

        {/* 当前打开的白板指示点 */}
        {boardItems.map((item) => {
          const isCurrent = currentBoard?.path === item.path
          return (
            <button
              key={item.path}
              onClick={() => openBoard(item.path)}
              className={`
                w-7 h-7 rounded-card-sm flex items-center justify-center transition-colors
                ${isCurrent ? 'bg-primary-100 text-primary-600' : 'hover:bg-cream-200 text-cream-400'}
              `}
              title={item.name}
            >
              <BoardIcon className="w-3.5 h-3.5" />
            </button>
          )
        })}
      </div>
    )
  }

  // ========== 展开状态 ==========
  return (
    <div
      data-sidebar
      data-sidebar-root={workspacePath}
      className={`h-full bg-cream-100 border-r border-ui-border flex flex-col relative ${dragOverSidebarRoot ? 'ring-2 ring-primary-400 ring-inset' : ''}`}
      style={{ width: sidebarWidth, borderRightWidth: 'var(--border-width-middle)' }}
    >
      {/* 拖动调整宽度的手柄 */}
      <div
        className="absolute top-0 right-0 bottom-0 w-1 cursor-col-resize hover:bg-primary-300 active:bg-primary-400 transition-colors z-20"
        onMouseDown={handleResizeStart}
        title="拖动调整宽度"
      />

      {/* 侧边栏头部 - 简化为一行 */}
      <div className="border-b border-ui-border shrink-0 px-3 h-10 flex items-center justify-between gap-2" style={{ borderBottomWidth: 'var(--border-width-middle)' }}>
        {/* 左侧：文件夹图标 + 工作区名称 */}
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <FolderIcon className="w-4 h-4 text-cream-500 flex-shrink-0" />
          <span
            className="text-sm font-bold text-cream-600 truncate"
            title={workspacePath ? workspacePath.split(/[\/\\]/).pop() : '未选择工作区'}
          >
            {workspacePath ? workspacePath.split(/[\/\\]/).pop() : '未选择'}
          </span>
        </div>

        {/* 右侧：菜单 + 收起 */}
        <div className="flex items-center gap-0.5 flex-shrink-0">
          {/* 工作区菜单 */}
          <div className="relative" ref={workspaceMenuRef}>
            <button
              onClick={(e) => {
                e.stopPropagation()
                if (!workspaceMenuOpen) {
                  // 计算按钮位置，菜单左对齐按钮，但确保不超出窗口左边界
                  const rect = e.currentTarget.getBoundingClientRect()
                  const menuWidth = 220
                  // 优先左对齐按钮左边缘；如果会超出右侧窗口，则右对齐按钮右边缘
                  let left = rect.left
                  if (left + menuWidth > window.innerWidth) {
                    left = window.innerWidth - menuWidth - 8
                  }
                  // 确保不超出左侧窗口
                  if (left < 8) left = 8
                  setMenuPosition({ top: rect.bottom + 4, left })
                }
                setWorkspaceMenuOpen(!workspaceMenuOpen)
              }}
              className="p-1.5 hover:bg-cream-200 rounded-card-sm transition-colors"
              title="工作区菜单"
            >
              <MoreIcon className="w-4 h-4 text-cream-500" />
            </button>

            {/* 下拉菜单 - 使用 fixed 定位避免被祖先 overflow 裁剪 */}
            {workspaceMenuOpen && menuPosition && (
              <div
                className="fixed bg-cream-50 rounded-card shadow-dropdown border border-ui-border py-1 w-[220px] z-[9999]"
                style={{ top: menuPosition.top, left: menuPosition.left }}
                onClick={(e) => e.stopPropagation()}
              >
                <button
                  onClick={() => {
                    handleSelectWorkspace()
                    setWorkspaceMenuOpen(false)
                  }}
                  disabled={isSelecting}
                  className="w-full px-3 py-1.5 text-left text-sm text-cream-600 hover:bg-cream-100 flex items-center gap-2 transition-colors disabled:opacity-50"
                >
                  <FolderIcon className="w-4 h-4 text-cream-400" />
                  {isSelecting ? '选择中...' : '切换工作区'}
                </button>
                {workspacePath && (
                  <>
                    <div className="border-t border-ui-border my-1" />
                    <p className="px-3 py-1 text-xs text-cream-400 truncate" title={workspacePath}>
                      {workspacePath}
                    </p>
                  </>
                )}
              </div>
            )}
          </div>

          {/* 收起按钮 */}
          <button
            onClick={toggleSidebar}
            className="p-1.5 hover:bg-cream-200 rounded-card-sm transition-colors"
            title="收起侧边栏"
          >
            <LayoutColumnFillIcon className="w-4 h-4 text-cream-500" />
          </button>
        </div>
      </div>

      {/* 未选择工作区状态 */}
      {!workspacePath && (
        <div className="p-3">
          <button
            onClick={handleSelectWorkspace}
            disabled={isSelecting}
            className="w-full px-3 py-2 text-sm bg-primary-500 text-white rounded-card shadow-card hover:bg-primary-600 disabled:opacity-50 transition-colors flex items-center justify-center gap-1"
          >
            <FolderIcon className="w-4 h-4" />
            {isSelecting ? '选择中...' : '打开工作区'}
          </button>
        </div>
      )}

      {/* 项目列表 */}
      {workspacePath && (
        <div className="flex-1 overflow-auto">
          {/* 新建按钮 - 粘性定位在顶部 */}
          <div className="sticky top-0 z-10 bg-cream-100 px-2 py-2 border-b border-ui-border" style={{ borderBottomWidth: 'var(--border-width-middle)' }}>
            <button
              onClick={handleCreateSubBoard}
              disabled={isCreating}
              className="w-full px-3 py-1.5 text-xs bg-primary-500 text-white rounded-card shadow-card hover:bg-primary-600 disabled:opacity-50 disabled:cursor-not-allowed transition-colors flex items-center justify-center gap-1.5"
              title="新建白板"
            >
              <PlusIcon className="w-3.5 h-3.5" />
              {isCreating ? '创建中...' : '新建白板'}
            </button>
          </div>

          <div className="p-2 space-y-1">
            {/* 白板分组 */}
            {boardItems.length > 0 && (
              <div>
                {renderGroupHeader(
                  '白板',
                  boardItems.length,
                  <BoardIcon className="w-3.5 h-3.5" />,
                  boardsExpanded,
                  () => setBoardsExpanded(!boardsExpanded)
                )}
                {boardsExpanded && (
                  <div className="space-y-1 mt-1">
                    {boardItems.map((item) => renderItem(item))}
                  </div>
                )}
              </div>
            )}

            {/* 文件分组 */}
            {fileItems.length > 0 && (
              <div>
                {renderGroupHeader(
                  '文件',
                  fileItems.length,
                  <FileIcon className="w-3.5 h-3.5" />,
                  filesExpanded,
                  () => setFilesExpanded(!filesExpanded)
                )}
                {filesExpanded && (
                  <div className="space-y-1 mt-1">
                    {fileItems.map((item) => renderItem(item))}
                  </div>
                )}
              </div>
            )}

            {/* 空状态 */}
            {workspaceItems.length === 0 && (
              <div className="text-center py-6 text-cream-400">
                <p className="text-sm">暂无内容</p>
                <p className="text-xs mt-1">点击上方按钮创建白板</p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* 悬浮预览 */}
      <FloatingPreview file={hoveredFile} position={mousePosition} />

      {/* 右键菜单 - 侧边栏不在 transform 容器内，fixed 定位正常 */}
      {contextMenu && (
        <div
          className="fixed bg-cream-50 rounded-card shadow-dropdown border border-ui-border py-1 min-w-[160px] z-[9999]"
          style={{ left: contextMenu.x, top: contextMenu.y }}
          onClick={(e) => e.stopPropagation()}
        >
          <button
            className="w-full px-3 py-1.5 text-left text-sm hover:bg-cream-100 flex items-center gap-2 text-cream-600 transition-colors"
            onClick={() => handleRenameItem(contextMenu)}
          >
            <svg className="w-4 h-4 text-cream-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M17 3a2.828 2.828 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5L17 3z" /></svg>
            重命名
          </button>
          <div className="border-t border-ui-border my-1" />
          <button
            className="w-full px-3 py-1.5 text-left text-sm hover:bg-danger-50 text-danger-500 hover:text-danger-600 flex items-center gap-2 transition-colors"
            onClick={() => handleDeleteItem(contextMenu)}
          >
            <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="3 6 5 6 21 6" /><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" /></svg>
            删除{contextMenu.itemType === 'board' ? '白板' : '文件'}
          </button>
        </div>
      )}
    </div>
  )
}
