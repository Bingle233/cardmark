/**
 * CardMark - 卡片类型定义
 * 
 * 核心概念：
 * - 卡片是独立的数据结构
 * - 两种显示模式：紧凑（只显示标题栏）、展开（标题栏+内容区）
 * - 内容类型：text、markdown、image、board
 */

/** 卡片内容类型 */
export type CardContentType = 'text' | 'markdown' | 'image' | 'kanban'

/** 卡片容器类型（子白板） */
export type CardContainerType = 'board'

/** 卡片类型（内容类型或容器类型） */
export type CardType = CardContentType | CardContainerType

/** 显示模式 */
export type DisplayMode = 'compact' | 'expanded'

/** 文件类型 */
export type FileType = CardType

/** 文件信息 */
export interface FileInfo {
  name: string
  type: FileType
  path: string
}

/** 卡片标注信息 */
export interface CardAnnotation {
  /** 显示标签 */
  label: string
  /** 颜色标记 */
  color?: string
  /** 标签列表 */
  tags?: string[]
}

/** 卡片元数据 */
export interface CardMetadata {
  /** 创建时间 */
  createdAt: number
  /** 更新时间 */
  updatedAt: number
}

/** 卡片布局数据 */
export interface CardLayout {
  /** 文件名（作为唯一标识） */
  name: string
  /** 卡片类型 */
  type: CardType
  /** X 坐标 */
  x: number
  /** Y 坐标 */
  y: number
  /** 宽度 */
  width: number
  /** 高度 */
  height: number
  /** 显示模式 */
  displayMode: DisplayMode
  /** 标注信息（可选） */
  annotation?: CardAnnotation
  /** 元数据（可选） */
  metadata?: CardMetadata
  /** 所属看板ID（卡片在看板内时设置，拖回白板时清除） */
  kanbanId?: string
}

/** 视口状态 */
export interface Viewport {
  x: number
  y: number
  zoom: number
}

/** 默认卡片尺寸 */
export const DEFAULT_CARD_SIZE = {
  compact: { width: 200, height: 36 },
  expanded: { width: 300, height: 360 },
}

/** 最小卡片尺寸 */
export const MIN_CARD_SIZE = {
  width: 100,
  height: 36,
}

/** 最大卡片尺寸 */
export const MAX_CARD_SIZE = {
  width: 2000,
  height: 1500,
}

/** 紧凑模式高度（等于标题栏高度） */
export const COMPACT_HEIGHT = 36

/** 标题栏高度 */
export const HEADER_HEIGHT = 36

/** 最小卡片宽度（调整大小时使用） */
export const MIN_CARD_WIDTH = 150

/** 最小卡片高度（调整大小时使用） */
export const MIN_CARD_HEIGHT = 100

/** 卡片图标映射 */
export const CARD_ICONS: Record<CardType, string> = {
  text: '📄',
  markdown: '📝',
  image: '🖼️',
  kanban: '📊',
  board: '📋',
}

/** 卡片类型颜色角标映射（与主题 type 色保持一致） */
export const CARD_TYPE_COLORS: Record<CardType, string> = {
  text: '#8CB369',
  markdown: '#6B9BD0',
  image: '#B888D4',
  board: '#E8A87C',
  kanban: '#6BC4C4',
}
