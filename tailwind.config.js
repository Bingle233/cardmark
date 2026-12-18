/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        // 柔和奶油风主色调 — 值由 CSS 变量控制，支持多主题切换
        cream: {
          50: 'var(--cream-50)',
          100: 'var(--cream-100)',
          200: 'var(--cream-200)',
          300: 'var(--cream-300)',
          400: 'var(--cream-400)',
          500: 'var(--cream-500)',
        },
        // 温暖强调色
        primary: {
          50: 'var(--primary-50)',
          100: 'var(--primary-100)',
          200: 'var(--primary-200)',
          300: 'var(--primary-300)',
          400: 'var(--primary-400)',
          500: 'var(--primary-500)',
          600: 'var(--primary-600)',
          700: 'var(--primary-700)',
          800: 'var(--primary-800)',
          900: 'var(--primary-900)',
        },
        // 卡片类型色
        type: {
          text: 'var(--type-text)',
          markdown: 'var(--type-markdown)',
          image: 'var(--type-image)',
          board: 'var(--type-board)',
          kanban: 'var(--type-kanban)',
        },
        // 标题栏背景色
        header: {
          text: 'var(--header-text)',
          markdown: 'var(--header-markdown)',
          image: 'var(--header-image)',
          board: 'var(--header-board)',
          kanban: 'var(--header-kanban)',
        },
        // 卡片内容区背景（替代死白）
        'card-content': 'var(--card-content-bg)',
        // 卡片边框颜色
        'card-border': 'var(--card-border-color)',
        // UI元素边框颜色（标题栏、侧边栏、工具栏等）
        'ui-border': 'var(--ui-border-color)',
        // 危险色（替代硬编码 red）
        danger: {
          50: 'var(--danger-50)',
          100: 'var(--danger-100)',
          400: 'var(--danger-400)',
          500: 'var(--danger-500)',
          600: 'var(--danger-600)',
        },
        // 成功色（替代硬编码 green）
        success: {
          50: 'var(--success-50)',
          400: 'var(--success-400)',
          500: 'var(--success-500)',
        },
      },
      borderWidth: {
        'card': 'var(--card-border-width)',
        'header': 'var(--header-border-width)',
      },
      // 阴影也改用 CSS 变量，暗色模式使用黑色阴影
      boxShadow: {
        'card': '0 1px 3px rgba(var(--shadow-color-rgb), 0.08), 0 1px 2px rgba(var(--shadow-color-rgb), 0.04)',
        'card-hover': '0 8px 24px rgba(var(--shadow-color-rgb), 0.12), 0 2px 8px rgba(var(--shadow-color-rgb), 0.08)',
        'card-selected': '0 0 0 2px var(--selection-ring), 0 8px 24px rgba(var(--shadow-color-rgb), 0.12)',
        'dropdown': '0 4px 16px rgba(var(--shadow-color-rgb), 0.12)',
        'preview': '0 12px 40px rgba(var(--shadow-color-rgb), 0.15)',
      },
      borderRadius: {
        'card': 'var(--card-radius)',
        'card-sm': 'var(--card-radius-sm)',
      },
    },
  },
  plugins: [
    require('@tailwindcss/typography'),
  ],
}
