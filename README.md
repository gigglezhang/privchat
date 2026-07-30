# PrivChat

面向私有部署的开源即时通讯（IM）应用，内置聊天小游戏。

[English](#english) | 中文

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![Next.js](https://img.shields.io/badge/Next.js-16-black)](https://nextjs.org)
[![Docker](https://img.shields.io/badge/Docker-ready-blue)](docker-compose.yml)

## 简介

PrivChat 是一个可以一键部署到自己服务器上的全功能聊天软件：单聊、群聊、多类型消息、实时在线状态一应俱全，还可以在聊天里直接发起「斗地主」「你画我猜」小游戏。支持单机、内网离线、多副本扩容等多种部署形态，数据完全掌握在自己手里。

## 功能特性

**聊天**
- 单聊 / 群聊，消息类型：文字、图片、文件、语音、视频、系统消息、合并转发（聊天记录）、游戏卡片
- 消息撤回（2 分钟内）、编辑、表情回应、收藏、逐条/合并转发、回复引用、@提及
- 会话置顶、折叠、关闭；聊天记录分页加载

**好友与群组**
- 好友申请 / 接受 / 拒绝 / 删除，双向好友备注
- 群主直接拉人，普通成员邀请需群主审批；群公告、群名片、退群自动转让群主

**实时能力**
- 在线状态（presence）、正在输入提示、已读回执
- Socket.io + Redis adapter，支持多副本广播

**豆豆积分与游戏**
- 注册即送 10000 豆豆；每日低保救济；游戏结算自动入账（幂等）
- 斗地主：叫分 / 出牌 / 托管 / 提示，支持添加 AI 人机（内置简单 bot，也可接任意 OpenAI 兼容 LLM）
- 你画我猜：选词、画布笔画实时同步、猜词计分

**桌面端**
- Tauri 2 轻壳（加载 Web 应用），全局快捷键截图 + 选区裁剪，直接粘贴进聊天

## 截图

> 待补充：聊天主界面 / 群聊 / 斗地主 / 你画我猜

## 技术栈

| 层 | 技术 |
|---|---|
| 框架 | Next.js 16（App Router）+ React 19 + Tailwind CSS 4 |
| 实时 | Socket.io 4 + @socket.io/redis-adapter |
| 数据库 | Prisma 6 + PostgreSQL 16 |
| 缓存/协调 | Redis 7（socket 广播、presence、游戏状态、分布式锁） |
| 对象存储 | MinIO / S3（预签名 URL 直传附件） |
| 认证 | Auth.js（next-auth）v5，JWT session |
| 桌面端 | Tauri 2（Rust） |
| 包管理 | pnpm |

## 架构

```
┌────────────┐   HMAC ticket    ┌─────────────────┐
│  主站 app   │ ───────────────▶ │  games 子应用    │
│  (:3000)   │                  │  (:3100)        │
│  Next.js   │ ◀─────────────── │  Next.js        │
│  Socket.io │   内网 API 回传   │  Socket.io      │
└─────┬──────┘  (结算/卡片状态)  └────────┬────────┘
      │                                 │
      ▼                                 ▼
  PostgreSQL 16      Redis 7        MinIO (S3)
```

- 主站发起游戏时在会话里生成游戏卡片消息，并用 HMAC-SHA256 签发 60 秒有效的 ticket
- 用户点击卡片跳转 games 子应用，games 校验 ticket 后建立 socket 连接
- 游戏结束，games 通过服务间密钥回调主站内网 API，完成卡片状态更新与豆豆结算
- 生产环境经 nginx 同域 `/games/` 路径转发；主站无状态，可多副本扩容

## 快速开始（本地开发）

前置要求：Node.js 20+、pnpm、Docker（用于起基础服务）。

```bash
# 1. 启动 PostgreSQL / Redis / MinIO
docker compose up -d postgres redis minio minio-init

# 2. 配置环境变量
cp .env.example .env
cp games/.env.example games/.env

# 3. 安装依赖并初始化数据库
pnpm install
pnpm prisma migrate deploy

# 4. 启动主站（:3000）
pnpm dev

# 5. 另开终端，启动游戏子应用（:3100）
cd games && pnpm install && pnpm dev
```

打开 http://localhost:3000 注册账号即可使用（新用户自动获得 10000 豆豆）。登录两个账号互加好友，即可体验聊天与游戏。

## 环境变量

### 主站（`.env`）

| 变量 | 说明 |
|---|---|
| `DATABASE_URL` | PostgreSQL 连接串 |
| `AUTH_SECRET` | Auth.js 密钥，生产必须替换为强随机值（`openssl rand -base64 32`） |
| `AUTH_URL` | 应用外部访问地址 |
| `S3_ENDPOINT` / `S3_PUBLIC_ENDPOINT` | MinIO 内部地址 / 浏览器可访问地址（预签名 URL 用） |
| `S3_REGION` / `S3_BUCKET` / `S3_ACCESS_KEY` / `S3_SECRET_KEY` | S3 配置 |
| `NEXT_PUBLIC_APP_URL` | 前端拼接 URL 用 |
| `GAME_TICKET_SECRET` | 游戏 ticket 签名密钥，主站与 games 必须一致 |
| `GAME_INTERNAL_SECRET` | games 回传结果的服务间密钥，两边必须一致 |
| `NEXT_PUBLIC_GAMES_URL` | 游戏入口地址（本地 `http://localhost:3100/games`，nginx 部署用 `/games`） |
| `REDIS_URL` | Redis 连接串（默认 `redis://localhost:6379`） |

### games 子应用（`games/.env`）

| 变量 | 说明 |
|---|---|
| `REDIS_URL` | Redis 连接串 |
| `GAME_TICKET_SECRET` / `GAME_INTERNAL_SECRET` | 与主站一致 |
| `MAIN_API_URL` | 主站内部 API 地址（容器内 `http://app:3000`） |
| `NEXT_PUBLIC_MAIN_URL` | 主站外部地址 |
| `DDZ_AI_BASE_URL` / `DDZ_AI_API_KEY` / `DDZ_AI_MODEL` | 斗地主 LLM 人机（OpenAI 兼容接口；留空则用内置简单 bot） |

## 部署

**Docker 一键部署（有公网）：**

```bash
docker compose up -d
```

包含 PostgreSQL、Redis、MinIO（自动建桶）、数据库迁移、主站（:3000）与 games。

**内网离线部署：**

支持「外网构建镜像 → 拷贝到内网 → 一键部署」的完整离线流程，以及日常增量升级与多副本扩容，详见 [DEPLOY.md](DEPLOY.md)。

## 桌面端

```bash
pnpm tauri dev
```

Tauri 轻壳加载本地或远程的 Web 应用，提供全局快捷键截图（截屏 → 选区裁剪 → 写入剪贴板并回传聊天窗口）。网页版也支持输入框内直接截图（`getDisplayMedia`）。

## 目录结构

```
app/          Next.js 页面与 API 路由
components/   主站 React 组件（聊天窗、气泡、好友/群组面板、游戏卡片等）
lib/          共享库（Prisma、Redis、S3、socket、ticket、presence 等）
server/       自定义服务器入口（Next + Socket.io 实时业务）
prisma/       数据模型与迁移
games/        小游戏子应用（独立 Next.js：斗地主 + 你画我猜）
src-tauri/    Tauri 2 桌面壳（全局快捷键截图）
scripts/      部署运维脚本（离线镜像打包、内网部署/升级等）
```

## License

[MIT](LICENSE) © gigglezhang

---

<a id="english"></a>

# PrivChat (English)

An open-source, self-hosted instant messaging app with built-in chat mini-games.

## Overview

PrivChat is a full-featured chat application you can deploy on your own infrastructure: DMs, group chats, rich message types, realtime presence — plus mini-games (Dou Dizhu / Landlord card game, Draw & Guess) launched right from a conversation. It supports single-node, air-gapped intranet, and horizontally scaled deployments. Your data stays entirely in your hands.

## Features

- **Chat**: 1-on-1 & group chats; text / image / file / audio / video messages; merged-forward chat history; in-chat game cards; recall (within 2 min), edit, emoji reactions, favorites, forwarding, reply quotes, @mentions
- **Contacts & groups**: friend requests with mutual remarks; owner-approved group invites; announcements, group profile, automatic ownership transfer
- **Realtime**: online presence, typing indicators, read receipts; Socket.io with Redis adapter for multi-node broadcasting
- **Beans & games**: virtual currency (10,000 on signup, daily relief, idempotent game settlement); Dou Dizhu with AI bots (built-in simple bot or any OpenAI-compatible LLM); Draw & Guess with realtime canvas stroke sync
- **Desktop**: Tauri 2 shell with global-hotkey screenshot & cropping, pasted straight into chat

## Tech Stack

Next.js 16 (App Router) · React 19 · Tailwind CSS 4 · Socket.io 4 + Redis adapter · Prisma 6 + PostgreSQL 16 · Redis 7 · MinIO (S3) · Auth.js v5 (JWT) · Tauri 2 · pnpm

## Architecture

The main app (`:3000`) and the games sub-app (`:3100`, a standalone Next.js project) are two processes. Launching a game creates a game-card message; the main app signs a 60-second HMAC ticket, the games app verifies it and opens a socket connection; on game end, the games app calls back the main app's internal API (service-to-service secret) to update card state and settle beans. In production, nginx proxies `/games/` on the same domain; the main app is stateless and scales horizontally.

## Quick Start

Prerequisites: Node.js 20+, pnpm, Docker.

```bash
docker compose up -d postgres redis minio minio-init
cp .env.example .env
cp games/.env.example games/.env
pnpm install
pnpm prisma migrate deploy
pnpm dev                        # main app on :3000
cd games && pnpm install && pnpm dev   # games app on :3100
```

Open http://localhost:3000, register an account (new users get 10,000 beans), add a friend from a second account, and start chatting or playing.

## Configuration

See the Chinese section above for the full environment variable tables (main app `.env.example` and `games/.env.example` — both files are commented in Chinese). Key variables: `DATABASE_URL`, `AUTH_SECRET`, `S3_*`, `GAME_TICKET_SECRET` / `GAME_INTERNAL_SECRET` (must match on both apps), `REDIS_URL`, and optional `DDZ_AI_*` for LLM-powered Dou Dizhu bots.

## Deployment

- **Docker (single command)**: `docker compose up -d` — includes PostgreSQL, Redis, MinIO (bucket auto-created), migrations, main app and games.
- **Air-gapped intranet**: build offline images on an internet-connected machine, copy the bundle over, deploy with one script; incremental upgrades and multi-replica scaling supported. See [DEPLOY.md](DEPLOY.md) (Chinese).

## Desktop App

```bash
pnpm tauri dev
```

## License

[MIT](LICENSE) © gigglezhang
