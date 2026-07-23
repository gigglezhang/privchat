---
name: snapchat-dev-env
description: 启动/排障本项目的开发环境：docker compose 起 PostgreSQL+MinIO、pnpm dev、prisma migrate、测试账号、国内镜像配置、pnpm approve-builds 等常见坑。当用户提到启动、环境、docker、迁移、dev server、安装依赖、镜像源时使用。
---

# SnapChat 开发环境

## 技术栈
Next.js 16 (App Router) + TypeScript + Tailwind 4 + Prisma 6 + PostgreSQL 16 + Socket.io 4（自定义 server）+ Auth.js v5 (next-auth@beta) + MinIO (S3) + Tauri 2。

## 启动步骤（顺序执行）
```bash
docker compose up -d        # PostgreSQL :5432 + MinIO :9000 (console :9001)
pnpm dev                    # tsx watch server/index.ts，Next.js + Socket.io 同在 :3000
```
首次或 schema 变更后：`pnpm prisma migrate dev`。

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
- `.env` — DATABASE_URL / AUTH_SECRET / S3_* / NEXT_PUBLIC_APP_URL
- `docker-compose.yml` — PG + MinIO + minio-init（自动建 bucket `attachments` 并开放匿名下载）

## 国内镜像（本机已配置）
- pnpm registry: `https://registry.npmmirror.com`
- Docker: `~/.docker/daemon.json` 的 registry-mirrors（docker.1ms.run 等）
- Rust: rustup 用 `RUSTUP_DIST_SERVER=https://rsproxy.cn`，crates 用 `~/.cargo/config.toml` 的 rsproxy-sparse

## 常见坑
1. **pnpm install 报 ERR_PNPM_IGNORED_BUILDS**：`pnpm approve-builds <pkg>` 然后 `pnpm rebuild <pkg>`。涉及：sharp、@prisma/engines、@prisma/client、esbuild、prisma。
2. **Prisma 必须用 v6**：Prisma 7 不再支持 schema 里的 `url`，本项目已锁定 `prisma@6 @prisma/client@6`，不要升级。
3. **tsx watch 重启**：修改 `server/index.ts` 会重启服务器，进行中的 socket 连接会断，测试需重跑。
4. **Docker 首次拉镜像超时**：配置好 registry-mirrors 后要完全退出并重启 Docker Desktop。
5. **端口占用**：3000（web/socket）、5432（PG）、9000/9001（MinIO）。
6. **`concurrently` 依赖未使用**，是历史遗留，可忽略。

## Tauri 桌面端
```bash
source $HOME/.cargo/env
pnpm tauri dev              # 开发模式（需 pnpm dev 先运行，壳加载 localhost:3000）
pnpm tauri build            # 打包，产物在 src-tauri/target/release/bundle/
./src-tauri/target/debug/app  # 直接运行已编译的 debug 二进制
```
桌面端只是壳，必须保持 `pnpm dev` 运行。
