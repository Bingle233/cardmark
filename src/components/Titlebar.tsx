import WindowControls from '@/components/WindowControls'
import { useUIStore } from '@/stores'
import { WindowStackIcon } from '@/utils/icons'

/** 设置图标 — 齿轮样式 */
function SettingsIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1.08-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1.08 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z" />
    </svg>
  )
}

/** 标题栏组件 - 包含商标名、设置按钮和窗口控制按钮 */
export default function Titlebar() {
  const setSettingsPageOpen = useUIStore((s) => s.setSettingsPageOpen)

  return (
    <div className="h-8 bg-cream-100 border-b border-ui-border flex items-center justify-between shrink-0 app-drag" style={{ borderBottomWidth: 'var(--border-width-middle)' }}>
      {/* 商标名 */}
      <div className="ml-3 flex items-center gap-1.5 select-none app-no-drag">
        <WindowStackIcon className="w-4 h-4" style={{ color: 'var(--primary-500)' }} />
        <span
          className="font-black"
          style={{
            fontFamily: "'Noto Serif SC', 'LXGW WenKai', serif",
            fontSize: '0.9375rem',
            color: 'var(--primary-500)',
            letterSpacing: '0.12em',
            lineHeight: '2rem',
          }}
        >
          卡域
        </span>
      </div>

      <div className="flex items-center">
        {/* 设置按钮 */}
        <button
          onClick={() => setSettingsPageOpen(true)}
          className="w-8 h-8 flex items-center justify-center hover:bg-cream-200 transition-colors app-no-drag"
          title="设置 (Ctrl+,)"
        >
          <SettingsIcon className="w-3.5 h-3.5 text-cream-400" />
        </button>
        {/* 窗口控制按钮 */}
        <WindowControls />
      </div>
    </div>
  )
}
