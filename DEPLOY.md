# 内网离线部署指南

目标：把项目部署到**无公网的 Linux amd64** 内网机。
思路：在「有公网的 linux/amd64」机器上构建好镜像 → `docker save` 打包 → 拷进内网 → `docker load` → `docker compose up`。

## 0. 前置条件

- 构建机：linux/amd64，有公网，已装 Docker。
- 内网机：linux/amd64，**已装 Docker Engine + compose 插件**，无公网。
- 镜像清单（全部 linux/amd64）：

  | 镜像 | tag |
  |---|---|
  | postgres | `16-alpine` |
  | minio/minio | `RELEASE.2025-09-07T16-13-09Z` |
  | minio/mc | `RELEASE.2025-08-13T08-35-41Z` |
  | app | `snapchat-app:latest`（本地构建） |

> 注：minio/minio 不用最新的 `RELEASE.2025-10-15`，那个是安全事件版本，官方未在 Docker Hub 发布预构建镜像（release 说明要求自行 build 源码），故用上一个已发布镜像 `RELEASE.2025-09-07T16-13-09Z`。

> 为什么不能直接在内网机构建？`Dockerfile` 构建过程要联网（`pnpm install` 走 npmmirror、`apk` 走阿里云、`next build`、`prisma generate`）。内网无公网，build 会失败。所以必须在外网机 build 成最终镜像，只把最终镜像传进内网。

## 1. 构建机：构建并导出镜像

把项目源码同步到构建机（排除依赖/产物缓存）：

```bash
# 在本机（或开发机）执行
rsync -av --exclude node_modules --exclude .next --exclude src-tauri/target \
  --exclude .git ./ builduser@<构建机>:/home/builduser/snapchat/
```

登入构建机，在项目根目录执行：

```bash
ssh builduser@<构建机>
cd ~/snapchat
./scripts/build-offline-images.sh
```

脚本会：拉 3 个基础镜像 → `docker build` app → 逐个 `docker save` 导出 4 个 tar（不合并、不压缩）→ 生成 sha256。
产物：`postgres.tar`、`minio.tar`、`mc.tar`、`app.tar` + `images.sha256`。

## 2. 传到内网机

把以下 8 个文件拷到内网机同一目录（如 `/opt/snapchat/`），保持结构：

```
/opt/snapchat/
├── postgres.tar
├── minio.tar
├── mc.tar
├── app.tar
├── images.sha256
├── docker-compose.intranet.yml
├── .env.intranet.example
└── scripts/intranet-deploy.sh
```

（U盘 / scp / sftp 视内网策略）

## 3. 内网机：部署

### 3.1 准备环境变量

```bash
cd /opt/snapchat
cp .env.intranet.example .env   # 若该文件一并带了过来；否则手写
# 编辑 .env，把 <内网IP> 换成实际地址，AUTH_SECRET 建议换成强随机值
```

### 3.2 一键部署

```bash
bash scripts/intranet-deploy.sh
```

脚本会：校验 sha256 → `docker load` → `compose up -d` → 打印状态与日志 → HTTP 冒烟。

### 3.3 手动验证

```bash
docker compose -f docker-compose.intranet.yml ps
curl -fsS http://localhost:3000/login
docker compose -f docker-compose.intranet.yml logs -f app
```

app 容器启动时 `docker-entrypoint.sh` 会自动 `prisma migrate deploy`，首次启动即建表。

## 4. 访问

- 应用：`http://<内网IP>:3000`
- MinIO 控制台：`http://<内网IP>:9001`（账号 snap / 密码 snapminio）

## 5. 注意事项

- **内网机不要执行 `up --build` 或 `docker compose build`**：无网络会失败。compose 文件已无 `build` 段且全 `pull_policy: never`。
- **端口**：3000 / 5432 / 9000 / 9001。
- **数据持久化**：named volumes `snapchat_pgdata`、`snapchat_miniodata`，重建容器数据不丢。
- **升级**：在构建机重新跑 `build-offline-images.sh` → 拷进来 → 内网 `docker load` → `docker compose -f docker-compose.intranet.yml up -d`（会重建 app 容器，数据保留）。

## 6. 文件清单

| 文件 | 用途 |
|---|---|
| `docker-compose.intranet.yml` | 内网部署编排（app 用预构建镜像、minio 固定版本、`pull_policy: never`） |
| `scripts/build-offline-images.sh` | 构建机：pull+build+save+sha256 |
| `scripts/intranet-deploy.sh` | 内网机：校验+load+up+冒烟 |
| `.env.intranet.example` | 内网环境变量模板 |
