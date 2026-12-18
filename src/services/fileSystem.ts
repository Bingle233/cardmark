/**
 * 文件系统操作服务
 * 
 * 提供文件和文件夹的读取、创建、删除、移动等操作
 * 通过 Electron IPC 与主进程通信
 */

import { FileType } from '@/types'
import * as electronAPI from './electronAPI'

/** 已支持的文件扩展名白名单 */
const SUPPORTED_EXTENSIONS = new Set(['md', 'txt', 'png', 'jpg', 'jpeg', 'gif', 'webp', 'svg'])

/** 判断文件扩展名是否为已支持的类型 */
export function isSupportedFileType(fileName: string): boolean {
  const ext = fileName.toLowerCase().split('.').pop() || ''
  return SUPPORTED_EXTENSIONS.has(ext)
}

/** 判断文件类型 */
export function getFileType(fileName: string): FileType {
  const ext = fileName.toLowerCase().split('.').pop()
  if (ext === 'md') return 'markdown'
  if (['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg'].includes(ext || '')) return 'image'
  return 'text'
}

/** 选择文件夹 */
export async function selectFolder(): Promise<string | null> {
  return electronAPI.selectFolder()
}

/** 读取文件夹内容 */
export async function readDirectory(dirPath: string): Promise<{ name: string; type: FileType; path: string }[]> {
  const result = await electronAPI.readDirectory(dirPath)
  return result.files
    .filter(f => f.type === 'board' || isSupportedFileType(f.name))
    .map(f => ({
      name: f.name,
      // 保留主进程返回的 board 类型（子目录），其他文件类型用 getFileType 判断
      type: f.type === 'board' ? 'board' : getFileType(f.name),
      path: f.path
    }))
}

/** 读取子文件夹列表 */
export async function readSubDirectories(dirPath: string): Promise<string[]> {
  const result = await electronAPI.readDirectory(dirPath)
  return result.directories
}

/** 创建文件夹 */
export async function createDirectory(dirPath: string): Promise<boolean> {
  return electronAPI.createDirectory(dirPath)
}

/** 删除文件 */
export async function deleteFile(filePath: string): Promise<boolean> {
  return electronAPI.deleteFile(filePath)
}

/** 重命名文件 */
export async function renameFile(oldPath: string, newPath: string): Promise<boolean> {
  return electronAPI.renameFile(oldPath, newPath)
}

/** 移动文件 */
export async function moveFile(sourcePath: string, targetDir: string): Promise<boolean> {
  return electronAPI.moveFile(sourcePath, targetDir)
}

/** 读取文件内容 */
export async function readFileContent(filePath: string): Promise<string> {
  return electronAPI.readFile(filePath)
}

/** 写入文件内容 */
export async function writeFileContent(filePath: string, content: string): Promise<boolean> {
  return electronAPI.writeFile(filePath, content)
}
