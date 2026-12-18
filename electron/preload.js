const { contextBridge, ipcRenderer } = require('electron')

console.log('[Preload] 正在加载 preload.js...')

// 安全地暴露 API 给渲染进程
contextBridge.exposeInMainWorld('electronAPI', {
  // 选择文件夹
  selectFolder: () => ipcRenderer.invoke('select-folder'),
  
  // 读取目录
  readDirectory: (dirPath) => ipcRenderer.invoke('read-directory', dirPath),
  
  // 文件操作
  readFile: (filePath) => ipcRenderer.invoke('read-file', filePath),
  writeFile: (filePath, content) => ipcRenderer.invoke('write-file', filePath, content),
  deleteFile: (filePath) => ipcRenderer.invoke('delete-file', filePath),
  moveFile: (sourcePath, targetDir) => ipcRenderer.invoke('move-file', sourcePath, targetDir),
  renameFile: (oldPath, newPath) => ipcRenderer.invoke('rename-file', oldPath, newPath),
  
  // 目录操作
  createDirectory: (dirPath) => ipcRenderer.invoke('create-directory', dirPath),
  
  // JSON 操作
  readJson: (filePath) => ipcRenderer.invoke('read-json', filePath),
  writeJson: (filePath, data) => ipcRenderer.invoke('write-json', filePath, data),
  
  // 窗口控制
  windowMinimize: () => ipcRenderer.invoke('window-minimize'),
  windowMaximize: () => ipcRenderer.invoke('window-maximize'),
  windowIsMaximized: () => ipcRenderer.invoke('window-is-maximized'),
  windowClose: () => ipcRenderer.invoke('window-close'),
  
  // 文本文件操作
  readTextFile: (filePath) => ipcRenderer.invoke('read-text-file', filePath),
  writeTextFile: (filePath, content) => ipcRenderer.invoke('write-text-file', filePath, content),
  
  // 二进制文件操作（图片等）
  readBinaryFile: (filePath) => ipcRenderer.invoke('read-binary-file', filePath),
  writeBinaryFile: (filePath, data) => ipcRenderer.invoke('write-binary-file', filePath, data),
  
  // 对话框
  openDialog: (options) => ipcRenderer.invoke('open-dialog', options)
})

console.log('[Preload] electronAPI 已成功暴露到 window')
