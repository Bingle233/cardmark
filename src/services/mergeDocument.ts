import { Kanban, CardLayout } from '@/types'
import { readFileContent, writeFileContent } from '@/services'

/**
 * 整合看板卡片为文档
 * 
 * 按顺序读取看板中的卡片内容，合并为一个完整的 Markdown 文档
 */
export async function mergeKanbanToDocument(
  kanban: Kanban,
  boardPath: string,
  getCardInfo: (cardName: string) => CardLayout | undefined
): Promise<{ success: boolean; documentPath?: string; error?: string }> {
  try {
    const sections: string[] = []
    const filesToDelete: string[] = []
    
    // 按顺序处理看板中的卡片
    for (const cardName of kanban.cardNames) {
      const card = getCardInfo(cardName)
      if (!card) continue
      
      // 处理文本和 Markdown 类型卡片
      if (card.type === 'text' || card.type === 'markdown') {
        const filePath = `${boardPath}/${cardName}`
        const content = await readFileContent(filePath)
        
        if (content) {
          // 添加卡片标题
          sections.push(`### ${cardName.replace(/\.[^.]+$/, '')}\n`)
          sections.push(content)
          sections.push('\n')
          
          // 记录要删除的文件
          filesToDelete.push(filePath)
        }
      }
      
      // 图片类型添加引用
      if (card.type === 'image') {
        sections.push(`### ${cardName.replace(/\.[^.]+$/, '')}\n`)
        sections.push(`![${cardName}](./${cardName})\n`)
        sections.push('\n')
      }
    }
    
    // 生成文档名称
    const timestamp = new Date().toISOString().slice(0, 10)
    const documentName = `${kanban.title}-${timestamp}.md`
    const documentPath = `${boardPath}/${documentName}`
    
    // 写入文档
    const documentContent = sections.join('\n')
    const success = await writeFileContent(documentPath, documentContent)
    
    if (!success) {
      return { success: false, error: '写入文档失败' }
    }
    
    return { success: true, documentPath }
  } catch (error) {
    console.error('整合文档失败:', error)
    return { success: false, error: String(error) }
  }
}
