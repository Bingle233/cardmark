/**
 * Board 类型定义
 * 
 * 白板是卡片的容器，每个白板对应一个文件夹
 */

import { CardLayout } from './card'
import { Kanban } from './kanban'
import { CardLink } from './link'

// 重新导出 card 类型
export * from './card'

/** 白板数据 */
export interface Board {
  /** 白板 ID */
  id: string
  /** 白板名称 */
  name: string
  /** 文件夹路径（层级关系由路径字符串决定，无需单独记录 parentId） */
  path: string
  /** 卡片列表 */
  cards: CardLayout[]
  /** 看板列表 */
  kanbans: Kanban[]
  /** 卡片连线 */
  links?: CardLink[]
  /** 视口状态（持久化） */
  viewport: { x: number; y: number; zoom: number }
}

/** 白板 JSON 文件格式 */
export interface BoardJson {
  /** 卡片列表 */
  cards: CardLayout[]
  /** 看板列表 */
  kanbans?: Kanban[]
  /** 卡片连线 */
  links?: CardLink[]
  /** 视口状态（持久化） */
  viewport?: { x: number; y: number; zoom: number }
}

/** 创建默认白板 */
export function createDefaultBoard(
  id: string,
  name: string,
  path: string,
): Board {
  return {
    id,
    name,
    path,
    cards: [],
    kanbans: [],
    links: [],
    viewport: { x: 0, y: 0, zoom: 1 },
  }
}
