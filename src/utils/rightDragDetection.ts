/**
 * 右键拖动检测（全局标记）
 * 
 * 用于区分右键单击（弹菜单）和右键拖动（平移白板，不弹菜单）。
 * 模块级变量，所有白板实例共享，卡片组件通过 getter 检查。
 */

/** 右键拖动距离阈值（像素） */
export const RIGHT_DRAG_THRESHOLD = 5

let _wasRightDragging = false

/** 检查是否刚发生了右键拖动 */
export const wasRightDragging = () => _wasRightDragging

/** 标记发生了右键拖动 */
export const setRightDragFlag = () => { _wasRightDragging = true }

/** 清除右键拖动标记（在 contextmenu 处理后调用） */
export const clearRightDragFlag = () => { _wasRightDragging = false }
