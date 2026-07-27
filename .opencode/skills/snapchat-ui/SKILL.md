---
name: snapchat-ui
description: 前端组件结构与样式约定：ChatApp/ChatWindow/MessageBubble/MessageInput 职责划分、Tailwind + cn()、lib/types.ts 共享类型、中文文案、浮层 createPortal 渲染约定、ESLint 常见错误规避。当用户提到组件、UI、样式、新页面、前端、气泡、输入框、弹窗、浮层时使用。
---

# SnapChat 前端约定

## 组件结构（components/）
- **ChatApp.tsx**（"use client"，顶层）：会话列表状态、在线状态 Set、socket 全局事件（message:new 更新列表/未读数、presence、recalled 同步列表预览）。布局 = 左侧 320px 会话栏 + 右侧聊天区。持有 activeId，选中时清零该会话 unreadCount。
- **ConversationList.tsx**：纯展示。预览规则：撤回 > [图片]/[文件]/[语音] > 文本；群聊非本人消息加 `名字: ` 前缀。未读角标 99+ 封顶。
- **ChatWindow.tsx**（最重）：消息加载（cursor 分页）、socket 事件（message:new 追加、typing、read:update、recalled）、发送/撤回/回复、已读回执（lastOwnId + readByAll）、搜索（searchQ 走 API）。`key={active.id}` 由父组件传入以在切换会话时重置状态。
- **MessageBubble.tsx**：气泡 + hover 显示 回复/撤回 按钮 + MessageContent 按 type 渲染（img/audio/文件卡片/文本）。
- **MessageInput.tsx**：textarea（Enter 发送/Shift+Enter 换行/输入法 isComposing 保护）、typing 事件（1.5s 防抖）、附件上传、MediaRecorder 录音。
- **NewChatDialog.tsx**：搜索用户（300ms 防抖）、单选=dm 多选=group。

## 样式
- Tailwind 4，工具函数 `cn()`（`lib/utils.ts`，clsx + tailwind-merge）。
- **具体配色/暗色/图标/控件/动画规范见 snapchat-style skill**，写 UI 前先加载它。
- 图标一律 lucide-react；字母头像用 components/Avatar.tsx；图片预览用 components/Lightbox.tsx。
- 每个组件必须同时写亮/暗两套类（`dark:` 变体，class 模式）。
- 消息容器最大宽度 `max-w-[65%]`；滚动容器 `flex-1 overflow-y-auto`。
- UI 文案一律中文。

## 共享类型
`lib/types.ts`：UserLite / AttachmentDTO / MessageDTO / ConversationDTO。新增字段时先改这里。MessageDTO 有可选 `pending`（乐观更新标记）。

## 浮层/弹窗组件渲染约定
凡是 `position: fixed` 的浮层（Dialog、Lightbox、右键菜单、ActionSheet、HoverCard），必须用 `createPortal(jsx, document.body)` 挂到 body，**不要**内联渲染在消息气泡/列表项内部。
- 原因：最新消息外层有 `animate-fade-in-up`（`transform: translateY` + `animation-fill-mode: both`，见 `globals.css`），transform 会让该元素成为 fixed 子元素的**包含块**，导致遮罩不再铺满视口，还被滚动容器 `overflow-y-auto` 裁剪。合并转发消息永远是最后一条，所以内联 Dialog 必然显示异常。
- 现有正确实现参考：`components/Lightbox.tsx`、`MessageContextMenu.tsx`、`MessageActionSheet.tsx` 均 `createPortal(..., document.body)`。

## 滚动与状态细节（ChatWindow）
- `stickBottom` ref 记录是否贴底：新消息到达时仅当贴底才 `scrollToBottom`。
- 加载更早消息：记录 scrollHeight，prepend 后恢复 `scrollTop = 新scrollHeight - 旧scrollHeight`。
- `onScroll`：`scrollTop < 60` 触发 loadOlder。

## ESLint 常见错误（本项目踩过，写代码时直接规避）
1. **禁止 `any`**（`@typescript-eslint/no-explicit-any`）：socket ack 回调参数写明类型，如 `(res: { message?: MessageDTO; error?: string })`；Prisma where 用 `Prisma.MessageWhereInput`。
2. **render 中禁止非纯函数**（如 `Date.now()`）：撤回时限判断放 `onMouseEnter` 等事件 handler 里 setState。
3. **effect 中同步 setState 报错**：异步 fetch 包一层或 `setTimeout(...,0)`。
4. **refs 不能在 render 读写**：`useSocketEvent` 里 `ref.current = handler` 必须放在 `useEffect` 中。
5. 未使用变量是 warning，及时清理 import。
- 验证：`pnpm tsc --noEmit && pnpm lint`。
