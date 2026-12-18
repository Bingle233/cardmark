/**
 * Electron API 服务层
 * 
 * 封装 Electron IPC 通信，提供给渲染进程使用
 */

// 声明 window.electronAPI 类型
declare global {
  interface Window {
    electronAPI?: {
      selectFolder: () => Promise<string | null>
      readDirectory: (dirPath: string) => Promise<{ files: FileInfo[]; directories: string[] }>
      readFile: (filePath: string) => Promise<string>
      writeFile: (filePath: string, content: string) => Promise<boolean>
      deleteFile: (filePath: string) => Promise<boolean>
      moveFile: (sourcePath: string, targetDir: string) => Promise<boolean>
      renameFile: (oldPath: string, newPath: string) => Promise<boolean>
      createDirectory: (dirPath: string) => Promise<boolean>
      readJson: (filePath: string) => Promise<unknown>
      writeJson: (filePath: string, data: unknown) => Promise<boolean>
      // 窗口控制
      windowMinimize: () => Promise<boolean>
      windowMaximize: () => Promise<boolean>
      windowIsMaximized: () => Promise<{ isMaximized: boolean }>
      windowClose: () => Promise<boolean>
      // 文本文件操作
      readTextFile: (filePath: string) => Promise<{ success: boolean; content?: string; error?: string }>
      writeTextFile: (filePath: string, content: string) => Promise<{ success: boolean; error?: string }>
      // 二进制文件操作（图片等）
      readBinaryFile: (filePath: string) => Promise<{ success: boolean; data?: string; error?: string }>
      writeBinaryFile: (filePath: string, dataUrl: string) => Promise<{ success: boolean; error?: string }>
      // 对话框
      openDialog: (options: {
        title?: string
        filters?: { name: string; extensions: string[] }[]
        properties?: ('openFile' | 'openDirectory' | 'multiSelections')[]
      }) => Promise<{ canceled: boolean; filePaths?: string[]; error?: string }>
    }
  }
}

interface FileInfo {
  name: string
  type: string
  path: string
}

/** 检查是否在 Electron 环境中 */
export function isElectron(): boolean {
  return typeof window !== 'undefined' && 
         !!window.electronAPI && 
         typeof window.electronAPI.selectFolder === 'function'
}

/** 选择文件夹 */
export async function selectFolder(): Promise<string | null> {
  if (!isElectron()) {
    console.warn('不在 Electron 环境中或 API 未正确加载')
    return null
  }
  return window.electronAPI!.selectFolder()
}

/** 读取目录内容 */
export async function readDirectory(dirPath: string): Promise<{ files: FileInfo[]; directories: string[] }> {
  if (!isElectron()) {
    return { files: [], directories: [] }
  }
  return window.electronAPI!.readDirectory(dirPath)
}

/** 读取文件内容 */
export async function readFile(filePath: string): Promise<string> {
  if (!isElectron()) {
    return ''
  }
  return window.electronAPI!.readFile(filePath)
}

/** 写入文件 */
export async function writeFile(filePath: string, content: string): Promise<boolean> {
  if (!isElectron()) {
    return false
  }
  return window.electronAPI!.writeFile(filePath, content)
}

/** 删除文件 */
export async function deleteFile(filePath: string): Promise<boolean> {
  if (!isElectron()) {
    return false
  }
  return window.electronAPI!.deleteFile(filePath)
}

/** 移动文件 */
export async function moveFile(sourcePath: string, targetDir: string): Promise<boolean> {
  if (!isElectron()) {
    return false
  }
  return window.electronAPI!.moveFile(sourcePath, targetDir)
}

/** 重命名文件 */
export async function renameFile(oldPath: string, newPath: string): Promise<boolean> {
  if (!isElectron()) {
    return false
  }
  return window.electronAPI!.renameFile(oldPath, newPath)
}

/** 创建目录 */
export async function createDirectory(dirPath: string): Promise<boolean> {
  if (!isElectron()) {
    return false
  }
  return window.electronAPI!.createDirectory(dirPath)
}

/** 读取 JSON 文件 */
export async function readJson<T>(filePath: string): Promise<T | null> {
  if (!isElectron()) {
    return null
  }
  return window.electronAPI!.readJson(filePath) as Promise<T | null>
}

/** 写入 JSON 文件 */
export async function writeJson(filePath: string, data: unknown): Promise<boolean> {
  if (!isElectron()) {
    return false
  }
  return window.electronAPI!.writeJson(filePath, data)
}

/** 窗口最小化 */
export async function windowMinimize(): Promise<boolean> {
  if (!isElectron()) {
    return false
  }
  return window.electronAPI!.windowMinimize()
}

/** 窗口最大化/还原 */
export async function windowMaximize(): Promise<boolean> {
  if (!isElectron()) {
    return false
  }
  return window.electronAPI!.windowMaximize()
}

/** 检查窗口是否最大化 */
export async function windowIsMaximized(): Promise<{ isMaximized: boolean }> {
  if (!isElectron()) {
    return { isMaximized: false }
  }
  return window.electronAPI!.windowIsMaximized()
}

/** 关闭窗口 */
export async function windowClose(): Promise<boolean> {
  if (!isElectron()) {
    return false
  }
  return window.electronAPI!.windowClose()
}

/** 读取文本文件 */
export async function readTextFile(filePath: string): Promise<{ success: boolean; content?: string; error?: string }> {
  if (!isElectron()) {
    return { success: false, error: '不在 Electron 环境中' }
  }
  return window.electronAPI!.readTextFile(filePath)
}

/** 写入文本文件 */
export async function writeTextFile(filePath: string, content: string): Promise<{ success: boolean; error?: string }> {
  if (!isElectron()) {
    return { success: false, error: '不在 Electron 环境中' }
  }
  return window.electronAPI!.writeTextFile(filePath, content)
}

/** 读取二进制文件（图片等） */
export async function readBinaryFile(filePath: string): Promise<{ success: boolean; data?: string; error?: string }> {
  if (!isElectron()) {
    return { success: false, error: '不在 Electron 环境中' }
  }
  return window.electronAPI!.readBinaryFile(filePath)
}

/** 写入二进制文件 */
export async function writeBinaryFile(filePath: string, dataUrl: string): Promise<{ success: boolean; error?: string }> {
  if (!isElectron()) {
    return { success: false, error: '不在 Electron 环境中' }
  }
  return window.electronAPI!.writeBinaryFile(filePath, dataUrl)
}

/** 打开对话框 */
export async function openDialog(options: {
  title?: string
  filters?: { name: string; extensions: string[] }[]
  properties?: ('openFile' | 'openDirectory' | 'multiSelections')[]
}): Promise<{ canceled: boolean; filePaths?: string[]; error?: string }> {
  if (!isElectron()) {
    return { canceled: true, error: '不在 Electron 环境中' }
  }
  return window.electronAPI!.openDialog(options)
}
