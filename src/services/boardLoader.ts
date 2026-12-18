/**
 * 白板数据加载服务
 * 
 * 负责读取 .board.json 文件并合并文件系统数据
 */

import { Board, CardLayout, BoardJson } from '@/types'
import { readDirectory } from './fileSystem'
import * as electronAPI from './electronAPI'

const BOARD_FILE = '.board.json'

/** 读取白板布局数据 */
export async function loadBoardData(dirPath: string): Promise<BoardJson | null> {
  const filePath = `${dirPath}/${BOARD_FILE}`
  return electronAPI.readJson<BoardJson>(filePath)
}

/** 默认视口 */
const DEFAULT_VIEWPORT = { x: 0, y: 0, zoom: 1 }

/** 加载白板（合并文件系统和布局数据） */
export async function loadBoard(dirPath: string): Promise<Board> {
  const [files, layoutData] = await Promise.all([
    readDirectory(dirPath),
    loadBoardData(dirPath),
  ])
  
  // 合并文件列表和布局数据
  const cards = mergeFilesWithLayout(files, layoutData?.cards || [])
  
  return {
    id: dirPath,
    path: dirPath,
    name: getDirectoryName(dirPath),
    cards,
    kanbans: layoutData?.kanbans || [],
    links: layoutData?.links || [],
    viewport: layoutData?.viewport || DEFAULT_VIEWPORT,
  }
}

/** 合并文件列表与布局数据 */
function mergeFilesWithLayout(
  files: { name: string; type: string; path: string }[],
  layouts: CardLayout[]
): CardLayout[] {
  const layoutMap = new Map(layouts.map(l => [l.name, l]))
  const fileNames = new Set(files.map(f => f.name))
  
  // 从文件系统生成卡片（保留布局数据中的 kanbanId 等额外字段）
  const fileCards = files.map((file, index) => {
    const existing = layoutMap.get(file.name)
    return {
      name: file.name,
      type: file.type as 'text' | 'markdown' | 'image' | 'board',
      x: existing?.x ?? 100 + (index % 5) * 280,
      y: existing?.y ?? 100 + Math.floor(index / 5) * 200,
      width: existing?.width ?? 250,
      height: existing?.height ?? 150,
      displayMode: existing?.displayMode ?? 'compact',
      ...(existing?.kanbanId ? { kanbanId: existing.kanbanId } : {}),
      ...(existing?.annotation ? { annotation: existing.annotation } : {}),
      ...(existing?.metadata ? { metadata: existing.metadata } : {}),
    }
  })
  
  // 保留布局数据中存在但文件系统中不存在的看板卡片（看板没有物理文件）
  // 注意：其他类型的卡片如果文件不存在，不应该保留（可能已被删除或移动）
  const virtualCards = layouts
    .filter(l => !fileNames.has(l.name) && l.type === 'kanban')
    .map(l => ({ ...l }))
  
  return [...fileCards, ...virtualCards]
}

/** 获取目录名称 */
function getDirectoryName(dirPath: string): string {
  const parts = dirPath.replace(/\\/g, '/').split('/')
  return parts[parts.length - 1] || dirPath
}
