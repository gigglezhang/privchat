---
name: snapchat-games
description: games/ 小游戏子应用全栈知识：独立部署架构、主站 ticket 鉴权流、内部回传 API、游戏引擎（状态机/锁/惰性 tick）、画布笔画协议、E2E 测试模板、pnpm workspace 等常见坑。当用户提到游戏、games、你画我猜、画猜、ticket、子应用、回合、画板、猜词时使用。
---

# SnapChat 小游戏子应用（games/）

## 架构决策
- games/ 是**独立部署的 Next.js + Socket.io 子应用**：独立 package.json/pnpm-lock/Dockerfile/端口 3100，不进根 pnpm workspace（有自带 `games/pnpm-workspace.yaml`）。
- 同域名接入：`next.config.ts` 设 `basePath: "/games"` + `turbopack.root`；nginx `location /games/` 用**变量式 proxy_pass 保留完整 URI（不剥前缀）**；socket path 固定 `/games/socket.io`。
- **单副本约束**：游戏串行锁在进程内存（`withGameLock`），多副本会并发错乱；扩容前需把锁挪 Redis（SET NX）。
- 状态全在 Redis（`game:{id}` 状态 JSON + `game:{id}:strokes` 笔画 list），主站 PostgreSQL 只留 `type:"game"` 消息卡片 JSON，零 migration。
- 固定暗色主题（zinc 调色板 + `animate-fade-in-up/zoom-in/float-up`），与主站风格同源但独立 `globals.css`。

## 鉴权流（主站 → games）
1. 主站 `POST /api/games/session`（body 必须带 `gameType`）创建 `type:"game"` 消息卡片，**gameId = message.id**；该路由必须复刻 socket 发消息副作用：`conversation.updatedAt` + 发送者 `lastReadAt` + **reopenClosedConversation**（closedAt≤消息时间的成员置 null 并逐个推 `conv:state`）+ 广播 `message:new`。
2. 成员 `POST /api/games/session/[id]/ticket` → `lib/game-ticket.ts` 签发 HMAC-SHA256 一次性 ticket（60s，payload：`uid/cid/gameId/sid/name/avatarUrl/exp`），返回 `{ url }`，**ticket 在 url 的 query 里**。
3. games `POST /games/api/auth/exchange` 校验 ticket → 发 6h HttpOnly `game_session` cookie（HMAC session token）→ 首次兑换时 `createState` 建大厅。
4. socket 握手：`server.ts` `io.use` 解析 cookie 中的 `game_session`，`socket.data.player` 即身份。
- 环境变量（主站与 games **必须一致**）：`GAME_TICKET_SECRET`、`GAME_INTERNAL_SECRET`；主站 `NEXT_PUBLIC_GAMES_URL` 本地=`http://localhost:3100/games`、内网同域=`/games`；games `MAIN_API_URL=http://app:3000`（容器内）/ `http://localhost:3000`（本地）。

## 回传（games → 主站）
- games 调 `POST {MAIN_API_URL}/api/internal/game-result`，头 `x-internal-secret`（`timingSafeEqual` 校验）+ zod 校验 body。
- 主站更新卡片 JSON（`waiting→playing→finished/cancelled`）并广播**轻量** `message:edited` payload `{ messageId, conversationId, content, editedAt: null }`。
- 卡片 content 即 `GameCardContent`（lib/types.ts）：status/starterId/starterName/answer/scores/rounds。

## 游戏引擎（games/src/lib/engine.ts）
- `mutateGame(io, gameId, fn)`：`withGameLock` → `loadState` → `tickLocked`（推进超时阶段）→ 执行业务 fn。所有 handler 走它，禁止绕开锁直接改状态。
- **惰性超时**：无 setTimeout 定时器；阶段超时由下一次任意事件触发 `tickLocked` 推进（容差 `TICK_TOLERANCE=2s`），客户端每 3s `game:ping` 驱动。提示阈值（剩 60s/30s）也在 tickLocked 里检测并广播。
- 状态机：`lobby → playing(picking 20s / drawing 90s / roundEnd 5s) → finished`；画者断线立即 endRound，全员离线 finish/删大厅。
- 房间：`gameRoom(gameId)` 房间广播；`userRoom(uid)` 定向推送（round-private 的 choices/word 只发画者）。
- 广播顺序：先 `saveState` 再 `broadcastState`；round-summary 在 `endRoundLocked` 统一组装（超时/全猜中/画者掉线三路径全覆盖）。
- 计分：猜中 = 10 + 剩余秒数，**首猜 +5**，画者每有一人猜中 +10；`stats`（drawGain/fastestMs/zeroRounds）结算时算称号（神笔马良/最强大脑/抽象大师，满足条件才发）。

## 画布笔画协议（DrawCanvas）
- 60ms `flush` 把累计点打包成一个 chunk stroke 发送；**chunk 尾点留作下一 chunk 种子点**闭合线段——否则快画时 chunk 间出现缺口（"画快断线"的根因）。pointerdown 重置、pointerup 清空种子。
- `pointermove` 用 `getCoalescedEvents()` 批量采样；服务端 `MAX_POINTS_PER_STROKE=600`（`store.ts isValidStroke` 校验点数/坐标/颜色格式）。
- **resize 白屏坑**：容器尺寸变化（如提示条出现）→ ResizeObserver 重置画布但重绘 effect 依赖未变不执行 → 白屏。修复模式：`sizeTick` state 在 syncSize 时自增并加入重绘 effect 依赖。
- 轮末回放：客户端在 `game:strokes-clear` 时把当前 strokes 快照到 `lastRoundStrokes`（纯客户端，零服务端改动），`ReplayCanvas` 压缩时长匀速重放。

## E2E 测试模板要点（/tmp 下 *.mjs，用完即弃）
- 依赖解析：`createRequire(games/package.json)` 拿 `socket.io-client`。
- 主站登录：GET `/api/auth/csrf` → POST `/api/auth/callback/credentials`（**同一 cookie jar**，redirect:manual）→ session cookie。
- 主站 socket：path `/api/socket`（非默认，错连得 **308**）；games socket：path `/games/socket.io` + `extraHeaders.cookie` 带 exchange 拿到的 `game_session`。
- **先注册所有事件监听，再触发动作**（start/pick-word 的广播可能先于监听器注册到达，round-private 踩过）。
- ping 定时器 1s 一次驱动 tickLocked，否则选词/回合超时永不推进。
- 断言点：join ack 带 state/strokes、round-summary 的 gains/drawerGain、finished 的 scores/titles、主站卡片 content 最终状态。

## 常见坑
1. **pnpm 爬根 workspace**：在 games/ 里 `pnpm add` 会爬根 `pnpm-workspace.yaml`，把 next 链到根 node_modules → turbopack 报 "workspace root / files outside project"。修复：`rm -rf node_modules && pnpm install --ignore-workspace`；根治：`games/pnpm-workspace.yaml`（已存在，勿删）。
2. **tsx 残留进程跑旧代码**：kill pnpm wrapper 杀不掉 tsx 孙进程；`lsof -i :3100 -sTCP:LISTEN` 找真实 PID 再 kill，否则"改了不生效"且新旧代码混杂。
3. **端口冲突报 "Another next dev server is already running"**：按提示 PID kill；注意它可能把主站 :3000 进程误报出来，kill 前先 `ps -p <pid> -o command` 确认身份。
4. 本地联调必须**主站 :3000 与 games :3100 同时跑**（exchange 只换 cookie，回传调主站 API）。

## 关键文件
- 主站：`lib/game-ticket.ts`、`app/api/games/session/route.ts`、`app/api/games/session/[id]/ticket/route.ts`、`app/api/internal/game-result/route.ts`、`components/GameCard.tsx`、`components/MessageInput.tsx`（GAME_LIST 弹层入口）
- games：`server.ts`（事件 handler）、`src/lib/engine.ts`（状态机）、`src/lib/store.ts`（Redis+锁+校验）、`src/lib/protocol.ts`（共享类型+sanitize）、`src/lib/words.ts`（词库元数据 cat/hint）、`src/components/DrawGuessClient.tsx`（事件装配）、`DrawCanvas.tsx`、`GameView.tsx`
- 部署：`nginx.conf`（/games/ location）、三套 compose 的 games 服务、`scripts/build-offline-images.sh`（games.tar）
