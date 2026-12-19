import { create } from 'zustand'

interface UIState {
  // 侧边栏
  isSidebarOpen: boolean
  toggleSidebar: () => void
  /** 侧边栏宽度（像素） */
  sidebarWidth: number
  /** 设置侧边栏宽度 */
  setSidebarWidth: (width: number) => void
  
  // 当前选中的卡片
  selectedCard: string | null
  setSelectedCard: (cardName: string | null) => void
  
  // 多选的卡片
  selectedCards: string[]
  toggleCardSelection: (cardName: string) => void
  clearCardSelection: () => void
  
  // 编辑状态
  editingCard: string | null
  setEditingCard: (cardName: string | null) => void
  
  // 视口状态
  viewport: {
    x: number
    y: number
    zoom: number
  }
  setViewport: (viewport: { x: number; y: number; zoom: number }) => void
  updateViewportPosition: (x: number, y: number) => void
  updateViewportZoom: (zoom: number) => void
  
  // 拖拽状态
  isDragging: boolean
  setDragging: (dragging: boolean) => void
  
  // 连线创建状态
  isCreatingLink: boolean
  linkStartCard: string | null
  /** 连线起始卡片所属白板路径（用于多白板并存时定位连线发起方） */
  linkStartBoardPath: string | null
  /** 连线起始锚点方向 */
  linkStartAnchor: 'top' | 'right' | 'bottom' | 'left' | null
  /** 连线拖拽中的鼠标位置（发起连线的白板逻辑坐标） */
  linkMousePos: { x: number; y: number } | null
  startCreatingLink: (cardName: string, direction?: 'top' | 'right' | 'bottom' | 'left' | null, boardPath?: string) => void
  updateLinkMousePos: (x: number, y: number) => void
  finishCreatingLink: () => void
  cancelCreatingLink: () => void
  
  // 悬浮预览状态（支持多窗口）
  hoverPreviews: Record<string, { position: { x: number; y: number }; pinned: boolean }>
  setHoverPreview: (cardName: string, position: { x: number; y: number }) => void
  removeHoverPreview: (cardName: string) => void
  toggleHoverPreviewPinned: (cardName: string) => void
  closeAllNonPinnedPreviews: () => void
  
  // 侧边栏拖拽状态
  sidebarDrag: {
    fileName: string
    fileType: 'text' | 'markdown' | 'image'
    filePath: string
    mouseX: number
    mouseY: number
    offsetX: number
    offsetY: number
    itemWidth: number
    itemHeight: number
  } | null
  startSidebarDrag: (info: { fileName: string; fileType: 'text' | 'markdown' | 'image'; filePath: string; mouseX: number; mouseY: number; offsetX: number; offsetY: number; itemWidth: number; itemHeight: number }) => void
  updateSidebarDragPos: (mouseX: number, mouseY: number) => void
  endSidebarDrag: () => void
  
  // 拖拽到侧边栏白板项的高亮状态（由 Board 侧的 useBoardDrag 写入）
  dragOverSidebarBoard: string | null
  setDragOverSidebarBoard: (path: string | null) => void
  
  // 拖拽到侧边栏根目录的高亮状态
  dragOverSidebarRoot: boolean
  setDragOverSidebarRoot: (isOver: boolean) => void
  
  // 看板高亮状态（跨容器拖拽时使用）
  targetKanbanId: string | null
  setTargetKanbanId: (kanbanId: string | null) => void
  kanbanInsertIndex: number | null
  setKanbanInsertIndex: (index: number | null) => void
  
  // 全屏编辑状态
  fullscreenCard: string | null
  fullscreenType: 'content' | 'container' | null
  openFullscreen: (cardName: string, type: 'content' | 'container') => void
  closeFullscreen: () => void
  /** 关闭动画进行中（此时遮罩仍挂载以拦截点击，防止误触主窗口控制按钮） */
  fullscreenClosing: boolean
  /** 关闭动画结束后真正卸载全屏 */
  finishCloseFullscreen: () => void
  
  // 设置页面状态
  settingsPageOpen: boolean
  setSettingsPageOpen: (open: boolean) => void
}

export const useUIStore = create<UIState>((set) => ({
  isSidebarOpen: true,
  toggleSidebar: () => set((state) => ({ isSidebarOpen: !state.isSidebarOpen })),
  sidebarWidth: 256,
  setSidebarWidth: (width) => set({ sidebarWidth: width }),
  
  selectedCard: null,
  setSelectedCard: (cardName) => set({ selectedCard: cardName }),
  
  selectedCards: [],
  toggleCardSelection: (cardName) => set((state) => {
    const isSelected = state.selectedCards.includes(cardName)
    return {
      selectedCards: isSelected
        ? state.selectedCards.filter(name => name !== cardName)
        : [...state.selectedCards, cardName]
    }
  }),
  clearCardSelection: () => set({ selectedCards: [] }),
  
  editingCard: null,
  setEditingCard: (cardName) => set({ editingCard: cardName }),
  
  viewport: { x: 0, y: 0, zoom: 1 },
  setViewport: (viewport) => set({ viewport }),
  updateViewportPosition: (x, y) => set((state) => ({
    viewport: { ...state.viewport, x, y }
  })),
  updateViewportZoom: (zoom) => set((state) => ({
    viewport: { ...state.viewport, zoom }
  })),
  
  isDragging: false,
  setDragging: (dragging) => set({ isDragging: dragging }),
  
  isCreatingLink: false,
  linkStartCard: null,
  linkStartBoardPath: null,
  linkStartAnchor: null,
  linkMousePos: null,
  startCreatingLink: (cardName, direction, boardPath) => set({
    isCreatingLink: true, 
    linkStartCard: cardName, 
    linkStartBoardPath: boardPath || null,
    linkStartAnchor: direction || null,
    linkMousePos: null,
  }),
  updateLinkMousePos: (x, y) => set({ linkMousePos: { x, y } }),
  finishCreatingLink: () => set({ isCreatingLink: false, linkStartCard: null, linkStartBoardPath: null, linkStartAnchor: null, linkMousePos: null }),
  cancelCreatingLink: () => set({ isCreatingLink: false, linkStartCard: null, linkStartBoardPath: null, linkStartAnchor: null, linkMousePos: null }),
  
  hoverPreviews: {},
  setHoverPreview: (cardName, position) => set((state) => ({
    hoverPreviews: {
      ...state.hoverPreviews,
      [cardName]: { position, pinned: false },
    }
  })),
  removeHoverPreview: (cardName) => set((state) => {
    const { [cardName]: _, ...rest } = state.hoverPreviews
    return { hoverPreviews: rest }
  }),
  toggleHoverPreviewPinned: (cardName) => set((state) => {
    if (!state.hoverPreviews[cardName]) return state
    return {
      hoverPreviews: {
        ...state.hoverPreviews,
        [cardName]: {
          ...state.hoverPreviews[cardName],
          pinned: !state.hoverPreviews[cardName].pinned
        }
      }
    }
  }),
  closeAllNonPinnedPreviews: () => set((state) => {
    const pinned: Record<string, { position: { x: number; y: number }; pinned: boolean }> = {}
    for (const [key, value] of Object.entries(state.hoverPreviews)) {
      if (value.pinned) {
        pinned[key] = value
      }
    }
    return { hoverPreviews: pinned }
  }),
  
  sidebarDrag: null,
  startSidebarDrag: (info) => set({ sidebarDrag: info }),
  updateSidebarDragPos: (mouseX, mouseY) => set((state) => ({
    sidebarDrag: state.sidebarDrag ? { ...state.sidebarDrag, mouseX, mouseY } : null
  })),
  endSidebarDrag: () => set({ sidebarDrag: null, dragOverSidebarBoard: null, dragOverSidebarRoot: false }),
  
  dragOverSidebarBoard: null,
  setDragOverSidebarBoard: (path) => set({ dragOverSidebarBoard: path }),
  
  dragOverSidebarRoot: false,
  setDragOverSidebarRoot: (isOver) => set({ dragOverSidebarRoot: isOver }),
  
  targetKanbanId: null,
  setTargetKanbanId: (kanbanId) => set({ targetKanbanId: kanbanId }),
  kanbanInsertIndex: null,
  setKanbanInsertIndex: (index) => set({ kanbanInsertIndex: index }),
  
  fullscreenCard: null,
  fullscreenType: null,
  fullscreenClosing: false,
  openFullscreen: (cardName, type) => set({ fullscreenCard: cardName, fullscreenType: type, fullscreenClosing: false }),
  closeFullscreen: () => set({ fullscreenClosing: true }),
  finishCloseFullscreen: () => set({ fullscreenCard: null, fullscreenType: null, fullscreenClosing: false }),
  
  settingsPageOpen: false,
  setSettingsPageOpen: (open) => set({ settingsPageOpen: open }),
}))
