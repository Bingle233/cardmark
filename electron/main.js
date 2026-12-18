const { app, BrowserWindow, ipcMain, dialog, nativeImage } = require('electron')
const path = require('path')
const fs = require('fs')

let mainWindow

/** 加载窗口图标，优先使用 PNG，SVG 作为备用（nativeImage 对 SVG 支持不可靠） */
function createWindowIcon() {
  // 优先使用 electron/icon.png（由 generate-icons 脚本预生成，512x512）
  const iconPath = path.join(__dirname, 'icon.png')
  if (fs.existsSync(iconPath)) {
    const icon = nativeImage.createFromPath(iconPath)
    if (!icon.isEmpty()) {
      return icon
    }
  }
  
  // 备用：用硬编码 SVG 生成（仅当 PNG 不可用时）
  const svgContent = `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 16 16">
    <rect width="16" height="16" rx="2" fill="#9A7A50"/>
    <path d="M4.5 6a.5.5 0 1 0 0-1 .5.5 0 0 0 0 1M6 6a.5.5 0 1 0 0-1 .5.5 0 0 0 0 1m2-.5a.5.5 0 1 1-1 0 .5.5 0 0 1 1 0" fill="#FBFAF8"/>
    <path d="M12 1a2 2 0 0 1 2 2 2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2 2 2 0 0 1-2-2V3a2 2 0 0 1 2-2zM2 12V5a2 2 0 0 1 2-2h9a1 1 0 0 0-1-1H2a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1m1-4v5a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1V8zm12-1V5a1 1 0 0 0-1-1H4a1 1 0 0 0-1 1v2z" fill="#FBFAF8"/>
  </svg>`
  const dataUrl = 'data:image/svg+xml;base64,' + Buffer.from(svgContent).toString('base64')
  return nativeImage.createFromDataURL(dataUrl)
}

async function createWindow() {
  const preloadPath = path.join(__dirname, 'preload.js')
  console.log('[Main] preload 路径:', preloadPath)
  console.log('[Main] preload 文件是否存在:', fs.existsSync(preloadPath))
  
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 800,
    minHeight: 600,
    frame: false,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      preload: preloadPath
    },
    title: '卡域 CardMark - 白板即文件夹',
    icon: createWindowIcon()
  })

  // 开发模式：加载 Vite 开发服务器
  if (process.env.NODE_ENV === 'development') {
    let loaded = false
    const sleep = (ms) => new Promise(r => setTimeout(r, ms))

    // 重试加载 Vite 开发服务器（最多 30 次，每次间隔 1 秒）
    for (let attempt = 0; attempt < 30 && !loaded; attempt++) {
      try {
        await mainWindow.loadURL('http://localhost:5173/')
        console.log(`Loaded Vite dev server (attempt ${attempt + 1})`)
        loaded = true
      } catch (error) {
        console.log(`Attempt ${attempt + 1} failed: ${error.message}`)
        await sleep(1000)
      }
    }

    if (!loaded) {
      console.error('Failed to load Vite dev server after 30 attempts')
    }

    mainWindow.webContents.openDevTools()
  } else {
    // 生产模式：加载打包后的文件
    mainWindow.loadFile(path.join(__dirname, '../dist/index.html'))
  }

  mainWindow.on('closed', () => {
    mainWindow = null
  })
}

app.whenReady().then(createWindow)

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    createWindow()
  }
})

// IPC 处理：选择文件夹
ipcMain.handle('select-folder', async () => {
  try {
    const result = await dialog.showOpenDialog(mainWindow, {
      properties: ['openDirectory']
    })
    
    if (result.canceled || result.filePaths.length === 0) {
      return null
    }
    
    return result.filePaths[0]
  } catch (error) {
    console.error('选择文件夹失败:', error)
    return null
  }
})

// IPC 处理：读取目录内容
ipcMain.handle('read-directory', async (event, dirPath) => {
  try {
    const entries = await fs.promises.readdir(dirPath, { withFileTypes: true })
    
    const files = []
    const directories = []
    
    for (const entry of entries) {
      if (entry.name.startsWith('.')) continue
      
      if (entry.isFile()) {
        files.push({
          name: entry.name,
          type: getFileType(entry.name),
          path: path.join(dirPath, entry.name)
        })
      } else if (entry.isDirectory()) {
        const dirPath_full = path.join(dirPath, entry.name)
        directories.push(dirPath_full)
        // 子目录也作为 board 类型文件返回，确保 readDirectory 的 files 列表包含子白板
        files.push({
          name: entry.name,
          type: 'board',
          path: dirPath_full
        })
      }
    }
    
    return { files, directories }
  } catch (error) {
    console.error('读取目录失败:', error)
    return { files: [], directories: [] }
  }
})

// IPC 处理：读取文件内容
ipcMain.handle('read-file', async (event, filePath) => {
  try {
    const content = await fs.promises.readFile(filePath, 'utf-8')
    return content
  } catch (error) {
    console.error('读取文件失败:', error)
    return ''
  }
})

// IPC 处理：写入文件
ipcMain.handle('write-file', async (event, filePath, content) => {
  try {
    await fs.promises.writeFile(filePath, content, 'utf-8')
    return true
  } catch (error) {
    console.error('写入文件失败:', error)
    return false
  }
})

// IPC 处理：创建目录
ipcMain.handle('create-directory', async (event, dirPath) => {
  try {
    await fs.promises.mkdir(dirPath, { recursive: true })
    return true
  } catch (error) {
    console.error('创建目录失败:', error)
    return false
  }
})

// IPC 处理：删除文件/目录
ipcMain.handle('delete-file', async (event, filePath) => {
  try {
    await fs.promises.rm(filePath, { recursive: true, force: true })
    return true
  } catch (error) {
    console.error('删除文件/目录失败:', error)
    return false
  }
})

// IPC 处理：移动文件
ipcMain.handle('move-file', async (event, sourcePath, targetDir) => {
  try {
    // 规范化路径，确保分隔符一致（Windows 上 / 和 \ 混用可能导致问题）
    const normalizedSource = path.normalize(sourcePath)
    const normalizedTarget = path.normalize(targetDir)
    const fileName = path.basename(normalizedSource)
    const targetPath = path.join(normalizedTarget, fileName)
    
    // 检查源文件是否存在
    try {
      await fs.promises.access(normalizedSource, fs.constants.F_OK)
    } catch {
      console.error('移动文件失败：源文件不存在', normalizedSource)
      return false
    }
    
    // 检查目标目录是否存在
    try {
      await fs.promises.access(normalizedTarget, fs.constants.F_OK)
    } catch {
      console.error('移动文件失败：目标目录不存在', normalizedTarget)
      return false
    }
    
    // 检查目标文件是否已存在
    try {
      await fs.promises.access(targetPath, fs.constants.F_OK)
      console.error('移动文件失败：目标文件已存在', targetPath)
      return false
    } catch {
      // 目标文件不存在，可以继续
    }
    
    try {
      // 尝试 rename（同盘移动，速度快）
      await fs.promises.rename(normalizedSource, targetPath)
      return true
    } catch (renameError) {
      // rename 失败（可能是跨盘移动），使用 copy + unlink 作为 fallback
      console.log('rename 失败，尝试 copy+unlink fallback:', renameError.message)
      try {
        const { COPYFILE_FICLONE } = fs.constants
        await fs.promises.copyFile(normalizedSource, targetPath, COPYFILE_FICLONE)
        await fs.promises.unlink(normalizedSource)
        return true
      } catch (copyError) {
        console.error('copy+unlink 也失败:', copyError.message)
        // 清理可能已复制的文件
        try { await fs.promises.unlink(targetPath) } catch {}
        return false
      }
    }
  } catch (error) {
    console.error('移动文件失败:', error)
    return false
  }
})

// IPC 处理：重命名文件
ipcMain.handle('rename-file', async (event, oldPath, newPath) => {
  try {
    await fs.promises.rename(oldPath, newPath)
    return true
  } catch (error) {
    console.error('重命名文件失败:', error)
    return false
  }
})

// IPC 处理：读取 JSON 文件
ipcMain.handle('read-json', async (event, filePath) => {
  try {
    const content = await fs.promises.readFile(filePath, 'utf-8')
    return JSON.parse(content)
  } catch (error) {
    console.error('读取 JSON 失败:', error)
    return null
  }
})

// IPC 处理：写入 JSON 文件
ipcMain.handle('write-json', async (event, filePath, data) => {
  try {
    await fs.promises.writeFile(filePath, JSON.stringify(data, null, 2), 'utf-8')
    return true
  } catch (error) {
    console.error('写入 JSON 失败:', error)
    return false
  }
})

// IPC 处理：窗口最小化
ipcMain.handle('window-minimize', async () => {
  if (mainWindow) {
    mainWindow.minimize()
    return true
  }
  return false
})

// IPC 处理：窗口最大化/还原
ipcMain.handle('window-maximize', async () => {
  if (mainWindow) {
    if (mainWindow.isMaximized()) {
      mainWindow.unmaximize()
    } else {
      mainWindow.maximize()
    }
    return true
  }
  return false
})

// IPC 处理：检查窗口是否最大化
ipcMain.handle('window-is-maximized', async () => {
  if (mainWindow) {
    return { isMaximized: mainWindow.isMaximized() }
  }
  return { isMaximized: false }
})

// IPC 处理：关闭窗口
ipcMain.handle('window-close', async () => {
  if (mainWindow) {
    mainWindow.close()
    return true
  }
  return false
})

// IPC 处理：读取文本文件
ipcMain.handle('read-text-file', async (event, filePath) => {
  try {
    const content = await fs.promises.readFile(filePath, 'utf-8')
    return { success: true, content }
  } catch (error) {
    console.error('读取文本文件失败:', error)
    return { success: false, error: error.message }
  }
})

// IPC 处理：写入文本文件
ipcMain.handle('write-text-file', async (event, filePath, content) => {
  try {
    await fs.promises.writeFile(filePath, content, 'utf-8')
    return { success: true }
  } catch (error) {
    console.error('写入文本文件失败:', error)
    return { success: false, error: error.message }
  }
})

// IPC 处理：读取二进制文件（图片等）返回 base64 data URL
ipcMain.handle('read-binary-file', async (event, filePath) => {
  try {
    const buffer = await fs.promises.readFile(filePath)
    const ext = path.extname(filePath).toLowerCase().slice(1)
    
    // 根据扩展名确定 MIME 类型
    const mimeTypes = {
      'png': 'image/png',
      'jpg': 'image/jpeg',
      'jpeg': 'image/jpeg',
      'gif': 'image/gif',
      'webp': 'image/webp',
      'svg': 'image/svg+xml'
    }
    const mimeType = mimeTypes[ext] || 'application/octet-stream'
    
    const base64 = buffer.toString('base64')
    const dataUrl = `data:${mimeType};base64,${base64}`
    
    return { success: true, data: dataUrl }
  } catch (error) {
    console.error('读取二进制文件失败:', error)
    return { success: false, error: error.message }
  }
})

// IPC 处理：写入二进制文件
ipcMain.handle('write-binary-file', async (event, filePath, dataUrl) => {
  try {
    // 从 data URL 提取 base64 数据
    const matches = dataUrl.match(/^data:[^;]+;base64,(.+)$/)
    if (matches) {
      const buffer = Buffer.from(matches[1], 'base64')
      await fs.promises.writeFile(filePath, buffer)
      return { success: true }
    }
    return { success: false, error: 'Invalid data URL' }
  } catch (error) {
    console.error('写入二进制文件失败:', error)
    return { success: false, error: error.message }
  }
})

// IPC 处理：打开对话框
ipcMain.handle('open-dialog', async (event, options) => {
  try {
    const result = await dialog.showOpenDialog(mainWindow, options)
    return result
  } catch (error) {
    console.error('打开对话框失败:', error)
    return { canceled: true, error: error.message }
  }
})

// 获取文件类型
function getFileType(fileName) {
  const ext = fileName.toLowerCase().split('.').pop()
  if (ext === 'md') return 'note'
  if (['png', 'jpg', 'jpeg', 'gif', 'webp'].includes(ext)) return 'image'
  return 'note'
}
