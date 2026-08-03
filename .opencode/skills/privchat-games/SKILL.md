---
name: privchat-games
description: games/ 小游戏子应用全栈知识：独立部署架构、多游戏模块化目录、主站 ticket 鉴权流、内部回传 API、欢乐豆体系、游戏引擎（状态机/锁/惰性 tick/托管）、游戏 AI（LLM tool-call/视角隔离/降级）、机密信息分阶段脱敏、画布笔画协议、老板键伪装双主题（data-theme/OfficeChrome/术语文典）、E2E 测试模板、pnpm workspace 等常见坑。当用户提到游戏、games、你画我猜、画猜、斗地主、谁是卧底、卧底、spy、白板、发言、投票、伪装、老板键、摸鱼、换肤、主题、飞书、多维表格、OfficeChrome、推理、AI人机、欢乐豆、低保、ticket、子应用、回合、画板、猜词、出牌、叫地主时使用。
---

# PrivChat 小游戏子应用（games/）

## 架构决策
- games/ 是**独立部署的 Next.js + Socket.io 子应用**：独立 package.json/pnpm-lock/Dockerfile/端口 3100，不进根 pnpm workspace（有自带 `games/pnpm-workspace.yaml`）。
- 同域名接入：`next.config.ts` 设 `basePath: "/games"` + `turbopack.root`；nginx `location /games/` 用**变量式 proxy_pass 保留完整 URI（不剥前缀）**；socket path 固定 `/games/socket.io`。
- **单副本约束**：游戏串行锁在进程内存（`src/lib/lock.ts` 的 `withGameLock`），多副本会并发错乱；扩容前需把锁挪 Redis（SET NX）。
- 状态全在 Redis，每游戏独立 key 前缀（画猜 `game:{id}`，斗地主 `ddz:{id}`，谁是卧底 `spy:{id}`），主站 PostgreSQL 只留 `type:"game"` 消息卡片 JSON + 欢乐豆表。
- 双主题（游戏暗色 + 办公伪装「老板键」，见「老板键 / 伪装双主题系统」节），与主站风格同源但独立 `globals.css`；动画 `animate-fade-in-up/zoom-in/float-up`。

## 目录结构（多游戏模块化，2026-07 重构）
```
games/src/
  app/            # 仅路由: draw-guess/ doudizhu/ spy/ page + api/auth/exchange + api/config
  lib/            # 共享层: ticket/redis/socket/cn/sound/emoji/main-api/lock.ts/rooms.ts/useTheme.ts
  games/
    draw-guess/   # engine.ts store.ts protocol.ts words.ts canvas-draw.ts + components/
    doudizhu/     # cards.ts card-view.ts office.ts engine.ts protocol.ts store.ts beans.ts bot.ts ai-bot.ts + components/(含 OfficeHand.tsx)
    spy/          # engine.ts store.ts protocol.ts words.ts ai-bot.ts + components/   (谁是卧底)
games/scripts/    # spy-e2e.ts 等正式 E2E 脚本（pnpm e2e:spy）
```
- **铁律：共享层 `lib/` 不得 import 任何游戏专属模块**（曾经 main-api.ts 依赖画猜 GameState，已解耦）；游戏模块可 import lib/。
- 新游戏照 doudizhu 模式建 `src/games/<name>/`，socket 事件用 `<prefix>:*` 命名空间，Redis key 用 `<prefix>:{gameId}`。

## 鉴权流（主站 → games）
1. 主站 `POST /api/games/session`（body 必须带 `gameType`，zod enum）创建 `type:"game"` 消息卡片，**gameId = message.id**；该路由必须复刻 socket 发消息副作用：`conversation.updatedAt` + 发送者 `lastReadAt` + **reopenClosedConversation** + 广播 `message:new`。
2. 成员 `POST /api/games/session/[id]/ticket` → `lib/game-ticket.ts` 签发 HMAC-SHA256 一次性 ticket（60s，payload：`uid/cid/gameId/sid/gameType/name/avatarUrl/exp`），按 gameType 映射 URL 路径（`/draw-guess` | `/doudizhu` | `/spy`），**ticket 在 url 的 query 里**。
3. games `POST /games/api/auth/exchange` 校验 ticket → **按 ticket.gameType 分支创建对应游戏大厅 state** → 发 6h HttpOnly `game_session` cookie（含 gameType）。
4. socket 握手：`server.ts` `io.use` 解析 cookie，`socket.data.player` 即身份；各游戏 handler 校验 `player.gameType` 与自身匹配（ddz `isDdz()` / spy `isSpy()`）。
- 环境变量（主站与 games **必须一致**）：`GAME_TICKET_SECRET`、`GAME_INTERNAL_SECRET`；主站 `NEXT_PUBLIC_GAMES_URL` 本地=`http://localhost:3100/games`、内网同域=`/games`；games `MAIN_API_URL=http://app:3000`（容器内）/ `http://localhost:3000`（本地）。

## 新增一款游戏的主站接入点（checklist）
1. `lib/types.ts`：`GameCardContent.gameType` 联合类型 + `GAME_TYPE_NAMES` 加名称；按需加卡片字段。
2. `app/api/games/session/route.ts`：zod enum 加 gameType。
3. `app/api/games/session/[id]/ticket/route.ts`：gameType → 页面路径映射。
4. **`lib/game-ticket.ts`**：`GameTicketPayload.gameType` 联合加值（**易漏，不改主站 tsc 直接报错**）。
5. `components/MessageInput.tsx`：GAME_LIST 加入口；`GameCard.tsx`/`ConversationList.tsx` 按类型渲染。
6. `app/api/internal/game-result/route.ts`：zod 加可选卡片字段。
7. games 端：`src/games/<name>/` + `app/<name>/page.tsx` + `server.ts` 注册事件 + exchange 分支 + **`src/lib/ticket.ts` gameType 类型加值** + 若有 AI 则 `app/api/config/route.ts` 加 `<game>AiBot` 字段（客户端据此置灰加人机按钮）。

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

## 游戏 AI（LLM）通用模式（doudizhu/spy 共用，2026-07 抽象）
各游戏 `<game>/ai-bot.ts` 共用一套范式（新游戏照抄 callTool 只改 prompt/env）：
- **callTool tool-call 范式**：OpenAI 兼容 `POST {BASE}/chat/completions` + `tool_choice` 强制指定函数 + 12s `AbortController` 超时；先解 `tool_calls[0].function.arguments`，失败回退正则抓 `content` 里的 JSON；**DeepSeek 思考模型（baseURL 含 "deepseek"）自动加 `thinking:{type:"disabled"}`**（thinking 模式下强制 tool_choice 会报错）。
- **env 约定**：`<GAME>_AI_BASE_URL/API_KEY/MODEL`，可 fallback 它游配置（spy 回退 `DDZ_AI_*`）；`aiConfigured()` 检查三件套。
- **视角隔离铁律（防作弊）**：AI prompt **只含"该玩家自己的信息（自己的手牌/自己的词）+ 公开信息（公开发言史/存活名单）"**，绝不含他人机密词、他人角色、state 机密全量；AI 不知自己阵营（卧底与平民所见相同），推理全基于公开发言，公平不开天眼。写新游戏 AI 先检查这条。
- **reasoning 内部推理字段**：tool args 加 `reasoning` 参数引导思维链（先分析局面/判断是否卧底/如何伪装，再给动作），显著提升伪装与推理质量；**parse 只取动作字段（text/target），reasoning 不广播、不落库、不进 sanitize**，纯模型内部。
- **降级铁律**：未配置/超时/HTTP 错/parse 失败一律返回 `null` → engine 侧兜底（spy：词对→硬编码词库、发言→空串跳过、投票→弃票；ddz：→简单人机）。`aiConfigured()=false` 时 `handleAddBot` **直接拒绝 ai 等级** + config route 返回 false + 客户端按钮置灰，不静默入座。
- **scheduleBot 调度**：人机无 socket，`mutateX` 出口调 `scheduleBot` 挂定时器（0.8~2s 拟人随机延迟）回调行动；**timer 带 `phase:seat:endsAt` key，同 key 不重排**（客户端 ping 重排会永远推迟 timer → 卡局，修过此 bug）。回合制行动（ddz 出牌/叫牌、spy 发言/猜词）串行：每次行动一个，状态变化触发下一次 scheduleBot。
- **spy 投票并行（2026-08）**：vote 阶段 `scheduleBot` 给**每个**未投票 bot 各挂一个 timer（`botTimers` key 为 `gameId|vote:{seat}`，按 slot 多 entry + 扫 stale 清理）；回调走 `botVoteAct`：**锁外** `loadSpyState` 快照 → `decideVoteAI`（LLM 并发，投票 prompt 只含公开发言史，快照不失效）→ 再进 `mutateSpy` 锁内复验（phase/bot/alive/未投）后 `applyVoteLocked`。若 LLM 仍持锁内调用则并行 timer 会被锁串回去——改类似机制时切记 LLM 调用必须在锁外。
- **托管复用 AI**：真人托管（trustee）也走同一套 AI 决策（tickLocked 内调 decideXAI），失败同样兜底。

## 机密信息分发与分阶段脱敏（跨游戏通用）
- **机密字段 server-only**：手牌（ddz hands）/词对（spy words）/角色（role）等绝不进 `ClientState`，由 `sanitize()` 剥离。
- **私密分发**：自己的机密走 `userRoom(uid)` 定向 emit（ddz `ddz:hand` / spy `spy:word`），**join ack 重连补发**；客户端按 gameId 过滤防多标签页串局。
- **分阶段透出**：只在特定阶段可见的信息由 sanitize 按 phase/status 控制——spy role 仅 `reveal` 透出被投出者、`finished` 透出全员；answer 词对仅 `finished`。
- **进行中信息隐藏（防提前暴露）**：不宜提前知道的值（如投票意向）在该阶段 sanitize 时映射为占位——spy vote 阶段 `votes` target→`-1`（只留"已投"状态），reveal/finished 才给真实票型；**增量 action 事件（`spy:action`）也不携带敏感值**，防客户端窥探。新写"同时行动后揭示"机制照此。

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

## 谁是卧底引擎（games/src/games/spy/，2026-07 新增）
- 第三款游戏，**多角色推理类**，纯积分制（不接欢乐豆，仅 reportToMain 战报回写卡片，与 ddz beans.ts 形成对照）。
- 状态机：`lobby → playing(describe 60s 轮流发言 / vote 60s / reveal 5s / guess 30s) → finished`；惰性 tick + 客户端 3s ping 驱动，与 ddz/画猜同源。vote 阶段隐藏票型（见上节脱敏）。
- 多角色：`civilian/undercover/blank`，洗牌座位分配（房主 `spy:config` 配 1~2 卧底 + 白板开关）；平民词相同、卧底词相近。**白板无词**，被投出进 `guess` 子阶段，猜中平民词（normalizeGuess 比对）则白板单独获胜，猜错/超时按正常胜负继续。
- 判胜：`U==0` 平民胜 / `U>=C+B` 卧底胜（屠边）；**连续平票 `tieStreak>=2` 强制结束**（可平局 `winner=null`，结算页显示"本局已结束"）。
- 词源：**纯 LLM 生成**（`genWordPairAI`，含 1 次重试，校验词长 2~8 字/两词不同），无固定词库（`words.ts` 仅留 `normalizeGuess`）；生成失败（AI 未配置/超时/解析失败）throw `HandlerError` 拦截开局、游戏留在 lobby——spy 强依赖 AI 配置。**词对多样性（2026-08，修「永远是咖啡/奶茶」）**：固定 prompt + temperature 0.3 + thinking disabled 时 DeepSeek 对同一输入确定性返回训练数据里最经典的词对；仅提 temperature 无效（实测 1.0 仍重复）。解法三合一：①`WORD_THEMES` ~20 个主题每次随机注入 prompt（主题不同 prompt 必不同）；②词对生成专用 temperature 1.0（`callTool` 加可选 temperature 参数，默认 0.3 不影响发言/投票）；③Redis `spy:recent-words` 记最近 30 组词对（store.ts `loadRecentWords/pushRecentWord/recentWordKey`，两词排序后 `a|b` 存储做顺序无关比较），prompt 要求避开 + 生成命中则重试，两次都撞车仍返回（重复可接受、开局失败不可接受）。
- 坑：**bot guess 分支不校验 alive**（白板被投出 alive=false 但仍需猜词，scheduleBot/botActLocked 的 guess 分支只判 `gp?.bot`）。
- AI 发言策略（decideDescribeAI）：不重复他人/自己的角度；与大家差异大则判断自己是卧底并伪装靠拢主流（reasoning 字段先推理）。decideVoteAI 找差异最大/最可疑者并警惕跟风伪装者。
- **禁说原词规则**：发言不得含自己原词的任何字（`describeContainsOwnWord` 归一化子串匹配，白板豁免）。人类在 `handleDescribe` 拒绝（throw HandlerError，回合不消耗可改词重发，客户端 ack 错误展示+不清空输入框）；AI `decideDescribeAI` 生成后自检、含原词重试 1 次，仍违规则落回空串跳过兜底。

## 画布笔画协议（DrawCanvas）
- 60ms `flush` 打包 chunk stroke；**chunk 尾点留作下一 chunk 种子点**闭合线段（"画快断线"根因）。pointerdown 重置、pointerup 清空种子。
- `pointermove` 用 `getCoalescedEvents()`；服务端 `MAX_POINTS_PER_STROKE=600`。
- **resize 白屏坑**：`sizeTick` state 在 syncSize 时自增并加入重绘 effect 依赖。
- 轮末回放：客户端在 `game:strokes-clear` 快照 strokes 到 `lastRoundStrokes`，`ReplayCanvas` 匀速重放。

## 老板键 / 伪装双主题系统（office 主题，2026-07 新增）

games/ 双主题：默认游戏暗色 + 「办公伪装」（飞书多维表格风）。切换只改 UI，不碰玩法逻辑。

**切换机制**
- 单一事实源 = `<html data-theme="office">`；localStorage key `game-theme`；`app/layout.tsx` 有防闪内联脚本（勿删）。
- `lib/useTheme.ts`：`useTheme()` 用 `useSyncExternalStore` + MutationObserver 监听 data-theme，跨组件自动同步；`toggleTheme()`/`isOfficeTheme()`。
- `components/ThemeToggle.tsx`：全局悬浮按钮 + 反引号 `` ` `` 快捷键（跳过 INPUT/TEXTAREA/contentEditable 防猜词误触），layout 挂载一次。
- 组件内 `const office = useTheme() === "office"` 取主题；**office 分支一律纯新增**（`office ? a : b` / `{office && ...}`），game 模式分支冻结不改。

**Tailwind v4 运行时换肤铁律**
- 主题色全部走 CSS 变量 + `@theme inline` 里 `var()` 引用（如 `.bg-app{background:var(--app)}`）——这样工具类才会随 data-theme 运行时切换。**直接写字面色值不会切换。**
- token 清单：`--app --surface --surface-2 --surface-3 --line --line-strong --t1..t4 --brand --brand-strong --brand-soft --brand-text --grad-from --grad-to --danger --success --gold --info --glow --scrollbar --font-ui`；常用工具类 `bg-app bg-surface border-line text-t1..t4 text-brand bg-brand-soft shadow-glow(-lg)`。
- 办公调色板：brand `#3370ff`（飞书蓝，hover `#245bdb`）、app `#f5f6f7`、surface `#fff`、文字 `#1f2329/#51565d/#646a73/#8f959e`、字体 `Segoe UI/PingFang SC/Microsoft YaHei`。

**办公外壳 OfficeChrome.tsx**
- 假飞书外壳（标题栏/工具条/状态栏），三变体：`board`（画猜→白板）、`sheet`（斗地主→多维表格，状态栏显示 `求和:`）、`vote`（卧底→会议表决）；**game 模式直接返回 children 不渲染**。
- **h-screen 塌缩坑（已修）**：globals.css 有 `[data-theme=office] .h-screen{height:100%}`（让壳内游戏视图填满外壳），但会同时打到外壳自己的 `h-screen` → body 高度 auto 时整体塌缩。**外壳根节点用独立类 `.office-shell{height:100dvh}`，不要用 `h-screen`**；配合 `[data-theme=office] html,body{height:100%}` 补全高度链。
- 内容包装层 `flex-1 min-h-0 overflow-y-auto`：超高内容壳内滚动，假状态栏钉底。

**内容级伪装三件套（深度伪装）**
1. **术语文典**：`doudizhu/office.ts` 出 `ddzTerms/ddzLobbyTerms/ddzFinTerms(office)` 返回两套词典（叫地主→认领负责人、出牌→提交审批、欢乐豆→预算¥、炸弹→批量导入、王炸→全量同步…），组件按 office 选，**不要散写三元**。**铁律：新增游戏文案必须走词典**，禁止硬编码游戏词（否则办公态泄漏）。
2. **编码伪装**：牌面→金额（3→¥3,000 … K→¥13,000、A→¥14,000、2→¥15,000，小王/大王→¥98,000/¥99,000）+ 类目（♠♥♣♦→A/B/C/D，红桃方块红色），见 `officeAmount/officeCategory/officeCategoryRed`；牌型别名表 `OFFICE_HAND_TYPE`（单张→单项、对子→成对、炸弹→批量、王炸→全量、顺子→连续…），`handTypeLabel(type, office)` 选。
3. **结构伪装**：手牌办公态不用扇形 `PlayingCard`，用 `OfficeHand.tsx` 转置台账（记录/类目/金额/状态 四行字段左列，每牌一列，点整列勾选 ☑）；`PlayingCard` office 分支退化为 `B·¥13,000` 数据 chip（出牌区/底牌用）。
- 图标伪装：办公态 `Spade`→`FileSpreadsheet`、地主王冠→「负责人」徽章、人机→助手。

**硬编码白名单（两主题原样，勿伪装）**：`Avatar` 彩色渐变头像、`PlayingCard` game 模式白卡面（red-600/zinc-900）、`DrawCanvas` COLORS 调色板（gameplay 关键）。

**换肤验证**：`pnpm typecheck && pnpm build` 后 grep 产物 CSS 确认 `[data-theme=office]` 作用域规则与 `.office-shell` 存在；反引号切主题手工过三个游戏 lobby/牌桌/结算页。

## E2E 测试模板要点（/tmp 一次性脚本；正式脚本入仓见节末）
- 依赖解析：`createRequire(主站或 games 的 package.json)` 拿 `socket.io-client`/`@prisma/client`；脚本用 `.mts` 后缀（顶层 await）。
- 主站登录：GET `/api/auth/csrf` → POST `/api/auth/callback/credentials`（**同一 cookie jar**，redirect:manual）→ session cookie。
- 主站 socket：path `/api/socket`（非默认，错连得 **308**）；games socket：path `/games/socket.io` + `extraHeaders.cookie` 带 `game_session`。
- **先注册所有事件监听，再触发动作**。
- ping 定时器 1s 一次驱动 tickLocked，否则超时阶段永不推进。
- 画猜断言点：join ack 带 state/strokes、round-summary 的 gains、finished 的 scores/titles、主站卡片终态。
- 斗地主断言点：take-seat/start ack、`ddz:settled` 的 Σdelta=0、DB `User.beans == balanceAfter`、账本幂等（settle 重放 duplicate）、低保阈值与日上限、卡片 multiplier/landlordId。
- 测试账号：alice/bob/carol@test.com（均 123456），斗地主需 3 人。
- **正式 E2E（入仓）**：`games/scripts/<game>-e2e.ts` + package.json `"e2e:<game>": "tsx scripts/<game>-e2e.ts"`（spy-e2e.ts 为例）。比主站登录流轻：直接用 games 的 `issueGameSession` 自签多个 `game_session` token + `createXState` 建局（绕过主站 ticket），socket.io-client 连 `:3100`（path `/games/socket.io`、websocket、`extraHeaders.cookie` 鉴权），脚本驱动 join/take-seat/start/describe/vote，60s 超时断言 finished/winner。需 redis + games server 在跑。

## 常见坑
1. **pnpm 爬根 workspace**：在 games/ 里 `pnpm add` 会爬根 `pnpm-workspace.yaml` → turbopack 报错。修复：`rm -rf node_modules && pnpm install --ignore-workspace`；根治：`games/pnpm-workspace.yaml`（勿删）。
2. **tsx 残留进程跑旧代码**：kill pnpm wrapper 杀不掉 tsx 孙进程；`lsof -i :3100 -sTCP:LISTEN` 找真实 PID 再 kill。
3. **migrate dev 后主站 dev server 报 500**：跑着的 dev server 内存里是旧 Prisma client，新模型/字段 undefined → `touch server/index.ts` 触发 tsx watch 重启。
4. 本地联调必须**主站 :3000 与 games :3100 同时跑**（exchange 只换 cookie，回传/余额都调主站 API）。
5. dev server 跑着时 `next build` 会覆盖 `.next`，build 后 dev 异常就重启。
6. **满屏弹性滚动布局**（游戏主界面"头尾固定、中间撑满屏幕才滚动"）：容器 `h-screen overflow-hidden`，卡片 `flex flex-1 min-h-0 flex-col`，滚动区 `flex-1 min-h-0 overflow-y-auto`，其余固定块一律 `shrink-0`。**`min-h-0` 必不可少**——flex item 默认 `min-height:auto` 会被内容撑破容器导致 overflow 滚动失效（spy 发言区从 max-h-48 定高改为此布局）。
7. **games 双主题（老板键）**：主题色必须走 `@theme inline` + `var()` 才运行时切换（写字面不切）；OfficeChrome 外壳根节点用 `.office-shell` 不用 `h-screen`（会被覆盖成 100% 塌缩）；新游戏文案走 `office.ts` 词典。详见「老板键 / 伪装双主题系统」节。

## 关键文件
- 主站：`lib/game-ticket.ts`、`lib/internal-auth.ts`、`app/api/games/session/route.ts`、`app/api/games/session/[id]/ticket/route.ts`、`app/api/internal/game-result/route.ts`、`app/api/internal/beans/{balance,relief,settle}/route.ts`、`components/GameCard.tsx`、`components/MessageInput.tsx`（GAME_LIST 入口）
- games：`server.ts`（事件 wiring）、`src/lib/{lock,rooms,main-api,ticket}.ts`（共享层）、`src/games/draw-guess/`（engine/store/protocol/words + components）、`src/games/doudizhu/`（cards/engine/protocol/store/beans/bot/ai-bot + components）、`src/games/spy/`（engine/store/protocol/words/ai-bot + components，谁是卧底）、`src/app/api/config/route.ts`（AI 配置）、`scripts/spy-e2e.ts`（正式 E2E）、`src/components/{OfficeChrome,ThemeToggle}.tsx`（伪装外壳/老板键）、`src/lib/useTheme.ts`、`src/app/globals.css`（双主题 token）、`src/games/doudizhu/office.ts`（术语文典+编码）、`src/games/doudizhu/components/OfficeHand.tsx`（转置台账手牌）
- 部署：`nginx.conf`（/games/ location）、三套 compose 的 games 服务、`scripts/build-offline-images.sh`（games.tar）
