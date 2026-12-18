/**
 * 白板数据保存服务
 * 
 * 负责保存 .board.json 文件
 */

import { BoardJson } from '@/types'
import * as electronAPI from './electronAPI'

const BOARD_FILE = '.board.json'

/** 保存白板数据 */
export async function saveBoardData(dirPath: string, board: BoardJson): Promise<boolean> {
  const filePath = `${dirPath}/${BOARD_FILE}`
  const success = await electronAPI.writeJson(filePath, board)
  
  if (success) {
    console.log('白板数据已保存:', dirPath)
  } else {
    console.error('保存白板数据失败:', dirPath)
  }
  
  return success
}

/** 立即保存白板数据（与 saveBoardData 相同，保留以兼容旧代码） */
export const saveBoardDataImmediate = saveBoardData
