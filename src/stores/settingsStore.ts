import { create } from 'zustand'
import { persist } from 'zustand/middleware'

/** 悬浮预览窗口定位模式 */
export type HoverPreviewPositionMode = 'follow-board' | 'fixed-screen'

/** 白板背景类型 */
export type BoardBackground = 'grid' | 'dot' | 'solid'

/** 主题模式（可自由扩展） */
export type ThemeMode = 'light' | 'forest' | 'bauhaus' | 'pixel' | 'compact' | 'ide' | 'sakura' | 'graphite' | 'celadon'

/** 字体类型 */
export type FontFamily = 
  | 'default'       // 默认无衬线字体
  | 'serif'         // 衬线字体
  | 'mono'          // 等宽字体
  | 'rounded'       // 圆润字体
  | 'wenkai'        // 霞鹜文楷（开源楷体）
  | 'cuheisong'     // 方正粗黑宋简体（需本地安装）
  | 'huiwen'        // 汇文明朝体（需本地安装）
  | 'handwriting'   // 手写字体
  | 'sans-serif'    // 无衬线字体

/** 可用字体列表 */
export const FONT_OPTIONS: { value: FontFamily; label: string; cssFont: string }[] = [
  { 
    value: 'default', 
    label: '默认字体', 
    cssFont: "Inter, system-ui, Avenir, Helvetica, Arial, sans-serif" 
  },
  { 
    value: 'serif', 
    label: '衬线字体', 
    cssFont: "Georgia, 'Noto Serif SC', 'Source Han Serif SC', 'SimSun', serif" 
  },
  { 
    value: 'mono', 
    label: '等宽字体', 
    cssFont: "'SF Mono', 'Fira Code', 'JetBrains Mono', 'Cascadia Code', Consolas, 'Courier New', monospace" 
  },
  { 
    value: 'rounded', 
    label: '圆润字体', 
    cssFont: "'Nunito', 'Quicksand', 'Varela Round', 'PingFang SC', 'Microsoft YaHei', sans-serif" 
  },
  { 
    value: 'wenkai', 
    label: '霞鹜文楷', 
    cssFont: "'LXGW WenKai Screen', 'LXGW WenKai', 'Klee One', 'STKaiti', serif" 
  },
  { 
    value: 'cuheisong', 
    label: '方正粗黑宋', 
    cssFont: "'FZCuHeiSongS-B-GB', '方正粗黑宋简体', 'SimSun', serif" 
  },
  { 
    value: 'huiwen', 
    label: '汇文明朝体', 
    cssFont: "'Huiwen-mincho', '汇文明朝体', 'STSong', 'SimSun', serif" 
  },
  { 
    value: 'handwriting', 
    label: '手写字体', 
    cssFont: "'Ma Shan Zheng', 'ZCOOL XiaoWei', 'Comic Sans MS', cursive" 
  },
  { 
    value: 'sans-serif', 
    label: '无衬线字体', 
    cssFont: "'Noto Sans SC', 'Source Han Sans SC', 'Helvetica Neue', Arial, sans-serif" 
  },
]

/** 可用主题列表（新增主题时在此添加即可） */
export const THEME_OPTIONS: { value: ThemeMode; label: string }[] = [
  { value: 'light', label: '暖银' },
  { value: 'forest', label: '薄雾森林' },
  { value: 'bauhaus', label: '包豪斯' },
  { value: 'pixel', label: '像素工作台' },
  { value: 'compact', label: '紧凑贯通' },
  { value: 'ide', label: '编程暗黑' },
  { value: 'sakura', label: '元气草莓' },
  { value: 'graphite', label: '石墨' },
  { value: 'celadon', label: '青瓷' },
]

interface SettingsState {
  /** 悬浮预览启用状态 */
  hoverPreviewEnabled: boolean
  /** 设置悬浮预览启用状态 */
  setHoverPreviewEnabled: (enabled: boolean) => void
  
  /** 悬浮预览定位模式 */
  hoverPreviewPositionMode: HoverPreviewPositionMode
  /** 设置悬浮预览定位模式 */
  setHoverPreviewPositionMode: (mode: HoverPreviewPositionMode) => void
  
  /** 调试模式启用状态 */
  debugModeEnabled: boolean
  /** 设置调试模式启用状态 */
  setDebugModeEnabled: (enabled: boolean) => void
  
  /** 白板背景类型 */
  boardBackground: BoardBackground
  /** 设置白板背景类型 */
  setBoardBackground: (bg: BoardBackground) => void

  /** 主题模式 */
  theme: ThemeMode
  /** 设置主题模式 */
  setTheme: (theme: ThemeMode) => void

  /** 字体类型 */
  fontFamily: FontFamily
  /** 设置字体类型 */
  setFontFamily: (font: FontFamily) => void
}

/** 用户设置 Store（持久化到 localStorage） */
export const useSettingsStore = create<SettingsState>()(
  persist(
    (set) => ({
      hoverPreviewEnabled: true,
      setHoverPreviewEnabled: (enabled) => set({ hoverPreviewEnabled: enabled }),
      
      hoverPreviewPositionMode: 'follow-board',
      setHoverPreviewPositionMode: (mode) => set({ hoverPreviewPositionMode: mode }),
      
      debugModeEnabled: false,
      setDebugModeEnabled: (enabled) => set({ debugModeEnabled: enabled }),
      
      boardBackground: 'grid',
      setBoardBackground: (bg) => set({ boardBackground: bg }),

      theme: 'light',
      setTheme: (theme) => set({ theme }),

      fontFamily: 'default',
      setFontFamily: (font) => set({ fontFamily: font }),
    }),
    {
      name: 'cardmark-settings',
    }
  )
)
