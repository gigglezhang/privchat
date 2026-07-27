---
name: snapchat-realtime
description: 新增/修改 Socket.io 实时功能的标准流程：server/index.ts 事件 handler 模式（成员校验→写库→广播→ack）、客户端 useSocketEvent 用法、事件与房间命名约定、端到端 socket 测试脚本模板。当用户提到 socket、事件、实时、新消息类型、已读、撤回、在线状态、输入中时使用。
---

# SnapChat 实时层开发

## 架构
- `server/index.ts`：Next.js + Socket.io 同端口（path `/api/socket`）。握手时用 `next-auth/jwt` 的 `decode` 校验 `authjs.session-token` cookie，`socket.data.userId` 即用户身份。
- **多节点**：Socket.io 挂 `@socket.io/redis-adapter`（`createAdapter(pub, sub)`，客户端见 `lib/redis.ts`），所有 `io.to(room).emit()` / `socketsJoin()` 跨节点生效；REST 路由里的 `getIo()` 不受影响。内网部署经 nginx :8000 轮询分发，客户端固定 `transports: ["websocket"]` 免粘性会话。
- 连接后：join `user:{userId}` 房间 + 所有 `conv:{conversationId}` 房间；presence 存 Redis（`user_conn:{userId}` 计数 + `online_users` 集合），首次连接/末次断开经 200ms 节流广播 `presence:update`，回发 `presence:list`；每 30s 由抢锁节点 `io.fetchSockets()` 全集群对账，兜底节点崩溃导致的计数泄漏。

## 事件命名约定
`domain:action`：`message:new`、`message:send`、`message:recall`、`message:recalled`、`typing`、`read`、`read:update`、`presence:update`、`presence:list`。
- C→S 事件带 ack 回调：`ack({ message })` 或 `ack({ error })`。
- S→C 广播：写库成功后 `io.to('conv:{id}').emit(...)`；发送者也会收到（客户端用它做乐观更新的最终确认）。

## 新增一个实时功能的步骤
1. **服务端** `server/index.ts` 加 `socket.on(...)` handler，模式固定：
   - 校验：`prisma.conversationMember.findUnique({ where: { conversationId_userId } })` 确认成员身份
   - 写库（需要持久化时）
   - `io.to('conv:...')` 或 `socket.to('conv:...')`（排除自己）广播
   - 需要确认的操作用 ack
2. **类型** `lib/types.ts` 加 DTO。
3. **客户端** 用 `useSocketEvent(event, handler)`（`lib/socket.ts`，自动处理 ref 与解绑）或 `getSocket().emit(...)`。
4. **测试**：用下方脚本模板做双账号端到端验证。

## 客户端注意
- `lib/socket.ts` 的 `getSocket()` 是单例；`useSocketEvent` 的 handler 是泛型 `(...args: T)`，不要用 `any`（ESLint 报错）。
- 乐观更新模式：先插入 `{ id: 'temp-...', pending: true }` 的消息，ack 后替换或移除。参考 `components/ChatWindow.tsx` 的 `send()`。
- 撤回限制 2 分钟（服务端判断）；时间相关判断不能放在 React render 里（lint 规则禁止 `Date.now()` during render），放事件 handler 里。
- **监听器时序竞态**：服务端可能在 ack 返回前就向房间广播（如 start 后立即推状态）。客户端/测试脚本必须**先注册事件监听，再触发动作**；重要状态最好在 ack 里带全量兜底（games 的 join ack 即此模式）。踩过：round-private 在监听注册前到达，永久丢失。
- **纯广播无状态事件**（表情喝彩、在线计数等轻互动）：handler 做格式校验（白名单或长度/字符集）+ 每 socket 节流（如 800ms），直接 `io.to(room).emit`，不落库不 ack。参考 games `game:react`。

## API 路由发消息的副作用对齐
REST 路由（如 `app/api/games/session`）里直接 `prisma.message.create` 发消息时，必须复刻 socket 发消息路径的全部副作用，否则行为不一致（踩过：游戏邀请在已关闭会话里丢失）：
1. `conversation.updatedAt` 刷新（列表排序）
2. 发送者 `lastReadAt` 更新
3. **reopenClosedConversation**：`closedAt <= 消息时间` 的成员置 `closedAt: null` 并逐个 `io.to('user:{uid}').emit('conv:state', {...})`（参考 server/index.ts:594）
4. `io.to('conv:{id}').emit('message:new', message)` 广播
5. 若消息类型禁止 socket 直发（如 game），在 `message:send` handler 里显式拒绝并在转发/收藏路径排除。

## 端到端测试脚本模板
在项目根目录建临时 `*-test.mjs`（测试完删除）：
```js
import { io } from "socket.io-client";
const BASE = "http://localhost:3000";

async function login(email) {
  const csrfRes = await fetch(`${BASE}/api/auth/csrf`);
  const { csrfToken } = await csrfRes.json();
  const csrfCookie = csrfRes.headers.get("set-cookie")?.split(";")[0];
  const res = await fetch(`${BASE}/api/auth/callback/credentials`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", cookie: csrfCookie },
    body: new URLSearchParams({ email, password: "123456", csrfToken }),
    redirect: "manual",
  });
  return res.headers.getSetCookie().find((c) => c.includes("session-token"))?.split(";")[0];
}

const cookie = await login("alice@test.com");
const s = await new Promise((resolve, reject) => {
  const sock = io(BASE, { path: "/api/socket", extraHeaders: { cookie } });
  sock.on("connect", () => resolve(sock));
  sock.on("connect_error", reject);
});
const ack = await s.emitWithAck("message:send", { conversationId: "<convId>", type: "text", content: "test" });
console.log(ack);
s.disconnect();
```
要点：`extraHeaders.cookie` 传 session cookie；用两个账号各连一个 socket 可验证广播；`emitWithAck` 对应服务端 ack 回调。注意 dev server 若因 tsx watch 重启需等 "Ready" 后再跑。
