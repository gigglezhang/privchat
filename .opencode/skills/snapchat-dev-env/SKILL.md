---
name: snapchat-dev-env
description: 启动/排障本项目的开发环境：docker compose 起 PostgreSQL+MinIO、pnpm dev、prisma migrate、测试账号、国内镜像配置、pnpm approve-builds 等常见坑。当用户提到启动、环境、docker、迁移、dev server、安装依赖、镜像源时使用。
---

# SnapChat 开发环境

## 技术栈
Next.js 16 (App Router) + TypeScript + Tailwind 4 + Prisma 6 + PostgreSQL 16 + Socket.io 4（自定义 server，Redis adapter 多节点）+ Redis 7（adapter 总线 + presence）+ Auth.js v5 (next-auth@beta) + MinIO (S3) + Tauri 2。另含 `games/` 小游戏子应用（独立 Next+Socket.io，见 snapchat-games skill）。

## 启动步骤（顺序执行）
```bash
docker compose up -d        # PostgreSQL :5432 + Redis :6379 + MinIO :9000 (console :9001)
pnpm dev                    # tsx watch server/index.ts，Next.js + Socket.io 同在 :3000
```
首次或 schema 变更后：`pnpm prisma migrate dev`。
注意：`pnpm dev` 依赖本机 :6379 的 Redis（presence/adapter），compose 没起会连不上。

## games 子应用开发
```bash
cd games && pnpm dev        # tsx watch server.ts，Next.js + Socket.io 同在 :3100
```
- 联调必须主站 :3000 与 games :3100 **同时跑**（ticket 兑换、比分回传都调主站 API）。
- games 是独立 pnpm workspace（自带 `games/pnpm-workspace.yaml`，勿删）：装依赖不会爬根项目。
- **爬 workspace 坑**（games/pnpm-workspace.yaml 缺失时才会发生）：`pnpm add` 把 next 链到根 node_modules → turbopack build 报 "workspace root / files outside project directory"。修复：`rm -rf node_modules && pnpm install --ignore-workspace`。
- 验证：`cd games && ./node_modules/.bin/tsc --noEmit && pnpm build`（games 无 eslint）。

## 容器化（生产 / 开发两套）
项目自身已容器化，二选一，**不要与裸机 `pnpm dev` 同时跑**（都占 :3000）。

**生产全栈**（多阶段镜像；迁移由独立 migrate 一次性容器跑，app 等待其完成）：
```bash
docker compose up -d --build   # 起 app + migrate + postgres + redis + minio + minio-init
docker compose logs -f app     # 看启动日志，等 "Ready on http://localhost:3000"
```
- 镜像 `Dockerfile`：deps → builder(`prisma generate` + `next build`) → prod-deps(`prisma generate` + prune) → runner(非 root + healthcheck)。
- 入口 `docker-entrypoint.sh`：轮询 `_prisma_migrations` 等迁移完成 → `tsx server/index.ts`（不再自己跑 migrate，避免多副本并发迁移）。
- env：`S3_ENDPOINT=http://minio:9000`（容器内 SDK），`S3_PUBLIC_ENDPOINT=http://localhost:9000`（浏览器预签名 URL，从宿主机访问）。改部署域名时同步改后者。
- 内网部署走 `docker-compose.intranet.yml`：nginx :8000 入口 + `--scale app=N` 多副本，详见 DEPLOY.md。

**开发全栈**（源码挂载 + tsx watch 热更新）：
```bash
docker compose -f docker-compose.dev.yml up -d --build
```
- 镜像 `Dockerfile.dev`，CMD：`pnpm install && pnpm exec prisma generate && pnpm exec prisma migrate deploy && pnpm dev`。
- 用独立 volume（pgdata-dev / miniodata-dev），数据与生产 compose 隔离；首次启动是空库，需重新注册账号。
- 改 `Dockerfile` / `Dockerfile.dev` 后**必须 `--build`**，否则复用旧镜像（旧 CMD），这是最常见的「改了不生效」坑。
- 改业务代码无需重建，tsx watch 会热加载。

**端口占用排查**：`lsof -nP -iTCP:3000 -sTCP:LISTEN`；切换环境前先 `docker compose down` 或 `pkill -f "tsx watch"`。Next 会报 "Another next dev server is already running" 并留 PID，按提示 `kill <pid>`。
**残留进程跑旧代码**：kill pnpm wrapper（`pnpm dev` 的 PID）杀不掉 tsx 孙进程，旧进程继续监听端口跑旧代码，表现为"改了不生效"、行为时新时旧。用 `lsof -i :<port> -sTCP:LISTEN` 找真实监听 PID，`ps -p <pid> -o command` 确认是 tsx/node 再 kill（注意别误杀另一个项目的 dev server）。

## 验证命令（改完代码必须跑）
```bash
pnpm tsc --noEmit && pnpm lint && pnpm build
```

## 测试账号（本地种子数据）
- alice@test.com / 123456
- bob@test.com / 123456

## 关键文件
- `server/index.ts` — 自定义服务器：Next.js handler + Socket.io（path `/api/socket`），JWT cookie 握手鉴权
- `auth.ts` — Auth.js 配置（Credentials provider，JWT session）
- `prisma/schema.prisma` — 数据模型
- `.env` — DATABASE_URL / AUTH_SECRET / S3_* / NEXT_PUBLIC_APP_URL（REDIS_URL 可选，默认 redis://localhost:6379）
- `docker-compose.yml` — PG + Redis + MinIO + minio-init（自动建 bucket `attachments` 并开放匿名下载）

## 国内镜像（本机已配置）
- pnpm registry: `https://registry.npmmirror.com`
- Docker: `~/.docker/daemon.json` 的 registry-mirrors（docker.1ms.run 等）
- Rust: rustup 用 `RUSTUP_DIST_SERVER=https://rsproxy.cn`，crates 用 `~/.cargo/config.toml` 的 rsproxy-sparse

## 常见坑
1. **pnpm install 报 ERR_PNPM_IGNORED_BUILDS**：`pnpm approve-builds <pkg>` 然后 `pnpm rebuild <pkg>`。涉及：sharp、@prisma/engines、@prisma/client、esbuild、prisma。
2. **Prisma 必须用 v6**：Prisma 7 不再支持 schema 里的 `url`，本项目已锁定 `prisma@6 @prisma/client@6`，不要升级。
3. **tsx watch 重启**：修改 `server/index.ts` 会重启服务器，进行中的 socket 连接会断，测试需重跑。
4. **Docker 首次拉镜像超时**：配置好 registry-mirrors 后要完全退出并重启 Docker Desktop。
5. **端口占用**：3000（web/socket）、3100（games 子应用）、5432（PG）、6379（Redis）、9000/9001（MinIO）。
6. **`concurrently` 依赖未使用**，是历史遗留，可忽略。

## Tauri 桌面端
```bash
source $HOME/.cargo/env
pnpm tauri dev              # 开发模式（需 pnpm dev 先运行，壳加载 localhost:3000）
pnpm tauri build            # 打包，产物在 src-tauri/target/release/bundle/
./src-tauri/target/debug/app  # 直接运行已编译的 debug 二进制
```
桌面端只是壳，必须保持 `pnpm dev` 运行。
