#!/usr/bin/env bash
# 应用升级脚本：内网 Linux amd64 机器上执行，只升级 app + games（基础服务不动）。
# 适用于日常版本迭代；首次部署请用 scripts/intranet-deploy.sh（全量）。
# 升级包 app-upgrade.zip（或 app-upgrade.tar.gz）解压后结构：
#   ./app.tar ./games.tar ./app-upgrade.sha256
#   ./scripts/intranet-upgrade.sh
#   ./config/docker-compose.intranet.yml ./config/nginx.conf ./config/.env.intranet.example
# 用法：bash scripts/intranet-upgrade.sh
# 行为：校验 -> docker load(app/games) -> 同步配置（有变化先备份为 *.bak.时间戳，.env 不动）
#       -> compose up -d（镜像变化自动重建 migrate/app/games，migrate 重跑新迁移）
#       -> 保持 app 原副本数 -> 冒烟。postgres/minio/redis 不重建，数据保留。
set -euo pipefail

# 脚本在 scripts/ 下，部署目录是上一层
DEPLOY_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$DEPLOY_DIR"

COMPOSE_FILE="docker-compose.intranet.yml"
SHA="app-upgrade.sha256"
TARS=(app.tar games.tar)

echo "==> 0/7 前置检查：docker / compose / 文件"
command -v docker >/dev/null || { echo "未找到 docker，请先安装 Docker Engine"; exit 1; }

# 自动判断可用的 compose：优先 docker compose(v2)，退而 docker-compose(v1)
COMPOSE=()
if docker compose version >/dev/null 2>&1; then
  COMPOSE=(docker compose)
elif command -v docker-compose >/dev/null 2>&1; then
  COMPOSE=(docker-compose)
else
  echo "未找到 docker compose(v2) 或 docker-compose(v1)，请先安装其中之一"; exit 1
fi
COMPOSE_VER="$("${COMPOSE[@]}" version 2>/dev/null | head -1 || true)"
echo "使用 compose：${COMPOSE[*]}（$COMPOSE_VER）"

# 散 tar 不齐且存在压缩包时，先解压（zip 用 unzip/python3，tar.gz 用 tar）
# 注意：包内配置在 config/ 下，解压不会覆盖线上 docker-compose.intranet.yml / nginx.conf / .env
NEED_EXTRACT=0
for f in "${TARS[@]}" "$SHA"; do
  [ -f "$f" ] || NEED_EXTRACT=1
done
if [ "$NEED_EXTRACT" = "1" ]; then
  if [ -f app-upgrade.zip ]; then
    echo "==> 解压升级包 app-upgrade.zip"
    if command -v unzip >/dev/null 2>&1; then
      unzip -o app-upgrade.zip
    elif command -v python3 >/dev/null 2>&1; then
      python3 -m zipfile -e app-upgrade.zip .
    else
      echo "解压 app-upgrade.zip 需要 unzip 或 python3，请先安装其中之一"; exit 1
    fi
  elif [ -f app-upgrade.tar.gz ]; then
    echo "==> 解压升级包 app-upgrade.tar.gz"
    tar -xzf app-upgrade.tar.gz
  else
    echo "缺少升级文件：既无完整 tar，也无 app-upgrade.zip/app-upgrade.tar.gz（在 $DEPLOY_DIR）"; exit 1
  fi
fi

for f in "${TARS[@]}" "$SHA"; do
  [ -f "$f" ] || { echo "缺少文件：$f（在 $DEPLOY_DIR）"; exit 1; }
done

[ -f .env ] || { echo "缺少 .env：本脚本只做升级，首次部署请先运行 scripts/intranet-deploy.sh"; exit 1; }

echo "==> 1/7 校验升级包完整性 (sha256)"
sha256sum -c "$SHA"

echo "==> 2/7 载入镜像 (docker load app/games)"
for f in "${TARS[@]}"; do
  echo "  loading $f"
  docker load -i "$f"
done

echo "==> 3/7 同步配置文件（有变化先备份为 *.bak.时间戳；.env 不覆盖）"
TS="$(date +%Y%m%d%H%M%S)"
NGINX_CHANGED=0
if [ -d config ]; then
  for f in docker-compose.intranet.yml nginx.conf .env.intranet.example; do
    [ -f "config/$f" ] || continue
    if [ -f "$f" ] && cmp -s "config/$f" "$f"; then
      continue  # 无变化
    fi
    [ -f "$f" ] && cp "$f" "$f.bak.$TS" && echo "  已备份旧配置：$f.bak.$TS"
    cp "config/$f" "$f"
    echo "  已更新：$f"
    [ "$f" = "nginx.conf" ] && NGINX_CHANGED=1
  done
else
  echo "  包内无 config/ 目录，跳过配置同步"
fi

echo "==> 4/7 记录当前 app 副本数"
APP_REPLICAS=0
for cid in $("${COMPOSE[@]}" -f "$COMPOSE_FILE" ps -q app 2>/dev/null); do
  [ "$(docker inspect -f '{{.State.Running}}' "$cid" 2>/dev/null)" = "true" ] && APP_REPLICAS=$((APP_REPLICAS + 1))
done
[ "$APP_REPLICAS" -ge 1 ] || APP_REPLICAS=1
echo "  当前 app 副本数：$APP_REPLICAS（升级后保持）"

echo "==> 5/7 重建 app/games/migrate (compose up -d --scale app=$APP_REPLICAS)"
# 镜像 ID 已因 docker load 改变，compose 只重建镜像/配置变化的服务：
# migrate（重跑新迁移）、app、games；postgres/minio/redis 不动，数据保留。
"${COMPOSE[@]}" -f "$COMPOSE_FILE" up -d --scale app="$APP_REPLICAS"

# nginx 镜像未变不会自动重建；nginx.conf 有变化时需强制重建使其生效
if [ "$NGINX_CHANGED" = "1" ]; then
  echo "==> 检测到 nginx.conf 有变化，重建 nginx 使新配置生效"
  "${COMPOSE[@]}" -f "$COMPOSE_FILE" up -d --no-deps --force-recreate nginx
fi

echo "==> 6/7 等待并查看状态"
sleep 6
"${COMPOSE[@]}" -f "$COMPOSE_FILE" ps

echo "==> 7/7 冒烟验证"
echo "--- migrate 日志尾部（确认新迁移已应用） ---"
"${COMPOSE[@]}" -f "$COMPOSE_FILE" logs --tail=20 migrate || true
echo "--- app 日志尾部 ---"
"${COMPOSE[@]}" -f "$COMPOSE_FILE" logs --tail=30 app || true
echo "--- HTTP 冒烟（经 nginx :8000） ---"
if curl -fsS http://localhost:8000/login >/dev/null 2>&1; then
  echo "app ok: http://localhost:8000/login 200"
else
  echo "app 尚未就绪，可能还在等 prisma migrate / 启动；稍后再试："
  echo "  ${COMPOSE[*]} -f $COMPOSE_FILE logs -f app"
fi
if curl -fsS http://localhost:8000/games/ >/dev/null 2>&1; then
  echo "games ok: http://localhost:8000/games/ 200"
else
  echo "games 尚未就绪；稍后查看："
  echo "  ${COMPOSE[*]} -f $COMPOSE_FILE logs -f games"
fi
echo ""
echo "升级完成。基础服务（postgres/minio/redis）未重建，数据保留。"
