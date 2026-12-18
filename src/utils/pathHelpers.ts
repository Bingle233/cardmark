/**
 * pathHelpers - 路径处理工具函数
 * 
 * 功能：
 * - 获取文件名/目录名
 * - 规范化路径分隔符（兼容 Windows 和 Unix）
 * - 路径拼接
 * - DOM 查询辅助（处理路径中的特殊字符）
 */

/** 规范化路径分隔符（将 Windows 的 \ 转换为 /） */
export function normalizePath(filePath: string): string {
  return filePath.replace(/\\/g, '/')
}

/**
 * 对 CSS 属性选择器中的值进行转义
 * 
 * 解决 Windows 路径中反斜杠等特殊字符导致 querySelector 失效的问题
 */
function escapeCSSAttributeValue(value: string): string {
  if (typeof CSS !== 'undefined' && CSS.escape) {
    return CSS.escape(value)
  }
  // 降级方案：手动转义特殊字符
  return value.replace(/([\\'"\\\n\r\t\f\b\v\0])/g, '\\$1')
}

/**
 * 通过 containerId 查询 DOM 元素
 * 
 * 处理路径中可能包含的反斜杠、冒号等特殊字符，
 * 避免 querySelector 属性选择器失效。
 * 
 * 会自动将路径规范化为正斜杠格式（与 data-container-id 保持一致）。
 */
export function querySelectorByContainerId(containerId: string): HTMLElement | null {
  // 先规范化路径，确保与 DOM 中的 data-container-id 格式一致
  const normalizedId = normalizePath(containerId)
  const escapedId = escapeCSSAttributeValue(normalizedId)
  try {
    return document.querySelector(`[data-container-id="${escapedId}"]`) as HTMLElement | null
  } catch {
    // 降级方案：遍历所有带 data-container-id 的元素
    const elements = document.querySelectorAll('[data-container-id]')
    for (const el of elements) {
      if ((el as HTMLElement).getAttribute('data-container-id') === normalizedId) {
        return el as HTMLElement
      }
    }
    return null
  }
}

/** 获取路径中的文件名（兼容 Windows 和 Unix 路径） */
export function getFileName(filePath: string): string {
  const normalizedPath = normalizePath(filePath)
  return normalizedPath.split('/').pop() || 'file'
}

/** 获取路径中的目录名 */
export function getDirectoryName(filePath: string): string {
  const normalizedPath = normalizePath(filePath)
  const parts = normalizedPath.split('/')
  parts.pop()
  return parts.join('/') || ''
}

/** 获取文件扩展名 */
export function getFileExtension(fileName: string): string {
  const lastDot = fileName.lastIndexOf('.')
  if (lastDot > 0) {
    return fileName.substring(lastDot + 1).toLowerCase()
  }
  return ''
}

/** 移除文件扩展名 */
export function removeFileExtension(fileName: string): string {
  const lastDot = fileName.lastIndexOf('.')
  if (lastDot > 0) {
    return fileName.substring(0, lastDot)
  }
  return fileName
}

/** 拼接路径 */
export function joinPath(...parts: string[]): string {
  return parts
    .map((part, index) => {
      const normalized = normalizePath(part)
      if (index === 0) {
        return normalized.replace(/\/+$/, '')
      }
      return normalized.replace(/^\/+|\/+$/g, '')
    })
    .filter(Boolean)
    .join('/')
}
