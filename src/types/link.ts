/** 卡片连线类型定义 */

/** 连线样式 */
export type LinkStyle = 'solid' | 'dashed'

/** 锚点方向类型 */
export type AnchorDirection = 'top' | 'right' | 'bottom' | 'left'

/** 卡片连线接口 */
export interface CardLink {
  id: string
  fromCard: string
  toCard: string
  /** 起点锚点方向 */
  fromAnchor?: AnchorDirection
  /** 终点锚点方向 */
  toAnchor?: AnchorDirection
  color?: string
  style?: LinkStyle
}
