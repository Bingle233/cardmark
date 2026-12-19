import { create } from 'zustand'
import { Board, CardLayout, CardLink, DisplayMode, Kanban, AnchorDirection } from '@/types'
import { loadBoard, saveBoardData, saveBoardDataImmediate, createDirectory, writeFileContent, readSubDirectories, deleteFile, renameFile } from '@/services'
import { getFileName, findEmptyPosition, normalizePath, DEFAULT_CARD_SIZE, updateKanbanOnBoard, addCardToKanbanOnBoard, removeCardFromKanbanOnBoard } from '@/utils'
import { pushHistory, undo as undoHistory, redo as redoHistory, canUndo, canRedo } from './historyManager'
import { useUIStore } from './uiStore'

interface WorkspaceItem {
  name: string
  path: string
  type: 'board' | 'file'
  fileType?: 'text' | 'markdown' | 'image'
}

interface BoardState {
  currentBoard: Board | null
  workspacePath: string | null
  workspaceItems: WorkspaceItem[]
  isLoading: boolean
  /** 各白板的数据版本号（按规范化路径记录），用于只刷新受影响的子白板 */
  boardVersions: Record<string, number>
  
  setWorkspacePath: (path: string | null) => void
  /** 标记某个白板的数据已变化，通知挂载中的该白板刷新 */
  invalidateBoard: (boardPath: string) => void
  /** 同时标记多个白板的数据已变化 */
  invalidateBoards: (boardPaths: string[]) => void
  loadWorkspace: (path: string) => Promise<boolean>
  openBoard: (boardPath: string) => Promise<void>
  /** 返回上一级白板（打开父白板） */
  goToParentBoard: () => Promise<void>
  /** 是否可以返回上一级 */
  canGoToParent: () => boolean
  updateCardPosition: (cardName: string, x: number, y: number, skipSave?: boolean) => void
  updateCardSize: (cardName: string, width: number, height: number) => void
  updateCardDisplayMode: (cardName: string, displayMode: DisplayMode) => void
  createLink: (fromCard: string, toCard: string, color?: string, style?: 'solid' | 'dashed', fromAnchor?: AnchorDirection, toAnchor?: AnchorDirection) => void
  deleteLink: (linkId: string) => void
  deleteCard: (cardName: string, boardPath?: string) => Promise<boolean>
  createSubBoard: (name?: string) => Promise<boolean>
  createCard: (type: 'text' | 'markdown' | 'image', name?: string, viewport?: { x: number; y: number; zoom: number }) => Promise<boolean>
  createKanban: (title?: string, viewport?: { x: number; y: number; zoom: number }) => Promise<boolean>
  refreshBoard: () => Promise<void>
  refreshWorkspaceItems: () => Promise<void>
  undo: () => void
  redo: () => void
  canUndo: () => boolean
  canRedo: () => boolean
  /** 跨容器移动卡片；可同时指定要加入的目标看板（一次性完成移动与看板归属更新） */
  moveCardToContainer: (
    cardName: string, 
    targetContainerPath: string, 
    position: { x: number; y: number; width: number; height: number },
    sourceBoardPath?: string,
    targetKanban?: { kanbanId: string; insertIndex?: number }
  ) => Promise<boolean>
  /** 更新视口状态并持久化 */
  updateViewport: (viewport: { x: number; y: number; zoom: number }) => void
  /** 批量删除卡片 */
  deleteCards: (cardNames: string[]) => Promise<boolean>
  /** 更新看板数据 */
  updateKanban: (kanbanId: string, updatedKanban: Partial<Kanban>) => void
  /** 将卡片加入看板（从白板画布消失，出现在看板内） */
  addCardToKanban: (kanbanId: string, cardName: string, insertIndex?: number) => void
  /** 将卡片加入指定白板（含嵌入子白板）里的看板 */
  addCardToKanbanInBoard: (boardPath: string, kanbanId: string, cardName: string, insertIndex?: number) => Promise<boolean>
  /** 将卡片从看板移出到白板（从看板消失，重新出现在白板画布上） */
  removeCardFromKanban: (kanbanId: string, cardName: string, dropPosition?: { x: number; y: number }) => void
  /** 移除卡片记录（不删除物理文件），同时清理连线与看板引用 */
  removeCardRecord: (cardName: string, boardPath?: string) => Promise<boolean>
  /** 重命名卡片（文件 + 内存数据同步更新，无需 reload）；可指定嵌入子白板路径 */
  renameCard: (cardName: string, newName: string, boardPath?: string) => Promise<boolean>
}

/** 生成默认白板名称 */
function generateDefaultBoardName(existingItems: WorkspaceItem[]): string {
  const baseName = '新建白板'
  const existingNames = existingItems.map(item => item.name)
  
  if (!existingNames.includes(baseName)) {
    return baseName
  }
  
  let index = 1
  while (existingNames.includes(`${baseName} ${index}`)) {
    index++
  }
  return `${baseName} ${index}`
}

/** 生成默认卡片名称 */
function generateDefaultCardName(type: 'text' | 'markdown' | 'image', existingCards: CardLayout[]): string {
  const ext = type === 'markdown' ? '.md' : type === 'text' ? '.txt' : '.png'
  const baseName = type === 'markdown' ? '新建文档' : type === 'text' ? '新建文本' : '新建图片'
  const fullName = `${baseName}${ext}`
  
  const existingNames = existingCards.map(c => c.name)
  if (!existingNames.includes(fullName)) {
    return fullName
  }
  
  let index = 1
  while (existingNames.includes(`${baseName} ${index}${ext}`)) {
    index++
  }
  return `${baseName} ${index}${ext}`
}

export const useBoardStore = create<BoardState>((set, get) => ({
  currentBoard: null,
  workspacePath: null,
  workspaceItems: [],
  isLoading: false,
  boardVersions: {},
  
  setWorkspacePath: (path) => set({ workspacePath: path }),

  /** 标记白板数据已变化（仅刷新该白板） */
  invalidateBoard: (boardPath) => {
    get().invalidateBoards([boardPath])
  },

  /** 批量标记白板数据已变化（去重后递增各自版本） */
  invalidateBoards: (boardPaths) => {
    if (boardPaths.length === 0) return
    const keys = new Set(boardPaths.map(normalizePath))
    set((state) => {
      const boardVersions = { ...state.boardVersions }
      for (const key of keys) {
        boardVersions[key] = (boardVersions[key] || 0) + 1
      }
      return { boardVersions }
    })
  },
  
  loadWorkspace: async (path) => {
    set({ isLoading: true, workspacePath: path })
    try {
      const board = await loadBoard(path)
      // 从文件系统获取子目录列表（替代 board.children）
      const subDirs = await readSubDirectories(path)
      // 将子目录和卡片合并为 workspaceItems
      const items: WorkspaceItem[] = [
        ...subDirs.map(p => ({
          name: getFileName(p),
          path: p,
          type: 'board' as const
        })),
        ...(board.cards || [])
          .filter(c => c.type !== 'board' && c.type !== 'kanban')
          .map(c => ({
            name: c.name,
            path: `${path}/${c.name}`,
            type: 'file' as const,
            fileType: c.type as 'text' | 'markdown' | 'image'
          }))
      ]
      
      // 查找第一个子白板
      const firstBoard = items.find(item => item.type === 'board')
      
      if (firstBoard) {
        // 打开第一个子白板
        const firstBoardData = await loadBoard(firstBoard.path)
        // 同步白板的视口到 uiStore
        useUIStore.getState().setViewport(firstBoardData.viewport)
        set({ 
          currentBoard: firstBoardData, 
          workspaceItems: items,
          isLoading: false,
        })
      } else {
        // 没有子白板，显示空状态
        set({ 
          currentBoard: null, 
          workspaceItems: items,
          isLoading: false,
        })
      }
      return true
    } catch (error) {
      console.error('加载工作区失败:', error)
      set({ isLoading: false })
      return false
    }
  },
  
  openBoard: async (boardPath) => {
    set({ isLoading: true })
    try {
      const board = await loadBoard(boardPath)
      // 同步白板的视口到 uiStore
      useUIStore.getState().setViewport(board.viewport)
      set({ currentBoard: board, isLoading: false })
    } catch (error) {
      console.error('打开白板失败:', error)
      set({ isLoading: false })
    }
  },
  
  goToParentBoard: async () => {
    const { currentBoard, workspacePath } = get()
    if (!currentBoard || !workspacePath) return
    
    // 计算父白板路径：当前白板路径的上一级目录
    const normalizedCurrent = normalizePath(currentBoard.path)
    const normalizedWorkspace = normalizePath(workspacePath)
    
    // 如果当前就在工作区根目录，无法返回
    if (normalizedCurrent === normalizedWorkspace) return
    
    const parentPath = normalizedCurrent.substring(0, normalizedCurrent.lastIndexOf('/'))
    // 父路径不能低于工作区根路径
    if (!parentPath.startsWith(normalizedWorkspace)) return
    
    set({ isLoading: true })
    try {
      const board = await loadBoard(parentPath)
      useUIStore.getState().setViewport(board.viewport)
      set({ currentBoard: board, isLoading: false })
    } catch (error) {
      console.error('返回上一级白板失败:', error)
      set({ isLoading: false })
    }
  },
  
  canGoToParent: () => {
    const { currentBoard, workspacePath } = get()
    if (!currentBoard || !workspacePath) return false
    const normalizedCurrent = normalizePath(currentBoard.path)
    const normalizedWorkspace = normalizePath(workspacePath)
    return normalizedCurrent !== normalizedWorkspace
  },
  
  updateCardPosition: (cardName, x, y, skipSave = false) => {
    set((state) => {
      if (!state.currentBoard) return state
      
      const cards = state.currentBoard.cards.map(card =>
        card.name === cardName ? { ...card, x, y } : card
      )
      
      const newBoard = { ...state.currentBoard, cards }
      
      // 拖拽过程中不写磁盘，只在释放时写入
      if (!skipSave) {
        saveBoardData(state.currentBoard.path, newBoard)
        pushHistory({
          cards: newBoard.cards,
          kanbans: newBoard.kanbans || [],
          links: newBoard.links || []
        })
      }
      
      return { currentBoard: newBoard }
    })
  },
  
  updateCardSize: (cardName, width, height) => {
    set((state) => {
      if (!state.currentBoard) return state
      
      const cards = state.currentBoard.cards.map(card =>
        card.name === cardName ? { ...card, width, height } : card
      )
      
      const newBoard = { ...state.currentBoard, cards }
      saveBoardData(state.currentBoard.path, newBoard)
      
      pushHistory({
        cards: newBoard.cards,
        kanbans: newBoard.kanbans || [],
        links: newBoard.links || []
      })
      
      return { currentBoard: newBoard }
    })
  },
  
  updateCardDisplayMode: (cardName, displayMode) => {
    set((state) => {
      if (!state.currentBoard) return state
      
      const cards = state.currentBoard.cards.map(card => {
        if (card.name !== cardName) return card
        if (displayMode === 'expanded') {
          const minHeight = DEFAULT_CARD_SIZE.expanded.height
          const minWidth = DEFAULT_CARD_SIZE.expanded.width
          return {
            ...card,
            displayMode,
            height: card.height < minHeight ? minHeight : card.height,
            width: card.width < minWidth ? minWidth : card.width,
          }
        }
        return { ...card, displayMode }
      })
      
      const newBoard = { ...state.currentBoard, cards }
      saveBoardData(state.currentBoard.path, newBoard)
      
      pushHistory({
        cards: newBoard.cards,
        kanbans: newBoard.kanbans || [],
        links: newBoard.links || []
      })
      
      return { currentBoard: newBoard }
    })
  },
  
  createLink: (fromCard, toCard, color, style, fromAnchor, toAnchor) => {
    set((state) => {
      if (!state.currentBoard) return state
      
      const newLink: CardLink = {
        id: `link-${Date.now()}`,
        fromCard,
        toCard,
        fromAnchor,
        toAnchor,
        color: color || '#3b82f6',
        style: style || 'solid',
      }
      
      const links = [...(state.currentBoard.links || []), newLink]
      const newBoard = { ...state.currentBoard, links }
      saveBoardData(state.currentBoard.path, newBoard)
      
      pushHistory({
        cards: newBoard.cards,
        kanbans: newBoard.kanbans || [],
        links: newBoard.links || []
      })
      
      return { currentBoard: newBoard }
    })
  },
  
  deleteLink: (linkId) => {
    set((state) => {
      if (!state.currentBoard) return state
      
      const links = (state.currentBoard.links || []).filter(link => link.id !== linkId)
      const newBoard = { ...state.currentBoard, links }
      saveBoardData(state.currentBoard.path, newBoard)
      
      pushHistory({
        cards: newBoard.cards,
        kanbans: newBoard.kanbans || [],
        links: newBoard.links || []
      })
      
      return { currentBoard: newBoard }
    })
  },
  
  /** 删除卡片及其关联连线和文件 */
  deleteCard: async (cardName, boardPath) => {
    const { currentBoard } = get()
    if (!currentBoard) return false
    
    try {
      // 确定目标白板路径
      const targetBoardPath = boardPath || currentBoard.path
      const isFromCurrentBoard = normalizePath(targetBoardPath) === normalizePath(currentBoard.path)
      
      // 查找卡片类型
      const targetBoard = isFromCurrentBoard ? currentBoard : await loadBoard(targetBoardPath)
      const cardToDelete = targetBoard.cards.find(c => c.name === cardName)
      const isKanbanCard = cardToDelete?.type === 'kanban'
      
      // 1. 删除物理文件/目录（看板卡片没有物理文件，跳过）
      if (!isKanbanCard) {
        const filePath = `${targetBoardPath}/${cardName}`
        const deleteResult = await deleteFile(filePath)
        if (!deleteResult) {
          console.error('删除文件/目录失败:', filePath)
          return false
        }
      }
      
      if (isFromCurrentBoard) {
        // 根白板：更新全局 store
        let cards = currentBoard.cards.filter(c => c.name !== cardName)
        const links = (currentBoard.links || []).filter(
          link => link.fromCard !== cardName && link.toCard !== cardName
        )
        // 看板卡片：同时删除对应的看板数据 + 释放该看板内卡片的 kanbanId
        // 非看板卡片：同步清理所有看板中对该卡片的引用
        let kanbans: typeof currentBoard.kanbans
        if (isKanbanCard) {
          kanbans = (currentBoard.kanbans || []).filter(k => k.id !== cardName)
          // 释放属于该看板的卡片（清除 kanbanId，让它们回到白板画布）
          cards = cards.map(c => c.kanbanId === cardName ? { ...c, kanbanId: undefined } : c)
        } else {
          kanbans = (currentBoard.kanbans || []).map(k => ({
            ...k,
            cardNames: k.cardNames.filter(name => name !== cardName),
          }))
        }
        const newBoard = { ...currentBoard, cards, links, kanbans }
        saveBoardData(currentBoard.path, newBoard)
        
        pushHistory({
          cards: newBoard.cards,
          kanbans: newBoard.kanbans || [],
          links: newBoard.links || []
        })
        
        set({ currentBoard: newBoard })
      } else {
        // 子白板：加载子白板数据，移除卡片后保存，再通知该子白板刷新
        const subBoard = await loadBoard(targetBoardPath)
        let cards = subBoard.cards.filter(c => c.name !== cardName)
        const links = (subBoard.links || []).filter(
          link => link.fromCard !== cardName && link.toCard !== cardName
        )
        // 看板卡片：同时删除对应的看板数据 + 释放该看板内卡片的 kanbanId
        // 非看板卡片：同步清理所有看板中对该卡片的引用
        let kanbans: typeof subBoard.kanbans
        if (isKanbanCard) {
          kanbans = (subBoard.kanbans || []).filter(k => k.id !== cardName)
          // 释放属于该看板的卡片（清除 kanbanId，让它们回到白板画布）
          cards = cards.map(c => c.kanbanId === cardName ? { ...c, kanbanId: undefined } : c)
        } else {
          kanbans = (subBoard.kanbans || []).map(k => ({
            ...k,
            cardNames: k.cardNames.filter(name => name !== cardName),
          }))
        }
        const newSubBoard = { ...subBoard, cards, links, kanbans }
        saveBoardData(targetBoardPath, newSubBoard)
        get().invalidateBoard(targetBoardPath)
      }
      
      // 3. 刷新工作区项目列表
      await get().refreshWorkspaceItems()
      
      return true
    } catch (error) {
      console.error('删除卡片失败:', error)
      return false
    }
  },
  
  /** 在工作区根目录下创建新白板 */
  createSubBoard: async (name?: string) => {
    const { workspacePath, workspaceItems } = get()
    if (!workspacePath) return false
    
    try {
      const boardName = name || generateDefaultBoardName(workspaceItems)
      const newPath = `${workspacePath}/${boardName}`
      const success = await createDirectory(newPath)
      
      if (success) {
        // 更新工作区项目列表
        const newItem: WorkspaceItem = { name: boardName, path: newPath, type: 'board' }
        set({ workspaceItems: [...workspaceItems, newItem] })
        await get().refreshBoard()
        return true
      }
      return false
    } catch (error) {
      console.error('创建子白板失败:', error)
      return false
    }
  },
  
  /** 在当前白板中创建新卡片 */
  createCard: async (type: 'text' | 'markdown' | 'image', name?: string, viewport?: { x: number; y: number; zoom: number }) => {
    const { currentBoard } = get()
    if (!currentBoard) return false
    
    try {
      const cardName = name || generateDefaultCardName(type, currentBoard.cards)
      const filePath = `${currentBoard.path}/${cardName}`
      
      // 创建文件内容
      let content = ''
      if (type === 'markdown') {
        content = `# ${cardName.replace(/\.(md|txt)$/, '')}\n\n`
      }
      
      const success = await writeFileContent(filePath, content)
      
      if (success) {
        // 根据视口中心智能计算新卡片位置
        const position = findEmptyPosition(currentBoard.cards, viewport)
        
        // 直接添加卡片到当前白板（避免重新加载整个白板）
        const newCard: CardLayout = {
          name: cardName,
          type,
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
        
        // 保存白板数据
        await saveBoardData(currentBoard.path, newBoard)
        
        // 更新状态
        set({ currentBoard: newBoard })
        
        pushHistory({
          cards: newBoard.cards,
          kanbans: newBoard.kanbans || [],
          links: newBoard.links || []
        })
        
        return true
      }
      return false
    } catch (error) {
      console.error('创建卡片失败:', error)
      return false
    }
  },
  
  /** 在当前白板中创建新看板 */
  createKanban: async (title?: string, viewport?: { x: number; y: number; zoom: number }) => {
    const { currentBoard } = get()
    if (!currentBoard) return false
    
    try {
      // 生成默认看板名称
      const existingKanbans = currentBoard.kanbans || []
      const baseTitle = '新建看板'
      let kanbanTitle = title || baseTitle
      
      if (!title) {
        const existingTitles = existingKanbans.map(k => k.title)
        if (existingTitles.includes(baseTitle)) {
          let index = 1
          while (existingTitles.includes(`${baseTitle} ${index}`)) {
            index++
          }
          kanbanTitle = `${baseTitle} ${index}`
        }
      }
      
      // 创建看板ID（也作为卡片名称，确保唯一性）
      const kanbanId = `kanban-${Date.now()}`
      
      // 创建新看板数据
      const newKanban: Kanban = {
        id: kanbanId,
        title: kanbanTitle,
        cardNames: [],
      }
      
      // 创建对应的看板卡片（使用看板ID作为卡片名称）
      const position = findEmptyPosition(currentBoard.cards, viewport)
      const newCard: CardLayout = {
        name: kanbanId,
        type: 'kanban',
        x: position.x,
        y: position.y,
        width: 400,
        height: 300,
        displayMode: 'expanded',
      }
      
      // 更新白板数据：添加看板数据和卡片
      const kanbans = [...existingKanbans, newKanban]
      const cards = [...currentBoard.cards, newCard]
      const newBoard = { ...currentBoard, kanbans, cards }
      saveBoardData(currentBoard.path, newBoard)
      
      pushHistory({
        cards: newBoard.cards,
        kanbans: newBoard.kanbans || [],
        links: newBoard.links || []
      })
      
      set({ currentBoard: newBoard })
      return true
    } catch (error) {
      console.error('创建看板失败:', error)
      return false
    }
  },
  
  /** 刷新当前白板 */
  refreshBoard: async () => {
    const { currentBoard } = get()
    if (!currentBoard) return
    
    set({ isLoading: true })
    try {
      const board = await loadBoard(currentBoard.path)
      set({ currentBoard: board, isLoading: false })
    } catch (error) {
      console.error('刷新白板失败:', error)
      set({ isLoading: false })
    }
  },
  
  /** 刷新工作区项目列表 */
  refreshWorkspaceItems: async () => {
    const { workspacePath } = get()
    if (!workspacePath) return
    
    try {
      const board = await loadBoard(workspacePath)
      // 从文件系统获取子目录列表（替代 board.children）
      const subDirs = await readSubDirectories(workspacePath)
      const items: WorkspaceItem[] = [
        ...subDirs.map(p => ({
          name: getFileName(p),
          path: p,
          type: 'board' as const
        })),
        ...(board.cards || [])
          .filter(c => c.type !== 'board' && c.type !== 'kanban')
          .map(c => ({
            name: c.name,
            path: `${workspacePath}/${c.name}`,
            type: 'file' as const,
            fileType: c.type as 'text' | 'markdown' | 'image'
          }))
      ]
      set({ workspaceItems: items })
    } catch (error) {
      console.error('刷新工作区项目列表失败:', error)
    }
  },
  
  undo: () => {
    const { currentBoard } = get()
    if (!currentBoard) return
    
    const historyState = undoHistory()
    if (historyState) {
      const newBoard = {
        ...currentBoard,
        cards: historyState.cards,
        kanbans: historyState.kanbans,
        links: historyState.links
      }
      saveBoardData(currentBoard.path, newBoard)
      set({ currentBoard: newBoard })
    }
  },
  
  redo: () => {
    const { currentBoard } = get()
    if (!currentBoard) return
    
    const historyState = redoHistory()
    if (historyState) {
      const newBoard = {
        ...currentBoard,
        cards: historyState.cards,
        kanbans: historyState.kanbans,
        links: historyState.links
      }
      saveBoardData(currentBoard.path, newBoard)
      set({ currentBoard: newBoard })
    }
  },
  
  canUndo: () => canUndo(),
  canRedo: () => canRedo(),
  
  /** 跨容器移动卡片 */
  moveCardToContainer: async (cardName, targetContainerPath, position, sourceBoardPath, targetKanban) => {
    const { currentBoard, workspacePath } = get()
    if (!workspacePath) return false
    
    try {
      // 确定源白板路径：优先使用传入的 sourceBoardPath，否则使用 currentBoard
      const effectiveSourcePath = sourceBoardPath || currentBoard?.path
      if (!effectiveSourcePath) return false
      
      // 加载源白板数据（支持子白板场景：源白板可能不是 currentBoard）
      const isFromCurrentBoard = currentBoard && normalizePath(effectiveSourcePath) === normalizePath(currentBoard.path)
      const sourceBoard = isFromCurrentBoard ? currentBoard : await loadBoard(effectiveSourcePath)
      if (!sourceBoard) return false
      
      // 查找要移动的卡片
      const card = sourceBoard.cards.find(c => c.name === cardName)
      if (!card) return false
      
      // 如果目标容器是源白板，只更新位置
      if (normalizePath(targetContainerPath) === normalizePath(sourceBoard.path)) {
        if (isFromCurrentBoard) {
          // 根白板：直接更新 store
          set((state) => {
            if (!state.currentBoard) return state
            
            const cards = state.currentBoard.cards.map(c =>
              c.name === cardName 
                ? { ...c, x: position.x, y: position.y, width: position.width, height: position.height }
                : c
            )
            
            const newBoard = { ...state.currentBoard, cards }
            saveBoardData(state.currentBoard.path, newBoard)
            
            pushHistory({
              cards: newBoard.cards,
              kanbans: newBoard.kanbans || [],
              links: newBoard.links || []
            })
            
            return { currentBoard: newBoard }
          })
        } else {
          // 子白板：更新 board.json 并通知该子白板刷新
          const cards = sourceBoard.cards.map(c =>
            c.name === cardName 
              ? { ...c, x: position.x, y: position.y, width: position.width, height: position.height }
              : c
          )
          const newBoard = { ...sourceBoard, cards }
          saveBoardData(sourceBoard.path, newBoard)
          get().invalidateBoard(sourceBoard.path)
        }
        return true
      }
      
      // 跨白板移动
      // 1. 移动实际文件到目标目录
      const sourceFilePath = `${sourceBoard.path}/${cardName}`
      const { moveFile } = await import('@/services')
      const fileMoved = await moveFile(sourceFilePath, targetContainerPath)
      if (!fileMoved) {
        console.error('移动文件失败:', sourceFilePath, '->', targetContainerPath)
        return false
      }
      
      // 2. 更新源白板（移除卡片）— 使用立即保存确保落盘
      const sourceCards = sourceBoard.cards.filter(c => c.name !== cardName)
      const sourceLinks = (sourceBoard.links || []).filter(
        link => link.fromCard !== cardName && link.toCard !== cardName
      )
      // 如果卡片在看板中，从看板的 cardNames 中移除
      const sourceKanbans = card.kanbanId
        ? (sourceBoard.kanbans || []).map(k => 
            k.id === card.kanbanId 
              ? { ...k, cardNames: k.cardNames.filter(name => name !== cardName) }
              : k
          )
        : sourceBoard.kanbans || []
      const newSourceBoard = { ...sourceBoard, cards: sourceCards, links: sourceLinks, kanbans: sourceKanbans }
      await saveBoardDataImmediate(sourceBoard.path, newSourceBoard)
      
      // 3. 获取目标白板并添加卡片
      // 如果目标是当前根白板，直接用内存中的最新数据，无需重新读盘
      const latestCurrentBoard = get().currentBoard
      const isTargetCurrentBoard = !!latestCurrentBoard
        && normalizePath(targetContainerPath) === normalizePath(latestCurrentBoard.path)
      // 注意：moveFile 已将文件移入目标目录，loadBoard 扫描文件系统时会包含该文件
      // 所以需要更新而非重复添加
      const targetBoard = isTargetCurrentBoard ? latestCurrentBoard : await loadBoard(targetContainerPath)
      const movedCard: CardLayout = {
        ...card,
        x: position.x,
        y: position.y,
        width: position.width,
        height: position.height,
        // 跨白板移动时清除 kanbanId（看板属于源白板，不跟随移动）
        kanbanId: undefined,
      }
      const existingIndex = targetBoard.cards.findIndex(c => c.name === cardName)
      const targetCards = existingIndex >= 0
        ? targetBoard.cards.map((c, i) => i === existingIndex ? movedCard : c)
        : [...targetBoard.cards, movedCard]
      let newTargetBoard = { ...targetBoard, cards: targetCards }

      // 如果目标是一个看板，直接把卡片归属写入目标白板数据，避免先落到画布再刷新一次
      if (targetKanban) {
        newTargetBoard = addCardToKanbanOnBoard(
          newTargetBoard,
          targetKanban.kanbanId,
          cardName,
          targetKanban.insertIndex
        ) ?? newTargetBoard
      }

      // 使用立即保存确保目标白板数据落盘
      await saveBoardDataImmediate(targetContainerPath, newTargetBoard)
      
      // 4. 更新状态：只通知真正发生变化的嵌入白板刷新
      const invalidatedPaths: string[] = []
      if (isFromCurrentBoard) {
        // 卡片从根白板移出：更新 currentBoard，只需刷新目标（嵌入）白板
        set({ currentBoard: newSourceBoard })
        pushHistory({
          cards: newSourceBoard.cards,
          kanbans: newSourceBoard.kanbans || [],
          links: newSourceBoard.links || []
        })
        invalidatedPaths.push(targetContainerPath)
      } else if (isTargetCurrentBoard) {
        // 卡片从子白板移入根白板：更新 currentBoard，只需刷新源（嵌入）白板
        set({ currentBoard: newTargetBoard })
        invalidatedPaths.push(effectiveSourcePath)
      } else {
        // 嵌入白板之间的移动：源和目标都需要刷新
        invalidatedPaths.push(effectiveSourcePath, targetContainerPath)
      }
      get().invalidateBoards(invalidatedPaths)
      
      // 5. 刷新工作区项目列表
      await get().refreshWorkspaceItems()
      
      return true
    } catch (error) {
      console.error('跨容器移动卡片失败:', error)
      return false
    }
  },
  
  /** 更新视口状态并持久化 */
  updateViewport: (viewport) => {
    set((state) => {
      if (!state.currentBoard) return state
      
      const newBoard = { ...state.currentBoard, viewport }
      saveBoardData(state.currentBoard.path, newBoard)
      
      return { currentBoard: newBoard }
    })
  },
  
  /** 批量删除卡片及其关联连线和文件 */
  deleteCards: async (cardNames) => {
    const { currentBoard } = get()
    if (!currentBoard) return false
    
    try {
      // 1. 批量删除物理文件/目录（看板卡片跳过文件删除）
      const kanbanNames = new Set(
        currentBoard.cards.filter(c => c.type === 'kanban' && cardNames.includes(c.name)).map(c => c.name)
      )
      for (const cardName of cardNames) {
        if (kanbanNames.has(cardName)) continue
        const filePath = `${currentBoard.path}/${cardName}`
        await deleteFile(filePath)
      }
      
      // 2. 从白板数据中移除所有卡片和关联连线
      const nameSet = new Set(cardNames)
      let cards = currentBoard.cards.filter(c => !nameSet.has(c.name))
      const links = (currentBoard.links || []).filter(
        link => !nameSet.has(link.fromCard) && !nameSet.has(link.toCard)
      )
      // 同步删除看板数据 & 清理看板中对已删除卡片的引用
      const kanbans = kanbanNames.size > 0
        ? (currentBoard.kanbans || [])
            .filter(k => !kanbanNames.has(k.id))
            .map(k => ({
              ...k,
              cardNames: k.cardNames.filter(name => !nameSet.has(name)),
            }))
        : (currentBoard.kanbans || []).map(k => ({
            ...k,
            cardNames: k.cardNames.filter(name => !nameSet.has(name)),
          }))
      // 释放属于被删除看板的卡片（清除 kanbanId，让它们回到白板画布）
      if (kanbanNames.size > 0) {
        cards = cards.map(c => kanbanNames.has(c.kanbanId || '') ? { ...c, kanbanId: undefined } : c)
      }
      const newBoard = { ...currentBoard, cards, links, kanbans }
      saveBoardData(currentBoard.path, newBoard)
      
      pushHistory({
        cards: newBoard.cards,
        kanbans: newBoard.kanbans || [],
        links: newBoard.links || []
      })
      
      set({ currentBoard: newBoard })
      
      // 3. 刷新工作区项目列表
      await get().refreshWorkspaceItems()
      
      console.log(`批量删除 ${cardNames.length} 个卡片`)
      return true
    } catch (error) {
      console.error('批量删除卡片失败:', error)
      return false
    }
  },
  
  /** 更新看板数据 */
  updateKanban: (kanbanId, updatedKanban) => {
    set((state) => {
      if (!state.currentBoard) return state
      
      const newBoard = updateKanbanOnBoard(state.currentBoard, kanbanId, updatedKanban)
      saveBoardData(state.currentBoard.path, newBoard)
      
      pushHistory({
        cards: newBoard.cards,
        kanbans: newBoard.kanbans || [],
        links: newBoard.links || []
      })
      
      return { currentBoard: newBoard }
    })
  },
  
  /** 将卡片加入看板（从白板画布消失，出现在看板内） */
  addCardToKanban: (kanbanId, cardName, insertIndex) => {
    set((state) => {
      if (!state.currentBoard) return state
      
      const newBoard = addCardToKanbanOnBoard(state.currentBoard, kanbanId, cardName, insertIndex)
      if (!newBoard) return state
      
      saveBoardData(state.currentBoard.path, newBoard)
      
      pushHistory({
        cards: newBoard.cards,
        kanbans: newBoard.kanbans || [],
        links: newBoard.links || []
      })
      
      return { currentBoard: newBoard }
    })
  },

  /**
   * 将卡片加入指定白板的看板。
   * 目标为当前根白板时直接更新 store；目标为嵌入子白板时读盘修改、写盘并通知该子白板刷新。
   */
  addCardToKanbanInBoard: async (boardPath, kanbanId, cardName, insertIndex) => {
    const targetPath = boardPath || get().currentBoard?.path
    if (!targetPath) return false

    try {
      const { currentBoard } = get()
      const isCurrentBoard = !!currentBoard && normalizePath(currentBoard.path) === normalizePath(targetPath)
      const targetBoard = isCurrentBoard ? currentBoard : await loadBoard(targetPath)
      const newBoard = addCardToKanbanOnBoard(targetBoard, kanbanId, cardName, insertIndex)
      if (!newBoard) return false

      if (isCurrentBoard) {
        await saveBoardData(targetBoard.path, newBoard)
        pushHistory({
          cards: newBoard.cards,
          kanbans: newBoard.kanbans || [],
          links: newBoard.links || []
        })
        set({ currentBoard: newBoard })
      } else {
        await saveBoardDataImmediate(targetPath, newBoard)
        get().invalidateBoard(targetPath)
      }

      return true
    } catch (error) {
      console.error('将卡片加入看板失败:', error)
      return false
    }
  },
  
  /** 将卡片从看板移出到白板（从看板消失，重新出现在白板画布上） */
  removeCardFromKanban: (kanbanId, cardName, dropPosition) => {
    set((state) => {
      if (!state.currentBoard) return state
      
      const newBoard = removeCardFromKanbanOnBoard(state.currentBoard, kanbanId, cardName, dropPosition)
      if (!newBoard) return state
      
      saveBoardData(state.currentBoard.path, newBoard)
      
      pushHistory({
        cards: newBoard.cards,
        kanbans: newBoard.kanbans || [],
        links: newBoard.links || []
      })
      
      return { currentBoard: newBoard }
    })
  },
  
  /**
   * 移除卡片记录（不删除物理文件），同时清理连线和看板引用。
   * 用于卡片文件已被移出白板目录（如拖到侧边栏）的场景，避免卡片以无文件幽灵形式回到画布。
   */
  removeCardRecord: async (cardName, boardPath) => {
    const { currentBoard } = get()
    const targetPath = boardPath || currentBoard?.path
    if (!targetPath) return false

    try {
      const isCurrentBoard = !!currentBoard && normalizePath(currentBoard.path) === normalizePath(targetPath)
      // 当前白板使用内存中的最新数据，其他（嵌入子）白板从磁盘加载
      const targetBoard = isCurrentBoard ? currentBoard : await loadBoard(targetPath)

      const cards = targetBoard.cards.filter(c => c.name !== cardName)
      const links = (targetBoard.links || []).filter(
        link => link.fromCard !== cardName && link.toCard !== cardName
      )
      const kanbans = (targetBoard.kanbans || []).map(k => ({
        ...k,
        cardNames: k.cardNames.filter(name => name !== cardName),
      }))

      const newBoard = { ...targetBoard, cards, links, kanbans }

      if (isCurrentBoard) {
        await saveBoardData(targetBoard.path, newBoard)
        pushHistory({
          cards: newBoard.cards,
          kanbans: newBoard.kanbans || [],
          links: newBoard.links || [],
        })
        set({ currentBoard: newBoard })
      } else {
        await saveBoardDataImmediate(targetPath, newBoard)
        // 通知该嵌入白板刷新
        get().invalidateBoard(targetPath)
      }

      return true
    } catch (error) {
      console.error('移除卡片记录失败:', error)
      return false
    }
  },
  
  /** 重命名卡片（文件 + 内存数据同步更新，无需 reload）；可指定嵌入子白板路径 */
  renameCard: async (cardName, newName, boardPath) => {
    const { currentBoard } = get()
    const targetPath = boardPath || currentBoard?.path
    if (!targetPath) return false

    // 名称相同，不需要操作
    if (cardName === newName) return true

    try {
      const isCurrentBoard = !!currentBoard && normalizePath(currentBoard.path) === normalizePath(targetPath)
      // 当前白板使用内存中的最新数据，嵌入子白板从磁盘读取
      const targetBoard = isCurrentBoard ? currentBoard : await loadBoard(targetPath)

      // 查找卡片
      const card = targetBoard.cards.find(c => c.name === cardName)
      if (!card) return false

      // 1. 重命名物理文件（看板卡片没有物理文件，跳过）
      if (card.type !== 'kanban') {
        const oldPath = `${targetBoard.path}/${cardName}`
        const newPath = `${targetBoard.path}/${newName}`
        const success = await renameFile(oldPath, newPath)
        if (!success) return false
      }

      // 2. 更新内存中的所有引用
      // 2a. 更新卡片名称
      const cards = targetBoard.cards.map(c =>
        c.name === cardName ? { ...c, name: newName } : c
      )

      // 2b. 更新看板引用（看板标题不变，只更新 cardNames）
      const kanbans = (targetBoard.kanbans || []).map(k => ({
        ...k,
        cardNames: (k.cardNames || []).map(name => name === cardName ? newName : name),
      }))

      // 2c. 更新连线引用
      const links = (targetBoard.links || []).map(link => ({
        ...link,
        fromCard: link.fromCard === cardName ? newName : link.fromCard,
        toCard: link.toCard === cardName ? newName : link.toCard,
      }))

      // 3. 保存并更新状态
      const newBoard = { ...targetBoard, cards, kanbans, links }

      if (isCurrentBoard) {
        await saveBoardData(targetBoard.path, newBoard)
        pushHistory({
          cards: newBoard.cards,
          kanbans: newBoard.kanbans || [],
          links: newBoard.links
        })
        set({ currentBoard: newBoard })
      } else {
        await saveBoardDataImmediate(targetPath, newBoard)
        // 通知该嵌入白板静默刷新
        get().invalidateBoard(targetPath)
      }

      // 4. 刷新工作区项目列表
      await get().refreshWorkspaceItems()

      return true
    } catch (error) {
      console.error('重命名卡片失败:', error)
      return false
    }
  },
}))