/**
 * cardHelpers - 卡片辅助函数
 * 
 * 功能：
 * - 获取卡片图标
 * - 获取卡片类型
 * - 类型判断函数
 * - 创建默认卡片布局
 */

import { CardLayout, CardType, CardContentType, CardContainerType, CARD_ICONS, DEFAULT_CARD_SIZE, MIN_CARD_SIZE, MAX_CARD_SIZE } from '@/types'

// 重新导出常量，方便使用
export { DEFAULT_CARD_SIZE, MIN_CARD_SIZE, MAX_CARD_SIZE }

/** 获取卡片图标 */
export function getCardIcon(type: CardType): string {
  return CARD_ICONS[type] || '📄'
}

/** 根据文件扩展名获取图标 */
export function getFileIcon(fileName: string): string {
  const ext = fileName.split('.').pop()?.toLowerCase() || ''
  
  // 文档类型
  if (['md', 'txt', 'markdown'].includes(ext)) return '📝'
  if (['doc', 'docx'].includes(ext)) return '📄'
  if (['pdf'].includes(ext)) return '📕'
  
  // 图片类型
  if (['png', 'jpg', 'jpeg', 'gif', 'svg', 'webp'].includes(ext)) return '🖼️'
  
  // 代码类型
  if (['js', 'ts', 'jsx', 'tsx'].includes(ext)) return '📜'
  if (['py'].includes(ext)) return '🐍'
  if (['json'].includes(ext)) return '📋'
  
  // 文件夹
  if (!ext) return '📁'
  
  return '📄'
}

/** 获取卡片类型 */
export function getCardType(card: CardLayout): CardType {
  return card.type || 'text'
}

/** 判断是否是笔记卡片 */
export function isNoteCard(card: CardLayout): boolean {
  return card.type === 'text' || card.type === 'markdown'
}

/** 判断是否是图片卡片 */
export function isImageCard(card: CardLayout): boolean {
  return card.type === 'image'
}

/** 判断是否是文件夹 */
export function isFolder(_card: CardLayout): boolean {
  // 在新项目中，文件夹通过是否有子节点判断
  return false // 需要根据实际数据结构调整
}

/** 格式化卡片尺寸显示 */
export function formatCardSize(width: number, height: number): string {
  return `${Math.round(width)} × ${Math.round(height)}`
}

/** 格式化坐标显示 */
export function formatPosition(x: number, y: number): string {
  return `(${Math.round(x)}, ${Math.round(y)})`
}

/** 获取卡片显示名称 */
export function getCardDisplayName(card: CardLayout): string {
  // 移除文件扩展名
  const name = card.name
  const lastDot = name.lastIndexOf('.')
  if (lastDot > 0) {
    return name.substring(0, lastDot)
  }
  return name
}

/** 判断是否为内容类型卡片 */
export function isContentCard(type: CardType): type is CardContentType {
  return type === 'text' || type === 'markdown' || type === 'image'
}

/** 判断是否为容器类型卡片 */
export function isContainerCard(type: CardType): type is CardContainerType {
  return type === 'board'
}

/** 创建默认卡片布局 */
export function createDefaultCardLayout(
  name: string,
  type: CardType,
  options?: Partial<CardLayout>
): CardLayout {
  const displayMode = options?.displayMode || 'compact'
  const defaultSize = DEFAULT_CARD_SIZE[displayMode]
  
  return {
    name,
    type,
    x: options?.x ?? 100,
    y: options?.y ?? 100,
    width: options?.width ?? defaultSize.width,
    height: options?.height ?? defaultSize.height,
    displayMode,
    annotation: options?.annotation,
    metadata: options?.metadata,
  }
}
