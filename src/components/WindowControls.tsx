import { useState, useEffect } from 'react'
import { windowMinimize, windowMaximize, windowIsMaximized, windowClose, isElectron } from '@/services/electronAPI'

/** 窗口控制组件 - 最小化、最大化/还原、关闭 */
export default function WindowControls() {
  const [isMaximized, setIsMaximized] = useState(false)

  // 初始化时检查窗口状态
  useEffect(() => {
    const checkMaximized = async () => {
      if (isElectron()) {
        const result = await windowIsMaximized()
        setIsMaximized(result.isMaximized ?? false)
      }
    }
    checkMaximized()
  }, [])

  // 最小化窗口
  const handleMinimize = async () => {
    await windowMinimize()
  }

  // 最大化/还原窗口
  const handleMaximize = async () => {
    await windowMaximize()
    const result = await windowIsMaximized()
    setIsMaximized(result.isMaximized ?? false)
  }

  // 关闭窗口
  const handleClose = async () => {
    await windowClose()
  }

  // 非 Electron 环境不显示
  if (!isElectron()) {
    return null
  }

  return (
    <div className="flex items-center -mr-2 app-no-drag">
      {/* 最小化按钮 */}
      <button
        onClick={handleMinimize}
        className="w-11 h-8 flex items-center justify-center hover:bg-cream-200 transition-colors"
        title="最小化"
      >
        <svg width="12" height="12" viewBox="0 0 12 12" fill="currentColor">
          <rect x="1" y="5.5" width="10" height="1" />
        </svg>
      </button>
      
      {/* 最大化/还原按钮 */}
      <button
        onClick={handleMaximize}
        className="w-11 h-8 flex items-center justify-center hover:bg-cream-200 transition-colors"
        title={isMaximized ? '还原' : '最大化'}
      >
        {isMaximized ? (
          // 还原图标（两个重叠的方块）
          <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1">
            <rect x="2.5" y="3.5" width="6" height="6" />
            <path d="M3.5 3.5V2.5h6v6h-1" />
          </svg>
        ) : (
          // 最大化图标（单个方块）
          <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1">
            <rect x="1.5" y="2.5" width="9" height="7" />
          </svg>
        )}
      </button>
      
      {/* 关闭按钮 */}
      <button
        onClick={handleClose}
        className="w-11 h-8 flex items-center justify-center hover:bg-red-600 hover:text-white transition-colors"
        title="关闭"
      >
        <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.2">
          <path d="M1 1l10 10M11 1L1 11" />
        </svg>
      </button>
    </div>
  )
}
