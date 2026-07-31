---
name: privchat-style
description: 项目设计系统与样式规范：暗色模式（class 切换 + useDarkMode）、渐变主色、lucide 图标、Avatar/Lightbox 共享组件、按钮/输入框/对话框/气泡标准样式、动画约定。当用户提到样式、配色、暗色、主题、图标、按钮、对话框、动画、新 UI 组件时使用。
---

# PrivChat 设计系统

新写任何 UI 必须遵守本规范，保持视觉统一。Tailwind 4 + `cn()`（lib/utils.ts）。

## 1. 配色体系

- **灰阶**：全部用 `zinc`（不用 gray/neutral）。
- **主色**：蓝紫渐变 `bg-gradient-to-br from-blue-500 to-indigo-600`，hover 加深 `hover:from-blue-600 hover:to-indigo-700`。纯色主色用 `blue-600`（小按钮/链接），暗色下文字链接用 `dark:text-blue-400`。
- **语义色**：在线 `bg-green-500`、未读/错误 `bg-red-500`、@提及 `amber-400`、群主标签 `bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-400`。
- **背景层级**（亮→暗）：
  - 页面底：`bg-zinc-100 dark:bg-zinc-950`
  - 面板/侧栏/卡片：`bg-white dark:bg-zinc-900`
  - 消息滚动区：`bg-zinc-50 dark:bg-zinc-950`
  - hover 态：`hover:bg-zinc-50 dark:hover:bg-zinc-800(/60)`
  - 选中态：`bg-blue-50 dark:bg-blue-950/40`
- **边框**：`border-zinc-200 dark:border-zinc-800`；输入框 `border-zinc-300 dark:border-zinc-700`。
- **文字**：主 `text-zinc-900 dark:text-zinc-100`，次 `text-zinc-500 dark:text-zinc-400`，弱 `text-zinc-400 dark:text-zinc-500`。

## 2. 暗色模式

- 切换方式：class 模式，globals.css 里有 `@custom-variant dark (&:where(.dark, .dark *))`，`dark:` 变体跟随 `<html class="dark">`。
- 状态管理：`lib/useDarkMode.ts`（localStorage `theme` 键 + class 切换）；`app/layout.tsx` body 内有内联脚本防刷新闪白，不要删。
- **每个新组件必须同时写亮暗两套类**。不允许只写亮色（会出现在暗色下白块）。检查项：背景、文字、边框、hover、占位符 `placeholder:text-zinc-400 dark:placeholder:text-zinc-500`。
- **games/ 子应用例外**：games/ 不用这套 class 暗色，是独立双主题（`<html data-theme="office">` + `useTheme()` + CSS 变量 token，用于「老板键」伪装）。勿把主站 `dark:` 类套到 games/ 组件，见 privchat-games「老板键 / 伪装双主题系统」节。

## 3. 图标

- 一律 **lucide-react**，禁止用 emoji 当图标（📎🎤✕ 已被替换，不要回退）。
- 尺寸约定：工具栏按钮 `h-4.5 w-4.5`，气泡旁小浮钮 `h-3.5 w-3.5`，空状态大图标 `h-12 w-12`。
- 图标按钮标准样式：
  ```tsx
  className="rounded-lg p-2 text-zinc-500 transition-colors hover:bg-zinc-100 hover:text-zinc-700 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
  ```
  配 `title="中文提示"`。

## 4. 共享组件（复用，不要重造）

- **Avatar**（components/Avatar.tsx）：按名字 hash 的 8 色渐变字母头像。`size`: xs(6) / sm(8) / md(10) / lg(16)。所有"字母头像"场景统一用它。
- **Lightbox**（components/Lightbox.tsx）：图片点击放大，遮罩关闭 + ESC。图片消息/大图预览都用它。

## 5. 标准控件样式

- **主按钮**：`rounded-lg(或xl) bg-gradient-to-br from-blue-500 to-indigo-600 px-4 py-2 text-white transition-all hover:from-blue-600 hover:to-indigo-700 active:scale-95 disabled:opacity-40`
- **次按钮**：`rounded-lg px-4 py-2 text-zinc-500 transition-colors hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800`
- **危险按钮**：`rounded-lg border border-red-200 py-2 text-sm text-red-500 hover:bg-red-50 dark:border-red-900/50 dark:hover:bg-red-950/40`
- **输入框**：`rounded-lg border border-zinc-300 bg-transparent px-3 py-2 text-zinc-900 outline-none transition-shadow focus:ring-2 focus:ring-blue-500 dark:border-zinc-700 dark:text-zinc-100`
- **对话框**：遮罩 `fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm animate-fade-in`；卡片 `w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl animate-zoom-in dark:bg-zinc-900`，点遮罩关闭 + 卡片 `e.stopPropagation()`，右上角 X 图标按钮。
- **徽标**：未读 `rounded-full bg-red-500 px-1.5 py-0.5 text-xs text-white min-w-5 text-center leading-none`（99+ 封顶）；已选标签 `rounded-full bg-blue-100 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300`。

## 6. 聊天气泡

- 自己：`bg-gradient-to-br from-blue-500 to-indigo-600 text-white rounded-br-sm`
- 对方：`bg-white border border-zinc-200 text-zinc-900 rounded-bl-sm dark:bg-zinc-800 dark:border-zinc-700 dark:text-zinc-100`
- 公共：`rounded-2xl px-3 py-2 text-sm break-words shadow-sm`，容器 `max-w-[65%]`。
- hover 操作浮钮（引用 Reply / 撤回 Undo2）：`rounded-md p-1.5 text-zinc-400 hover:bg-zinc-200 hover:text-zinc-600 dark:hover:bg-zinc-700 dark:hover:text-zinc-300` + 父容器 `animate-fade-in`。

## 7. 动画（globals.css 已定义，直接用类名）

- `animate-fade-in-up`：新消息进入（只加给列表最后一项，避免全列表动）。
- `animate-zoom-in`：对话框/弹出层进入。
- `animate-fade-in`：遮罩、hover 浮层。
- `typing-dot`（三个点 + 依序 delay）：正在输入指示。
- 加载 spinner：`<Loader2 className="h-3.5 w-3.5 animate-spin" />`。
- 交互反馈：hover 用 `transition-colors`；可点按钮加 `active:scale-95`（`transition-all`）。
- 滚动条已全局美化（6px 圆角，暗色自动反白），不要再写 scrollbar 样式。

## 8. 其他约定

- 消息区日期分隔条：`flex items-center gap-3` + 两条 `h-px flex-1 bg-zinc-200 dark:bg-zinc-800` + 中间文字「今天/昨天/x月x日」。
- 在线状态点：`rounded-full bg-green-500 border-2 border-white dark:border-zinc-900`（border 色跟随所在面板底色）。
- 顶栏毛玻璃：`sticky top-0 z-10 bg-white/80 backdrop-blur-md dark:bg-zinc-900/80` + 底边框。
- UI 文案一律中文。
- 写完验证：`pnpm tsc --noEmit && pnpm lint`。
