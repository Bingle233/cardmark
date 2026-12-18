export { useBoardStore } from './boardStore'
export { useUIStore } from './uiStore'
export { useSettingsStore } from './settingsStore'
export type { HoverPreviewPositionMode, BoardBackground, ThemeMode, FontFamily } from './settingsStore'
export { THEME_OPTIONS, FONT_OPTIONS } from './settingsStore'

// 历史记录管理器（撤销/重做）
export {
  pushHistory,
  undo,
  redo,
  canUndo,
  canRedo,
  clearHistory,
} from './historyManager'
