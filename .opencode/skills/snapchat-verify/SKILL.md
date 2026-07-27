---
name: snapchat-verify
description: 功能改完后的验证清单：tsc/lint/build 三连、curl 登录与 API 冒烟、双账号 socket 实测、手工 UI 验收点。当用户提到验证、测试、检查、验收、跑一下、确保没坏时使用。
---

# SnapChat 验证清单

每次完成一个功能后按顺序执行：

## 1. 静态检查（必须通过）
```bash
pnpm tsc --noEmit && pnpm lint && pnpm build
```
lint 只有 warning 可接受，error 必须清零。

## 2. 服务可用性
```bash
docker compose ps                          # postgres healthy / minio up
curl -s -o /dev/null -w "%{http_code}\n" http://localhost:3000/login   # 200
```
dev server 通常是常驻的（后台 `pnpm dev`，日志 /tmp/snapchat-dev.log）；改过 `server/index.ts` 后 tsx watch 会自动重启，等日志出现 `Ready on http://localhost:3000` 再测。

## 3. curl 登录与 API 冒烟
```bash
CSRF=$(curl -s -c /tmp/c.txt http://localhost:3000/api/auth/csrf | python3 -c 'import sys,json;print(json.load(sys.stdin)["csrfToken"])')
curl -s -b /tmp/c.txt -c /tmp/c.txt -X POST http://localhost:3000/api/auth/callback/credentials \
  -H "Content-Type: application/x-www-form-urlencoded" \
  -d "email=alice@test.com&password=123456&csrfToken=$CSRF"   # 302 + set-cookie session-token
curl -s -b /tmp/c.txt http://localhost:3000/api/conversations  # 会话列表 JSON
```
注意：必须同一个 cookie jar 文件带 csrf cookie 去 POST，否则 401。

## 4. 双账号 socket 实测
用 snapchat-realtime skill 里的测试脚本模板：alice/bob 各连一个 socket，验证：
- A 发 B 收（含 A 自己的回显）
- typing / recall / read 事件双向可达
- ack 返回持久化后的 message

## 5. 媒体链路（涉及上传时）
预签名 → PUT 到 MinIO → GET 公开 URL 返回 200 → socket 发送带 attachments 的消息 → ack 中 attachments 完整。

## 5b. games 子应用（涉及游戏时）
```bash
curl -s -o /dev/null -w "%{http_code}\n" http://localhost:3000/login   # 主站 200
curl -s -o /dev/null -w "%{http_code}\n" http://localhost:3100/games/  # games 308（basePath 重定向即正常）
```
- 双 dev server 必须同时在跑；静态检查 games 侧：`cd games && ./node_modules/.bin/tsc --noEmit && pnpm build`。
- 401 冒烟：未登录 `POST /api/games/session` 401；错误 `x-internal-secret` 调 `/api/internal/game-result` 401；坏 ticket 调 `/games/api/auth/exchange` 401。
- E2E 脚本要素见 snapchat-games skill：登录 jar → 建 DM → 创建游戏（body 带 `gameType`）→ 双账号 ticket/exchange → **先注册监听再 start** → 1s ping 驱动 → 断言 round-summary 计分、finished 的 scores/titles、主站卡片 content 终态。
- 会话关闭场景：B 关闭会话 → A 发起游戏 → B 应实时收到 `conv:state`（closedAt:null）且列表恢复可见。
- 手工验收（渲染层无法脚本化）：快画不断线、提示弹出画布不白屏、轮末回放、emoji 飘屏、音效与静音开关。

## 6. 手工 UI 验收点（浏览器开两个窗口/隐身窗口分别登录）
- 会话列表：最新消息置顶、时间显示、未读角标、选中清零
- 消息：气泡左右分列、群聊显示发送者名、时间戳、已读/未读标注
- 输入中提示出现与 3s 自动消失
- 撤回：hover 出现按钮、超 2 分钟不显示、双方界面同步
- 搜索：会话内关键词过滤
- 在线状态：绿点随对方开关页面变化

## 收尾
- 删除临时测试脚本（`*-test.mjs`，或留在 /tmp 下不入库）
- 不要主动 git commit，除非用户要求
