---
name: privchat-games
description: games/ 小游戏子应用全栈知识：独立部署架构、双游戏模块化目录、主站 ticket 鉴权流、内部回传 API、欢乐豆体系、游戏引擎（状态机/锁/惰性 tick/托管）、画布笔画协议、E2E 测试模板、pnpm workspace 等常见坑。当用户提到游戏、games、你画我猜、画猜、斗地主、欢乐豆、低保、ticket、子应用、回合、画板、猜词、出牌、叫地主时使用。
---

# PrivChat 小游戏子应用（games/）

## 架构决策
- games/ 是**独立部署的 Next.js + Socket.io 子应用**：独立 package.json/pnpm-lock/Dockerfile/端口 3100，不进根 pnpm workspace（有自带 `games/pnpm-workspace.yaml`）。
- 同域名接入：`next.config.ts` 设 `basePath: "/games"` + `turbopack.root`；nginx `location /games/` 用**变量式 proxy_pass 保留完整 URI（不剥前缀）**；socket path 固定 `/games/socket.io`。
- **单副本约束**：游戏串行锁在进程内存（`src/lib/lock.ts` 的 `withGameLock`），多副本会并发错乱；扩容前需把锁挪 Redis（SET NX）。
- 状态全在 Redis，每游戏独立 key 前缀（画猜 `game:{id}`，斗地主 `ddz:{id}`），主站 PostgreSQL 只留 `type:"game"` 消息卡片 JSON + 欢乐豆表。
- 固定暗色主题（zinc 调色板 + `animate-fade-in-up/zoom-in/float-up`），与主站风格同源但独立 `globals.css`。

## 目录结构（双游戏模块化，2026-07 重构）
```
games/src/
  app/            # 仅路由: draw-guess/ doudizhu/ page + api/auth/exchange
  lib/            # 共享层: ticket/redis/socket/cn/sound/emoji/main-api/lock.ts/rooms.ts
  games/
    draw-guess/   # engine.ts store.ts protocol.ts words.ts canvas-draw.ts + components/
    doudizhu/     # cards.ts card-view.ts engine.ts protocol.ts store.ts beans.ts + components/
```
- **铁律：共享层 `lib/` 不得 import 任何游戏专属模块**（曾经 main-api.ts 依赖画猜 GameState，已解耦）；游戏模块可 import lib/。
- 新游戏照 doudizhu 模式建 `src/games/<name>/`，socket 事件用 `<prefix>:*` 命名空间，Redis key 用 `<prefix>:{gameId}`。

## 鉴权流（主站 → games）
1. 主站 `POST /api/games/session`（body 必须带 `gameType`，zod enum）创建 `type:"game"` 消息卡片，**gameId = message.id**；该路由必须复刻 socket 发消息副作用：`conversation.updatedAt` + 发送者 `lastReadAt` + **reopenClosedConversation** + 广播 `message:new`。
2. 成员 `POST /api/games/session/[id]/ticket` → `lib/game-ticket.ts` 签发 HMAC-SHA256 一次性 ticket（60s，payload：`uid/cid/gameId/sid/gameType/name/avatarUrl/exp`），按 gameType 映射 URL 路径（`/draw-guess` | `/doudizhu`），**ticket 在 url 的 query 里**。
3. games `POST /games/api/auth/exchange` 校验 ticket → **按 ticket.gameType 分支创建对应游戏大厅 state** → 发 6h HttpOnly `game_session` cookie（含 gameType）。
4. socket 握手：`server.ts` `io.use` 解析 cookie，`socket.data.player` 即身份；各 ddz handler 校验 `player.gameType === "doudizhu"`。
- 环境变量（主站与 games **必须一致**）：`GAME_TICKET_SECRET`、`GAME_INTERNAL_SECRET`；主站 `NEXT_PUBLIC_GAMES_URL` 本地=`http://localhost:3100/games`、内网同域=`/games`；games `MAIN_API_URL=http://app:3000`（容器内）/ `http://localhost:3000`（本地）。

## 新增一款游戏的主站接入点（checklist）
1. `lib/types.ts`：`GameCardContent.gameType` 联合类型 + `GAME_TYPE_NAMES` 加名称；按需加卡片字段。
2. `app/api/games/session/route.ts`：zod enum 加 gameType。
3. `app/api/games/session/[id]/ticket/route.ts`：gameType → 页面路径映射。
4. `components/MessageInput.tsx`：GAME_LIST 加入口；`GameCard.tsx`/`ConversationList.tsx` 按类型渲染。
5. `app/api/internal/game-result/route.ts`：zod 加可选卡片字段。
6. games 端：`src/games/<name>/` + `app/<name>/page.tsx` + `server.ts` 注册事件 + exchange 分支。

## 回传（games → 主站）
- games 调 `POST {MAIN_API_URL}/api/internal/game-result`，头 `x-internal-secret`（`timingSafeEqual` 校验，games 侧封装在 `lib/main-api.ts` 的 `reportToMain`，带 1 次重试）。
- 主站更新卡片 JSON（`waiting→playing→finished/cancelled`）并广播**轻量** `message:edited` payload `{ messageId, conversationId, content, editedAt: null }`。
- 卡片 content 即 `GameCardContent`（lib/types.ts）：status/starterId/starterName/answer/scores/rounds + 斗地主扩展 multiplier/landlordId/landlordName。

## 欢乐豆体系（斗地主，主站 DB）
- 模型：`User.beans`（默认 10000，migration 自动回填老用户）+ `BeanTransaction` 账本（`idempotencyKey @unique`，格式 `settle:{gameId}:{uid}` / `relief:{uid}:{date}:{n}`）。
- 内部 API（`x-internal-secret`，共享校验在 `lib/internal-auth.ts`）：
  - `GET /api/internal/beans/balance?uids=` → 余额 + 当日剩余低保次数。
  - `POST /api/internal/beans/relief { uid }` → **领取时余额<1000 才给** +4000，每日 2 次（行锁 + 幂等键防并发双领）。
  - `POST /api/internal/beans/settle { gameId, deltas }` → 单事务：`SELECT ... FOR UPDATE` 锁用户行 → 负 delta 按余额封顶 → **有负 delta 时正 delta 从实收池分配（all-human Σ=0 守恒）；无负 delta（人机局真人纯赢）按原值发放** → 写账本+更新余额；**按 gameId 幂等，重放返回 duplicate 不重复扣款**（reportToMain 有重试，必须幂等）。
- 结算规则：底分 100 × 倍数（抢地主×2/炸×2/春天×2，封顶 64）；地主赢拿两家、输赔两家。

## 斗地主人机（bot.ts / ai-bot.ts，2026-07 新增）
- `DdzPlayer.bot?: "simple" | "ai"`，uid 固定 `bot:{seat}`，永远 online，无 DB 账号；`isBotUid()` 判断。**仅发起人**可 `ddz:add-bot/remove-bot`（lobby 阶段，最多 2 个 = `MAX_BOTS`），人机虚拟余额 10000 纯展示。
- **调度**：人机没有 socket，`engine.ts` 在 `mutateDdz` 出口 `scheduleBot` 挂定时器（叫牌 0.8s+/出牌 1s+ 随机拟人延迟）回调锁内行动；**timer 带 `status:seat:endsAt` key，同 key 不重排**（否则客户端 ping 会把人机 timer 永远推迟 → 牌局卡死，修过这个 bug）。
- 简单人机：叫牌按手牌强度打分（王/2/炸弹加权），出牌复用 `autoPlay`。
- AI 人机（`ai-bot.ts`）：env `DDZ_AI_BASE_URL/API_KEY/MODEL`（OpenAI 兼容），fetch 调 chat/completions + **tool_choice 强制工具调用**（`play_cards`/`bid`），8s 超时；结果过 `hasCards/analyze/canBeat` 校验，**任何失败降级简单人机**。**未配置时 `handleAddBot` 直接拒绝 ai 等级**（客户端经 `GET /games/api/config` 拿 `{aiBot}` 禁用按钮），不再静默降级入座。
- **DeepSeek v4 坑**：v4-flash/v4-pro 是思考模型，`tool_choice` 强制指定函数报 `Thinking mode does not support this tool_choice`；请求体必须带 `thinking: {type:"disabled"}`（代码按 baseURL 含 "deepseek" 自动加）。模型 ID 全小写（`deepseek-v4-flash`），用 `GET /models` 可查可用列表。
- 结算：`finishLocked` 把 bot delta 从 `settleBeans` 过滤（真人 DB 正常结算），人机盈亏以虚拟 balanceAfter 合并进 `SettleInfo.applied` 展示；**真人子集不守恒是预期**（人机赢=蒸发、输=凭空）。
- 坑：`handleDisconnect` 的 `anyOnline` 必须排除 bot（否则全员离线结束逻辑失效）；`refreshBalances`/`fetchBalances` 跳过 bot uid。

## 斗地主引擎（games/src/games/doudizhu/）
- `cards.ts` 纯函数牌型库：14 种牌型 analyze/canBeat/findBeat（最小压牌提示）/autoPlay（托管）；牌编码 = 花色前缀(S/H/C/D)+点数，小王 XJ 大王 BJ。
- 状态机：`lobby → bidding(叫/抢 15s) → playing(出牌 30s) → finished`；3 座位先到先得，其余旁观；入座校验余额≥100（实时调 balance API）。
- **手牌隐私**：sanitize 只发牌数，手牌走 `userRoom(uid)` 定向 `ddz:hand`（重连 ack 也带）。
- **托管**：出牌超时/断线自动 trustee（自由出牌出最小单张，跟牌 findBeat 压不了就不出）；叫/抢超时自动不叫/不抢，全不叫重发牌。
- 全员离线：lobby 删房间报 cancelled；**牌局中直接 finish 且不结算欢乐豆**。
- 结算：引擎算原始 deltas → `beans.ts settleBeans` 拿实际生效值 → 更新余额快照 → 广播 `ddz:settled` + reportToMain（scores 存豆盈亏）。

## 画猜引擎（games/src/games/draw-guess/engine.ts）
- `mutateGame / tickLocked / 惰性超时 / 客户端 3s ping 驱动`，与 ddz 同一模式（`mutateDdz`）。
- 状态机：`lobby → playing(picking 20s / drawing 90s / roundEnd 5s) → finished`；画者断线立即 endRound。
- 计分：猜中 = 10 + 剩余秒数，**首猜 +5**，画者每有一人猜中 +10；stats 结算称号（神笔马良/最强大脑/抽象大师）。

## 画布笔画协议（DrawCanvas）
- 60ms `flush` 打包 chunk stroke；**chunk 尾点留作下一 chunk 种子点**闭合线段（"画快断线"根因）。pointerdown 重置、pointerup 清空种子。
- `pointermove` 用 `getCoalescedEvents()`；服务端 `MAX_POINTS_PER_STROKE=600`。
- **resize 白屏坑**：`sizeTick` state 在 syncSize 时自增并加入重绘 effect 依赖。
- 轮末回放：客户端在 `game:strokes-clear` 快照 strokes 到 `lastRoundStrokes`，`ReplayCanvas` 匀速重放。

## E2E 测试模板要点（/tmp 下 *.mjs，用完即弃）
- 依赖解析：`createRequire(主站或 games 的 package.json)` 拿 `socket.io-client`/`@prisma/client`；脚本用 `.mts` 后缀（顶层 await）。
- 主站登录：GET `/api/auth/csrf` → POST `/api/auth/callback/credentials`（**同一 cookie jar**，redirect:manual）→ session cookie。
- 主站 socket：path `/api/socket`（非默认，错连得 **308**）；games socket：path `/games/socket.io` + `extraHeaders.cookie` 带 `game_session`。
- **先注册所有事件监听，再触发动作**。
- ping 定时器 1s 一次驱动 tickLocked，否则超时阶段永不推进。
- 画猜断言点：join ack 带 state/strokes、round-summary 的 gains、finished 的 scores/titles、主站卡片终态。
- 斗地主断言点：take-seat/start ack、`ddz:settled` 的 Σdelta=0、DB `User.beans == balanceAfter`、账本幂等（settle 重放 duplicate）、低保阈值与日上限、卡片 multiplier/landlordId。
- 测试账号：alice/bob/carol@test.com（均 123456），斗地主需 3 人。

## 常见坑
1. **pnpm 爬根 workspace**：在 games/ 里 `pnpm add` 会爬根 `pnpm-workspace.yaml` → turbopack 报错。修复：`rm -rf node_modules && pnpm install --ignore-workspace`；根治：`games/pnpm-workspace.yaml`（勿删）。
2. **tsx 残留进程跑旧代码**：kill pnpm wrapper 杀不掉 tsx 孙进程；`lsof -i :3100 -sTCP:LISTEN` 找真实 PID 再 kill。
3. **migrate dev 后主站 dev server 报 500**：跑着的 dev server 内存里是旧 Prisma client，新模型/字段 undefined → `touch server/index.ts` 触发 tsx watch 重启。
4. 本地联调必须**主站 :3000 与 games :3100 同时跑**（exchange 只换 cookie，回传/余额都调主站 API）。
5. dev server 跑着时 `next build` 会覆盖 `.next`，build 后 dev 异常就重启。

## 关键文件
- 主站：`lib/game-ticket.ts`、`lib/internal-auth.ts`、`app/api/games/session/route.ts`、`app/api/games/session/[id]/ticket/route.ts`、`app/api/internal/game-result/route.ts`、`app/api/internal/beans/{balance,relief,settle}/route.ts`、`components/GameCard.tsx`、`components/MessageInput.tsx`（GAME_LIST 入口）
- games：`server.ts`（事件 wiring）、`src/lib/{lock,rooms,main-api,ticket}.ts`（共享层）、`src/games/draw-guess/`（engine/store/protocol/words + components）、`src/games/doudizhu/`（cards/engine/protocol/store/beans + components）
- 部署：`nginx.conf`（/games/ location）、三套 compose 的 games 服务、`scripts/build-offline-images.sh`（games.tar）
