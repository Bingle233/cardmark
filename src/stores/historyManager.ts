/**
 * 历史记录管理器
 * 用于支持撤销/重做功能
 */

interface HistoryState {
  cards: any[]
  kanbans: any[]
  links: any[]
}

interface HistoryManager {
  history: HistoryState[]
  currentIndex: number
  maxHistory: number
}

const historyManager: HistoryManager = {
  history: [],
  currentIndex: -1,
  maxHistory: 50,
}

/** 添加历史记录 */
export function pushHistory(state: HistoryState): void {
  // 如果当前不在历史记录的末尾，删除后面的记录
  if (historyManager.currentIndex < historyManager.history.length - 1) {
    historyManager.history = historyManager.history.slice(0, historyManager.currentIndex + 1)
  }
  
  // 添加新记录
  historyManager.history.push(state)
  
  // 限制历史记录数量
  if (historyManager.history.length > historyManager.maxHistory) {
    historyManager.history.shift()
  } else {
    historyManager.currentIndex++
  }
}

/** 撤销 */
export function undo(): HistoryState | null {
  if (!canUndo()) return null
  
  historyManager.currentIndex--
  return historyManager.history[historyManager.currentIndex]
}

/** 重做 */
export function redo(): HistoryState | null {
  if (!canRedo()) return null
  
  historyManager.currentIndex++
  return historyManager.history[historyManager.currentIndex]
}

/** 是否可以撤销 */
export function canUndo(): boolean {
  return historyManager.currentIndex > 0
}

/** 是否可以重做 */
export function canRedo(): boolean {
  return historyManager.currentIndex < historyManager.history.length - 1
}

/** 清空历史记录 */
export function clearHistory(): void {
  historyManager.history = []
  historyManager.currentIndex = -1
}
