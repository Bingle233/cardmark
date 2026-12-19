export { useBoardStore } from './boardStore'
export { useUIStore } from './uiStore'
export { useSettingsStore } from './settingsStore'
export type { HoverPreviewPositionMode, BoardBackground, ThemeMode, FontFamily } from './settingsStore'
export {
  THEME_OPTIONS,
  FONT_OPTIONS,
  HOVER_PREVIEW_TRIGGER_DELAY_DEFAULT,
  HOVER_PREVIEW_TRIGGER_DELAY_MIN,
  HOVER_PREVIEW_TRIGGER_DELAY_MAX,
  HOVER_PREVIEW_CLOSE_DELAY_DEFAULT,
  HOVER_PREVIEW_CLOSE_DELAY_MIN,
  HOVER_PREVIEW_CLOSE_DELAY_MAX,
} from './settingsStore'

// 历史记录管理器（撤销/重做）
export {
  pushHistory,
  undo,
  redo,
  canUndo,
  canRedo,
  clearHistory,
} from './historyManager'
