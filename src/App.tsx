import { useEffect } from 'react'
import Sidebar from '@/components/Sidebar'
import BoardContainer from '@/components/Board'
import Titlebar from '@/components/Titlebar'
import FullscreenEditor from '@/components/FullscreenEditor'
import { SettingsPage } from '@/components/Settings'
import { useBoardStore, useUIStore, useSettingsStore, FONT_OPTIONS } from '@/stores'
import { isElectron } from '@/services'

export default function App() {
  const { undo, redo } = useBoardStore()
  const setSettingsPageOpen = useUIStore((state) => state.setSettingsPageOpen)
  const theme = useSettingsStore((state) => state.theme)
  const fontFamily = useSettingsStore((state) => state.fontFamily)

  /** 根据主题设置 data-theme 属性，触发 CSS 变量切换 */
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme)
  }, [theme])

  /** 根据字体设置更新 CSS 变量 */
  useEffect(() => {
    const currentFont = FONT_OPTIONS.find(f => f.value === fontFamily)
    if (currentFont) {
      document.documentElement.style.setProperty('--font-family', currentFont.cssFont)
    }
  }, [fontFamily])
  
  /** 判断焦点是否在可编辑元素内（编辑器内部撤销重做由浏览器/编辑器自行处理） */
  const isEditingElement = (el: Element | null): boolean => {
    if (!el) return false
    // 向上遍历 DOM 树：ProseMirror/Milkdown 的 e.target 可能是深层子元素 (<p>/<span>)
    let current: Element | null = el
    while (current) {
      const tag = current.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA') return true
      if ((current as HTMLElement).isContentEditable) return true
      current = current.parentElement
    }
    return false
  }
  
  /** 全局键盘事件监听 - 撤销/重做/设置 */
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as Element | null
      const inEditor = isEditingElement(target)
      
      // 撤销 Ctrl+Z（焦点在编辑器内时跳过，让浏览器/ProseMirror 自行处理）
      if ((e.ctrlKey || e.metaKey) && e.key === 'z' && !e.shiftKey) {
        if (inEditor) return
        e.preventDefault()
        undo()
      }
      
      // 重做 Ctrl+Y 或 Ctrl+Shift+Z（焦点在编辑器内时跳过）
      if ((e.ctrlKey || e.metaKey) && (e.key === 'y' || (e.key === 'z' && e.shiftKey))) {
        if (inEditor) return
        e.preventDefault()
        redo()
      }
      
      // 设置 Ctrl+,
      if ((e.ctrlKey || e.metaKey) && e.key === ',') {
        e.preventDefault()
        setSettingsPageOpen(true)
      }
    }
    
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [undo, redo, setSettingsPageOpen])
  
  // 如果不在 Electron 环境中，显示提示
  if (!isElectron()) {
    return (
      <div className="w-full h-full flex items-center justify-center bg-gray-100">
        <div className="text-center">
          <h1 className="text-2xl font-bold text-gray-800 mb-4">CardMark V2</h1>
          <p className="text-gray-600 mb-4">请在 Electron 环境中运行此应用</p>
          <p className="text-sm text-gray-500">运行命令: npm run electron:dev</p>
        </div>
      </div>
    )
  }
  
  return (
    <div className="w-full h-full flex flex-col overflow-hidden bg-cream-100 border border-ui-border" style={{ borderWidth: 'var(--border-width-outer)' }}>
      {/* 标题栏 - 只包含窗口控制 */}
      <Titlebar />
      
      {/* 主内容区域 */}
      <div className="flex-1 flex overflow-hidden relative">
        <Sidebar />
        <BoardContainer />
      </div>
      
      {/* 全屏编辑器 */}
      <FullscreenEditor />
      
      {/* 设置页面 */}
      <SettingsPage />
    </div>
  )
}
