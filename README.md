# 卡域 CardMark

> 白板即文件夹，卡片即文件 —— 一款把本地文件夹变成可视白板的桌面工具。

## 这是什么

CardMark 把你的本地文件夹"扩展"成一块白板：文件夹里的每个文件变成一张卡片，卡片上带着位置信息，可以自由拖拽、缩放、连线。不需要导入导出，不需要数据库，你的文件还在原地，只是多了一层空间化的视图。

```
文件夹 ──扩展为──→ 白板（添加位置信息）
本地内容文件 ──扩展为──→ 卡片（添加位置信息）
白板本身 ──也可作为──→ 卡片加入其他白板
```

## 核心特性

- **白板 = 文件夹**：一个文件夹对应一块白板，子文件夹对应子白板，层层嵌套
- **卡片 = 文件**：Markdown / 纯文本 / 图片直接渲染为卡片，双击即可编辑
- **卡片连线**：右键拖拽即可在卡片间建立关联，梳理思路
- **看板视图**：在白板上叠加多列看板，拖拽卡片排序
- **白板即卡片**：任意白板都能作为卡片加入另一块白板
- **本地优先**：所有数据都是你磁盘上的普通文件和 `board.json`，无云端依赖
- **撤销 / 重做**：内置历史记录管理

## 技术栈

React 18 · TypeScript 5 · Zustand 4 · TailwindCSS 3 · Vite 5 · Electron 28 · Milkdown 7

## 快速开始

环境要求：Node.js 18+、npm 9+

```bash
# 安装依赖
npm install

# 启动 Electron 开发模式（推荐，功能完整）
npm run electron:dev

# 启动 Web 开发模式（仅浏览器，无文件系统能力）
npm run dev

# 类型检查
npm run typecheck
```

## 打包

```bash
# 生成图标 + 构建前端 + 打包桌面安装包
npm run electron:build
```

产物输出到 `release/` 目录（Windows 为 NSIS 安装包，macOS 为 dmg，Linux 为 AppImage）。

## 目录结构

```
├── electron/          # Electron 主进程与 preload 安全桥接
├── src/
│   ├── components/    # Board / Card / Sidebar / Settings 等 UI 组件
│   ├── hooks/         # 视口、拖拽、框选、连线、缩放等交互 hook
│   ├── stores/        # 白板数据、UI 状态、设置、历史记录
│   ├── services/      # 文件系统、白板加载/保存、Electron IPC
│   ├── utils/         # 位置计算、碰撞检测、路径处理、图标
│   └── types/         # 类型定义
├── scripts/           # 图标生成等辅助脚本
├── docs/              # 产品介绍与设计文档
└── AGENTS.md          # 开发规范（模块划分与贡献约定）
```

## 数据格式

每块白板对应一个文件夹，元数据保存在其中的 `board.json`：

```json
{
  "cards": [{ "name": "笔记.md", "type": "markdown", "x": 100, "y": 100 }],
  "kanbans": [{ "id": "kanban-001", "title": "任务看板", "cardNames": [] }],
  "links": [{ "id": "link-001", "fromCard": "笔记.md", "toCard": "图片.png" }],
  "viewport": { "x": 0, "y": 0, "zoom": 1 }
}
```

## 参与贡献

欢迎提交 Issue 和 Pull Request。提交代码前请先阅读 [AGENTS.md](AGENTS.md)，其中说明了项目的模块划分与"先查现有实现、不重复造轮子"的开发约定。

## 许可证

[MIT](LICENSE)
