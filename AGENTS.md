# CardMark V2 AI 开发指南

> 本文档为 AI 助手提供项目核心规范，详细实现请查阅对应目录的 index.ts 文件。

***

## 一、项目概述

### 核心理念

```
文件夹 ──扩展为──→ 白板
本地内容文件 ──扩展为──→ 卡片
```

### 设计原则

- **白板 = 文件夹**：每个文件夹对应一个白板
- **卡片 = 文件的视觉呈现**：添加位置信息
- **白板也是内容的一种**：可作为卡片加入其他白板
- **看板 = 白板数据的一部分**：渲染为卡片，独立存在，覆盖在白板上

### 技术栈

React 18 + TypeScript 5.x + Zustand 4.x + TailwindCSS 3.x + Vite 5.x + Electron 28.x + Milkdown 7.x

***

## 二、开发规范

### 强制规则：写代码前必须先查现有代码

在编写任何新的交互逻辑、状态管理、工具函数前，**必须先执行以下检查**：

| 检查项      | 文件                      | 说明                        |
| -------- | ----------------------- | ------------------------- |
| Hooks    | `src/hooks/index.ts`    | 卡片调整、视口管理、拖拽、框选、连线创建      |
| Stores   | `src/stores/index.ts`   | 白板数据、UI 状态                |
| Utils    | `src/utils/index.ts`    | 位置计算、碰撞检测、路径处理、拖拽计算、卡片辅助  |
| Services | `src/services/index.ts` | 文件系统、白板加载/保存、Electron IPC |

**禁止**：在组件中内联实现以上模块已有的功能。

### 执行流程

```
需要写新功能 → 先读对应的 index.ts → 有现成的？直接使用 → 没有？先注册再实现
```

### 禁止事项

1. **禁止**在组件中内联编写 50 行以上的交互逻辑（应抽取为 hook）
2. **禁止**重复实现 index.ts 中已导出的功能
3. **禁止**创建新的 hook/store/util/service 而不更新对应的 index.ts
4. **禁止**在未读取 index.ts 的情况下凭记忆编写代码

***

## 三、核心模块索引

### Hooks（`src/hooks/index.ts`）

| Hook                | 用途                            |
| ------------------- | ----------------------------- |
| `useCardResize`     | 卡片调整大小（RAF 优化、最小尺寸约束）         |
| `useBoardViewport`  | 白板视口管理（缩放、平移、防抖同步）            |
| `useBoardDrag`      | 白板卡片拖拽（跨容器、幽灵元素、批量移动）         |
| `useBoardSelection` | 白板框选与批量操作（框选、Ctrl+A、批量删除）     |
| `useLinkCreation`   | 连线创建拖拽（右键创建、ESC 取消）           |
| `useSidebarDrag`    | 侧边栏文件拖入白板（原生鼠标事件）             |
| `useDragGhost`      | 拖拽幽灵元素渲染（createRoot + DOM 直操） |

### Stores（`src/stores/index.ts`）

| Store            | 用途                                            |
| ---------------- | --------------------------------------------- |
| `useBoardStore`  | 白板数据（卡片 CRUD、位置更新、看板、连线、撤销/重做）                |
| `useUIStore`     | UI 状态（侧边栏、选中、视口、拖拽、连线创建、全屏编辑器）                |
| `historyManager` | 历史记录管理（pushHistory、undo、redo、canUndo、canRedo） |

### Services（`src/services/index.ts`）

| 服务              | 用途                            |
| --------------- | ----------------------------- |
| `fileSystem`    | 文件系统操作（读/写/移动/删除）             |
| `boardLoader`   | 白板数据加载                        |
| `boardSaver`    | 白板数据保存（防抖/立即）                 |
| `mergeDocument` | 看板合并到文档                       |
| `electronAPI`   | Electron IPC 封装（窗口控制、二进制文件操作） |

### Utils（`src/utils/index.ts`）

| 模块                   | 用途                    |
| -------------------- | --------------------- |
| `position`           | 位置计算（查找空位、坐标转换）       |
| `collision`          | 碰撞检测（点在卡片内、可见卡片）      |
| `pathHelpers`        | 路径处理（规范化、获取文件名、拼接路径）  |
| `dragUtils`          | 拖拽计算（幽灵元素、跨容器放置、累计缩放） |
| `cardHelpers`        | 卡片辅助（图标、类型判断、默认布局）    |
| `icons`              | 图标组件（类型图标、操作图标、导航图标）  |
| `rightDragDetection` | 右键拖动检测（区分单击和拖动）       |

### 主要组件

| 组件                     | 职责                       |
| ---------------------- | ------------------------ |
| `Board/index.tsx`      | 白板容器（视口控制、卡片渲染、拖拽、框选、连线） |
| `Board/MiniMap.tsx`    | 小地图导航                    |
| `Board/CardLinks.tsx`  | 卡片连线渲染                   |
| `Card/Card.tsx`        | 卡片主组件（选中、拖拽、双击编辑）        |
| `Card/BoardCard.tsx`   | 白板卡片（紧凑模式跳转、展开模式嵌入操作）    |
| `Card/KanbanCard.tsx`  | 看板卡片（多列视图、拖拽排序）          |
| `Card/LinkAnchor.tsx`  | 连线锚点                     |
| `Card/CardHeader.tsx`  | 卡片头部                     |
| `Card/CardContent.tsx` | 卡片内容容器                   |
| `Sidebar/Sidebar.tsx`  | 侧边栏（白板切换、文件拖入）           |
| `FullscreenEditor.tsx` | 全屏编辑器                    |
| `FloatingPreview.tsx`  | 浮动预览窗口                   |
| `Titlebar.tsx`         | 窗口标题栏                    |

***

## 四、代码风格

- 使用 TypeScript 严格模式
- 函数实现要简要注释其功能和作用
- 遵循现有代码风格和命名约定
- 使用 TailwindCSS 进行样式编写
- 所有模块必须通过各自的 `index.ts` 统一导出

***

## 五、数据持久化

每个白板对应一个文件夹，白板数据存储在 `board.json`：

```json
{
  "cards": [{ "name": "笔记.md", "type": "markdown", "x": 100, "y": 100, ... }],
  "kanbans": [{ "id": "kanban-001", "title": "任务看板", "cardNames": [...] }],
  "links": [{ "id": "link-001", "fromCard": "笔记.md", "toCard": "图片.png", ... }],
  "viewport": { "x": 0, "y": 0, "zoom": 1 }
}
```

***

*详细类型定义请查阅* *`src/types/`* *目录，详细模块实现请查阅对应的 index.ts 文件。*
