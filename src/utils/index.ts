// 位置计算工具
export { findEmptyPosition, isOverlapping, screenToBoard, boardToScreen } from './position'

// 碰撞检测工具
export { isPointInCard, isCardInViewport, getVisibleCards, isCardsColliding } from './collision'

// 路径处理工具
export { 
  normalizePath, 
  getFileName, 
  getDirectoryName, 
  getFileExtension, 
  removeFileExtension, 
  joinPath,
  querySelectorByContainerId,
} from './pathHelpers'

// 拖拽计算工具
export {
  isPointInRect,
  hasMouseMoved,
  calculateGhostSize,
  calculateGhostPosition,
  calculateCrossContainerDropPosition,
  findContainerAtPosition,
  getViewportFromDOM,
  getViewportFromElement,
  calculateDropIndicator,
  calculateAccumulatedScale,
  calculateAccumulatedScaleFromDOM,
  calculateAccumulatedScaleFromElement,
  canNestInContainer,
  findTargetContainer,
  findKanbanAtPosition,
  findSidebarBoardItem,
  calculateKanbanInsertIndex,
  getRootContainerFromDOM,
  getRootContainerFromElement,
} from './dragUtils'

export type { TargetContainerResult, AllTargetsResult } from './dragUtils'

export { findAllTargetsAtPosition } from './dragUtils'

// 看板数据操作
export { updateKanbanOnBoard, addCardToKanbanOnBoard, removeCardFromKanbanOnBoard } from './boardKanban'

// 卡片辅助函数
export {
  getCardIcon,
  getFileIcon,
  getCardType,
  isNoteCard,
  isImageCard,
  isFolder,
  isContentCard,
  isContainerCard,
  formatCardSize,
  formatPosition,
  getCardDisplayName,
  createDefaultCardLayout,
  DEFAULT_CARD_SIZE,
  MIN_CARD_SIZE,
  MAX_CARD_SIZE,
} from './cardHelpers'

// 图标组件
export {
  TextFileIcon,
  MarkdownIcon,
  ImageIcon,
  BoardIcon,
  KanbanIcon,
  ArrowRightIcon,
  ExpandIcon,
  CollapseIcon,
  FullscreenIcon,
  ExitFullscreenIcon,
  CloseIcon,
  LinkIcon,
  TrashIcon,
  PinIcon,
  CopyIcon,
  EditIcon,
  UnlinkIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  ChevronDownIcon,
  PlusIcon,
  MinusIcon,
  FolderIcon,
  FileIcon,
  MoreIcon,
  GripIcon,
  ZoomInIcon,
  ZoomOutIcon,
  ResetIcon,
  LayoutColumnFillIcon,
  WindowStackIcon,
  TYPE_COLORS,
  getTypeIcon,
  getTypeColor,
} from './icons'

// 右键拖动检测
export {
  RIGHT_DRAG_THRESHOLD,
  wasRightDragging,
  setRightDragFlag,
  clearRightDragFlag,
} from './rightDragDetection'
