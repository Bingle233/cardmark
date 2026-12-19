/**
 * SettingsPage - 设置页面组件
 * 
 * 功能：
 * - 全屏模态框形式的设置页面
 * - 支持分组显示设置项
 * - 开关和下拉选择控件
 * - ESC 键关闭
 */

import { useEffect, useCallback, useState, useRef } from 'react'
import {
  useSettingsStore,
  useUIStore,
  FONT_OPTIONS,
  THEME_OPTIONS,
  HOVER_PREVIEW_TRIGGER_DELAY_MIN,
  HOVER_PREVIEW_TRIGGER_DELAY_MAX,
  HOVER_PREVIEW_CLOSE_DELAY_MIN,
  HOVER_PREVIEW_CLOSE_DELAY_MAX,
} from '@/stores'
import type { HoverPreviewPositionMode, BoardBackground, ThemeMode, FontFamily } from '@/stores'

/** 开关组件 */
function Toggle({ 
  value, 
  onChange, 
  label, 
  description 
}: { 
  value: boolean
  onChange: (value: boolean) => void
  label: string
  description?: string
}) {
  return (
    <div className="flex items-start justify-between py-3">
      <div className="flex-1 min-w-0 mr-4">
        <div className="text-sm font-medium text-cream-600">{label}</div>
        {description && (
          <div className="text-xs text-cream-400 mt-1">{description}</div>
        )}
      </div>
      <button
        onClick={() => onChange(!value)}
        className={`
          relative inline-flex h-6 w-11 flex-shrink-0 cursor-pointer rounded-full 
          border-2 border-transparent transition-colors duration-200 ease-in-out 
          focus:outline-none focus:ring-2 focus:ring-primary-500 focus:ring-offset-2
          ${value ? 'bg-primary-500' : 'bg-cream-300'}
        `}
        role="switch"
        aria-checked={value}
      >
        <span
          className={`
            pointer-events-none inline-block h-5 w-5 transform rounded-full 
            bg-cream-50 shadow ring-0 transition duration-200 ease-in-out
            ${value ? 'translate-x-5' : 'translate-x-0'}
          `}
        />
      </button>
    </div>
  )
}

/** 下拉选择组件 */
function Select({
  value,
  onChange,
  label,
  description,
  options,
}: {
  value: string
  onChange: (value: string) => void
  label: string
  description?: string
  options: { value: string; label: string }[]
}) {
  return (
    <div className="py-3">
      <div className="flex items-center justify-between mb-2">
        <div className="text-sm font-medium text-cream-600">{label}</div>
        <select
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="px-3 py-1.5 text-sm border border-ui-border rounded-lg
            focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent
            bg-cream-50 min-w-[140px]"
        >
          {options.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
      </div>
      {description && (
        <div className="text-xs text-cream-400">{description}</div>
      )}
    </div>
  )
}

/** 数值输入组件 —— 失焦或回车时提交，自动限制在 [min, max] 区间内 */
function NumberInput({
  value,
  onChange,
  label,
  description,
  min,
  max,
  step = 50,
  unit = 'ms',
}: {
  value: number
  onChange: (value: number) => void
  label: string
  description?: string
  min: number
  max: number
  step?: number
  unit?: string
}) {
  // 草稿值：允许用户输入过程中暂时为空或非法，提交时再校验
  const [draft, setDraft] = useState(String(value))
  // 标记 Esc 取消输入，避免随后的 blur 把取消的值又提交回去
  const cancelRef = useRef(false)

  // 外部值变化时同步草稿（例如持久化恢复、被其他设置修正）
  useEffect(() => {
    setDraft(String(value))
  }, [value])

  /** 提交草稿：非法值恢复原值，超范围值钳制到边界 */
  const commit = () => {
    const parsed = Number(draft)
    if (draft.trim() === '' || Number.isNaN(parsed)) {
      setDraft(String(value))
      return
    }
    const clamped = Math.round(Math.min(max, Math.max(min, parsed)))
    onChange(clamped)
    setDraft(String(clamped))
  }

  return (
    <div className="py-3">
      <div className="flex items-center justify-between gap-4">
        <div className="flex-1 min-w-0">
          <div className="text-sm font-medium text-cream-600">{label}</div>
          {description && (
            <div className="text-xs text-cream-400 mt-1">{description}</div>
          )}
        </div>
        <div className="flex items-center gap-1.5 flex-shrink-0">
          <input
            type="number"
            value={draft}
            min={min}
            max={max}
            step={step}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={() => {
              if (cancelRef.current) {
                cancelRef.current = false
                return
              }
              commit()
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                commit()
                e.currentTarget.blur()
              } else if (e.key === 'Escape') {
                cancelRef.current = true
                setDraft(String(value))
                e.stopPropagation()
                e.currentTarget.blur()
              }
            }}
            className="w-20 px-2 py-1.5 text-sm text-right border border-ui-border rounded-lg
              focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent
              bg-cream-50"
          />
          <span className="text-xs text-cream-400 w-6">{unit}</span>
        </div>
      </div>
    </div>
  )
}

/** 设置分组组件 */
function SettingGroup({ 
  title, 
  children 
}: { 
  title: string
  children: React.ReactNode
}) {
  return (
    <div className="bg-cream-50 rounded-lg border border-ui-border overflow-hidden">
      <div className="px-4 py-3 bg-cream-100 border-b border-ui-border">
        <h3 className="text-sm font-semibold text-cream-600">{title}</h3>
      </div>
      <div className="px-4 divide-y divide-cream-200">
        {children}
      </div>
    </div>
  )
}

/** 设置页面组件 */
export default function SettingsPage() {
  const settingsPageOpen = useUIStore((state) => state.settingsPageOpen)
  const setSettingsPageOpen = useUIStore((state) => state.setSettingsPageOpen)
  
  const {
    hoverPreviewEnabled,
    setHoverPreviewEnabled,
    hoverPreviewPositionMode,
    setHoverPreviewPositionMode,
    hoverPreviewTriggerDelay,
    setHoverPreviewTriggerDelay,
    hoverPreviewCloseDelay,
    setHoverPreviewCloseDelay,
    debugModeEnabled,
    setDebugModeEnabled,
    boardBackground,
    setBoardBackground,
    theme,
    setTheme,
    fontFamily,
    setFontFamily,
  } = useSettingsStore()
  
  // ESC 键关闭
  const handleKeyDown = useCallback((e: KeyboardEvent) => {
    if (e.key === 'Escape' && settingsPageOpen) {
      setSettingsPageOpen(false)
    }
  }, [settingsPageOpen, setSettingsPageOpen])
  
  useEffect(() => {
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [handleKeyDown])
  
  if (!settingsPageOpen) return null
  
  return (
    <div 
      className="fixed inset-0 z-[2000] flex items-center justify-center"
      onClick={() => setSettingsPageOpen(false)}
    >
      {/* 背景遮罩 */}
      <div className="absolute inset-0 bg-black/30" />
      
      {/* 设置面板 */}
      <div 
        className="relative w-full max-w-2xl max-h-[80vh] overflow-auto bg-cream-100 rounded-xl shadow-2xl m-4"
        onClick={(e) => e.stopPropagation()}
      >
        {/* 标题栏 */}
        <div className="sticky top-0 z-10 flex items-center justify-between px-6 py-4 bg-cream-50 border-b border-ui-border">
          <h2 className="text-lg font-semibold text-cream-600">设置</h2>
          <button
            onClick={() => setSettingsPageOpen(false)}
            className="p-1 text-cream-400 hover:text-cream-600 hover:bg-cream-200 rounded-lg transition-colors"
          >
            <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>
        
        {/* 设置内容 */}
        <div className="p-6 space-y-6">
          {/* 悬浮预览设置 */}
          <SettingGroup title="悬浮预览">
            <Toggle
              value={hoverPreviewEnabled}
              onChange={setHoverPreviewEnabled}
              label="启用悬浮预览窗口"
              description="鼠标悬停紧凑卡片时显示预览窗口"
            />
            <Select
              value={hoverPreviewPositionMode}
              onChange={(v) => setHoverPreviewPositionMode(v as HoverPreviewPositionMode)}
              label="定位模式"
              description={
                hoverPreviewPositionMode === 'follow-board'
                  ? '窗口跟随白板移动和缩放'
                  : '窗口相对于屏幕固定，便于编辑'
              }
              options={[
                { value: 'follow-board', label: '跟随白板' },
                { value: 'fixed-screen', label: '屏幕固定' },
              ]}
            />
            <NumberInput
              value={hoverPreviewTriggerDelay}
              onChange={setHoverPreviewTriggerDelay}
              label="触发延迟"
              description={`鼠标停留在紧凑卡片上多久后弹出预览（${HOVER_PREVIEW_TRIGGER_DELAY_MIN} ~ ${HOVER_PREVIEW_TRIGGER_DELAY_MAX} ms）`}
              min={HOVER_PREVIEW_TRIGGER_DELAY_MIN}
              max={HOVER_PREVIEW_TRIGGER_DELAY_MAX}
              step={50}
            />
            <NumberInput
              value={hoverPreviewCloseDelay}
              onChange={setHoverPreviewCloseDelay}
              label="失焦关闭延迟"
              description={`鼠标离开后多久自动关闭预览（${HOVER_PREVIEW_CLOSE_DELAY_MIN} ~ ${HOVER_PREVIEW_CLOSE_DELAY_MAX} ms）`}
              min={HOVER_PREVIEW_CLOSE_DELAY_MIN}
              max={HOVER_PREVIEW_CLOSE_DELAY_MAX}
              step={100}
            />
          </SettingGroup>
          
          {/* 白板外观设置 */}
          <SettingGroup title="白板外观">
            <Select
              value={boardBackground}
              onChange={(v) => setBoardBackground(v as BoardBackground)}
              label="背景样式"
              description={
                boardBackground === 'grid'
                  ? '网格线背景，方便对齐和定位'
                  : boardBackground === 'dot'
                  ? '点阵背景，更简洁的视觉参考'
                  : '纯色背景，极简风格'
              }
              options={[
                { value: 'grid', label: '网格背景' },
                { value: 'dot', label: '点阵背景' },
                { value: 'solid', label: '纯色背景' },
              ]}
            />
            <Select
              value={theme}
              onChange={(v) => setTheme(v as ThemeMode)}
              label="界面主题"
              description={
                theme === 'light'
                  ? '暖银，暖白为底银灰为阶，温润现代'
                  : theme === 'forest'
                  ? '薄雾森林，柔绿自然，沉静安宁'
                  : theme === 'bauhaus'
                  ? '包豪斯，三原色色块，无圆角粗边框'
                  : theme === 'pixel'
                  ? '像素工作台，8-bit复古，终端绿'
                  : theme === 'compact'
                  ? '紧凑贯通，无边界高密度，精准蓝'
                  : theme === 'ide'
                  ? '编程暗黑，语法高亮，沉浸编码'
                  : theme === 'sakura'
                  ? '元气草莓，蜜桃暖粉，草莓珊瑚，甜美元气'
                  : theme === 'graphite'
                  ? '石墨，纯粹灰阶，极简主义，信息至上'
                  : '青瓷，天青釉色，瓷白素雅，东方美学'
              }
              options={THEME_OPTIONS}
            />
            <Select
              value={fontFamily}
              onChange={(v) => setFontFamily(v as FontFamily)}
              label="界面字体"
              description={
                fontFamily === 'default'
                  ? '默认无衬线字体，现代清晰'
                  : fontFamily === 'serif'
                  ? '传统衬线字体，优雅古典'
                  : fontFamily === 'mono'
                  ? '等宽字体，适合代码阅读'
                  : fontFamily === 'rounded'
                  ? '圆润字体，柔和友好'
                  : fontFamily === 'wenkai'
                  ? '霞鹜文楷，开源楷体，适合诗词和正文阅读'
                  : fontFamily === 'cuheisong'
                  ? '方正粗黑宋，黑宋结合，中正硬朗（需本地安装）'
                  : fontFamily === 'huiwen'
                  ? '汇文明朝体，复古铅字印刷风格（需本地安装）'
                  : fontFamily === 'handwriting'
                  ? '手写风格，活泼自然'
                  : '无衬线字体，简洁易读'
              }
              options={FONT_OPTIONS.map(f => ({ value: f.value, label: f.label }))}
            />
          </SettingGroup>
          
          {/* 开发者选项 */}
          <SettingGroup title="开发者选项">
            <Toggle
              value={debugModeEnabled}
              onChange={setDebugModeEnabled}
              label="调试模式"
              description="显示调试面板和性能信息"
            />
          </SettingGroup>
        </div>
      </div>
    </div>
  )
}
