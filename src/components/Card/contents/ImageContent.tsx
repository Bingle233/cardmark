/**
 * ImageContent - 图片内容渲染器
 * 
 * 功能：
 * - 图片显示（只读预览）
 * - 支持 base64 data URL
 */

import { useState, useEffect, useCallback } from 'react'

interface ImageContentProps {
  cardId: string
  contentPath?: string
  filePath?: string
  onSave?: (dataUrl: string, fileName: string) => void
  /** 看板模式：图片宽度占满，高度按比例自适应 */
  kanbanMode?: boolean
}

export default function ImageContent({ 
  cardId: _cardId, 
  contentPath, 
  filePath,
  onSave: _onSave,
  kanbanMode,
}: ImageContentProps) {
  const [imageUrl, setImageUrl] = useState<string | null>(null)
  const [isLoading, setIsLoading] = useState(false)

  // 加载图片
  const loadImage = useCallback(async () => {
    if (!filePath) return

    // 如果是 base64 data URL，直接使用
    if (contentPath?.startsWith('data:')) {
      setImageUrl(contentPath)
      return
    }

    setIsLoading(true)
    try {
      // 使用 Electron API 读取图片文件
      const result = await window.electronAPI?.readBinaryFile(filePath)
      if (result?.success && result.data) {
        setImageUrl(result.data)
      }
    } catch (error) {
      console.error('加载图片失败:', error)
    } finally {
      setIsLoading(false)
    }
  }, [filePath, contentPath])

  useEffect(() => {
    loadImage()
  }, [loadImage])

  return (
    <div className={`${kanbanMode ? 'flex items-center justify-center bg-cream-100' : 'h-full overflow-hidden flex items-center justify-center bg-cream-100'}`}>
      {isLoading ? (
        <div className="flex flex-col items-center gap-2 text-cream-400">
          <span className="text-2xl">⏳</span>
          <span className="text-sm">加载中...</span>
        </div>
      ) : imageUrl ? (
        kanbanMode ? (
          <img
            src={imageUrl}
            alt="Content"
            className="w-full h-auto object-contain"
          />
        ) : (
          <img
            src={imageUrl}
            alt="Content"
            className="max-w-full max-h-full object-contain p-1"
          />
        )
      ) : (
        <div className="w-full h-full flex flex-col items-center justify-center p-4">
          <span className="text-4xl mb-3">🖼️</span>
          <p className="text-cream-500 text-sm text-center">
            图片预览
            <br />
            <span className="text-xs text-cream-400">未找到图片文件</span>
          </p>
        </div>
      )}
    </div>
  )
}
