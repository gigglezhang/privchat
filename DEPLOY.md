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
  | redis | `7-alpine` |
  | nginx | `1.27-alpine` |
  | app | `snapchat-app:latest`（本地构建） |
  | games | `snapchat-games:latest`（本地构建，小游戏子应用） |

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

脚本会：拉 5 个基础镜像 → `docker build` app + games → 逐个 `docker save` 导出 7 个 tar → 生成 sha256 → 连同部署所需文件（compose/nginx/.env 模板/部署脚本）打成一个压缩包（有 `zip` 用 `images.zip`，否则退为 `images.tar.gz`）。
产物：单个压缩包 `images.zip`（或 `images.tar.gz`），内含 7 个镜像 tar + `images.sha256` + 部署所需全部文件。

## 2. 传到内网机

只需把压缩包拷到内网机（如 `/opt/snapchat/`），解压后即得完整目录结构：

```bash
cd /opt/snapchat
unzip images.zip        # 无 unzip 时：python3 -m zipfile -e images.zip .；tar.gz 则：tar -xzf images.tar.gz
```

解压后结构：

```
/opt/snapchat/
├── postgres.tar / minio.tar / mc.tar / redis.tar / nginx.tar / app.tar / games.tar
├── images.sha256
├── docker-compose.intranet.yml
├── nginx.conf
├── .env.intranet.example
└── scripts/intranet-deploy.sh
```

（U盘 / scp / sftp 视内网策略）

## 3. 内网机：部署

### 3.1 准备环境变量

部署脚本会在 `.env` 不存在时自动 `cp .env.intranet.example .env`（默认 localhost，可直接跑）。
若要从**其他机器**访问，先编辑 `.env` 把三处 `localhost` 换成内网 IP（`AUTH_URL` / `S3_PUBLIC_ENDPOINT` / `NEXT_PUBLIC_APP_URL`），`AUTH_SECRET` 建议换成强随机值（`openssl rand -base64 32`）。

### 3.2 一键部署

```bash
bash scripts/intranet-deploy.sh
```

脚本会：自动判断 compose 命令（`docker compose` v2 优先，退而 `docker-compose` v1）→ 解压镜像包（zip 用 unzip/python3，tar.gz 用 tar）→ 校验 sha256 → `docker load` → `compose up -d` → 打印状态与日志 → HTTP 冒烟。

> 兼容性：`docker-compose.intranet.yml` 用 `version: "2.4"` + `env_file`，**同时兼容 docker-compose v1（如 1.26.x）和 docker compose v2**，无需在内网机升级 compose。

### 3.3 手动验证

```bash
# 二选一：docker compose（v2）或 docker-compose（v1），脚本已自动判断
docker compose -f docker-compose.intranet.yml ps
curl -fsS http://localhost:8000/login
docker compose -f docker-compose.intranet.yml logs -f app
```

数据库迁移由独立的 `migrate` 一次性容器执行；app 各副本启动时会等待迁移完成（`docker-entrypoint.sh` 轮询 `_prisma_migrations`）再启动，首次启动即建表。

### 3.4 多节点扩缩容

app 是无状态节点（会话 JWT、数据在 PG/MinIO、实时协调在 Redis），用 `--scale` 动态扩缩：

```bash
docker compose -f docker-compose.intranet.yml up -d --scale app=4
```

- 客户端固定走 WebSocket，nginx 按 Docker DNS 轮询分发，扩缩容 5 秒内自动感知，无需 reload。
- 对外访问入口始终是 nginx 的 `:8000`，app 容器不暴露宿主机端口。
- 建议节点数 2~10；更大规模把 app 容器分布到多台机器（指向同一套 Redis/PG/MinIO），nginx upstream 改为静态列表。

## 4. 访问

- 应用：`http://<内网IP>:8000`（nginx 入口）
- MinIO 控制台：`http://<内网IP>:9001`（账号 snap / 密码 snapminio）

## 5. 注意事项

- **内网机不要执行 `up --build` 或 `build`**：无网络会失败。compose 文件无 `build` 段；镜像已 `docker load` 到本地，缺镜像才拉的默认行为不会触发联网。
- **兼容老 compose**：compose 文件用 `version: "2.4"` + `env_file`，未用 `pull_policy` / `service_completed_successfully` / `${VAR:-default}` 这些 v1（1.26.x）不支持的语法。app 启动不需等待建桶（bucket 仅上传附件时才用，minio-init 自旋重试异步完成）。
- **端口**：8000（应用入口）/ 5432 / 9000 / 9001；redis:6379 与 app:3000 仅容器网络内部可达。
- **数据持久化**：named volumes `snapchat_pgdata`、`snapchat_miniodata`，重建容器数据不丢；redis 纯内存（adapter 总线 + presence + 游戏状态），重启自动恢复（进行中的游戏会丢失，聊天里的游戏卡片不受影响）。
- **games 子应用**：`snapchat-games` 承载「你画我猜」等小游戏，经 nginx 同域 `/games/` 访问，单副本部署（游戏状态在内存锁 + Redis，广播走 redis-adapter）；`GAME_TICKET_SECRET` / `GAME_INTERNAL_SECRET` 必须与 app 一致，否则无法进入游戏或无法回传比分。
- **升级**：日常迭代只变 app/games，用增量升级包（见下节「应用升级」），不用重打全量镜像包。

## 5.1 应用升级（仅 app/games，日常迭代推荐）

基础镜像（postgres/minio/redis/nginx）不变，每次只需打 app + games 的增量升级包。

### 构建机

```bash
cd ~/snapchat
./scripts/build-app-upgrade.sh
```

产物：`app-upgrade.zip`（或 `app-upgrade.tar.gz`），内含 `app.tar` / `games.tar` / `app-upgrade.sha256` + `scripts/intranet-upgrade.sh` + `config/`（compose/nginx/.env 模板，随包同步）。

### 内网机

把升级包拷到部署目录（如 `/opt/snapchat/`），解压后执行：

```bash
cd /opt/snapchat
unzip app-upgrade.zip        # 无 unzip 时：python3 -m zipfile -e app-upgrade.zip .；tar.gz 则：tar -xzf app-upgrade.tar.gz
bash scripts/intranet-upgrade.sh
```

脚本会：校验 sha256 → `docker load` 仅 app/games → 同步 `config/` 下配置（有变化先备份为 `*.bak.时间戳`，**`.env` 不动**）→ `compose up -d`（镜像变化自动只重建 migrate/app/games，migrate 重跑新迁移）→ 自动保持 app 原副本数 → HTTP 冒烟。
postgres/minio/redis 不重建，数据保留；若 `nginx.conf` 有变化会自动重建 nginx 使其生效。

> 首次升级前内网机上没有 `intranet-upgrade.sh`，先解压升级包即可获得该脚本（与现有 `intranet-deploy.sh` 互不干扰）。

## 6. 文件清单

| 文件 | 用途 |
|---|---|
| `docker-compose.intranet.yml` | 内网部署编排（`version: "2.4"` + `env_file`，兼容 compose v1/v2；app 无状态可多副本 `--scale`，redis/nginx/migrate 配套） |
| `nginx.conf` | 多节点负载均衡：WebSocket Upgrade + Docker DNS 动态解析（扩容免 reload） |
| `scripts/build-offline-images.sh` | 构建机：全量（首次部署用）pull+build+save+sha256+打成单个压缩包（zip/tar.gz） |
| `scripts/intranet-deploy.sh` | 内网机：全量首次部署，自动识别 compose(v1/v2)+解压+校验+load+up+冒烟 |
| `scripts/build-app-upgrade.sh` | 构建机：增量升级包（日常迭代用），只 build/save app+games，配置归入 config/ 随包同步 |
| `scripts/intranet-upgrade.sh` | 内网机：增量升级，load app/games+配置备份同步+保持副本数+冒烟（.env 不动，数据保留） |
| `.env.intranet.example` | 内网环境变量模板 |
