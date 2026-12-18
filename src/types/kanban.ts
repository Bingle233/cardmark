/** 看板数据 */
export interface Kanban {
  id: string
  title: string
  /** 看板中的卡片名称列表（有序，支持拖拽排序） */
  cardNames: string[]
}
