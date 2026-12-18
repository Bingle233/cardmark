/**
 * 图标生成脚本（以 Electron 入口点方式运行）
 * 用隐藏 BrowserWindow 渲染 SVG 并截图，输出为 512x512 PNG
 * 用法: electron scripts/generate-icons.js
 */
const { app, BrowserWindow } = require('electron')
const fs = require('fs')
const path = require('path')

const svgPath = path.join(__dirname, '..', 'window-stack.svg')
const pngPath = path.join(__dirname, '..', 'electron', 'icon.png')

app.whenReady().then(async () => {
  try {
    if (!fs.existsSync(svgPath)) {
      console.error('❌ 找不到 SVG 图标文件:', svgPath)
      app.quit()
      return
    }

    console.log('📄 读取 SVG 图标:', svgPath)
    let svgContent = fs.readFileSync(svgPath, 'utf-8')

    // 将 SVG 的宽高替换为 512，确保填满整个截图区域
    svgContent = svgContent
      .replace(/width="\d+"/, 'width="512"')
      .replace(/height="\d+"/, 'height="512"')

    // 创建隐藏的无边框窗口用于渲染
    const win = new BrowserWindow({
      width: 512,
      height: 512,
      show: false,
      frame: false,
      webPreferences: {
        nodeIntegration: false,
        contextIsolation: true
      }
    })

    // 将 SVG 嵌入 HTML 页面，背景白色
    const htmlContent = `<!DOCTYPE html>
<html><head><meta charset="utf-8"><style>
  html, body { margin: 0; padding: 0; width: 512px; height: 512px; overflow: hidden; background: #ffffff; }
  svg { display: block; }
</style></head>
<body>${svgContent}</body></html>`

    const htmlDataUrl = 'data:text/html;charset=utf-8,' + encodeURIComponent(htmlContent)
    await win.loadURL(htmlDataUrl)

    // 等待渲染完成（SVG 渲染很快，但留足缓冲）
    await new Promise(resolve => setTimeout(resolve, 500))

    // 截取窗口内容
    const image = await win.webContents.capturePage()

    if (image.isEmpty()) {
      console.error('❌ 截图为空')
      win.close()
      app.quit()
      return
    }

    // 缩放到目标尺寸 512x512
    const resized = image.resize({ width: 512, height: 512 })
    fs.writeFileSync(pngPath, resized.toPNG())
    console.log('✅ 图标已生成:', pngPath)
    console.log('   尺寸: 512x512')

    win.close()
    app.quit()

  } catch (err) {
    console.error('❌ 图标生成失败:', err.message)
    app.quit()
  }
})
