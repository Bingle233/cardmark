/** 文件类型 */
export type FileType = 'text' | 'markdown' | 'image' | 'board'

/** 显示模式 */
export type DisplayMode = 'compact' | 'expanded'

/** 文件信息 */
export interface FileInfo {
  name: string
  type: FileType
  path: string
}
