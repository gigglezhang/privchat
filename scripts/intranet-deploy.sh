#!/usr/bin/env bash
# 内网 Linux amd64 机器上执行。兼容 docker-compose v1(如 1.26.x) 与 docker compose v2。
# 镜像压缩包 images.zip（或 images.tar.gz）已内含本脚本及以下全部文件，
# 解压后即满足目录结构；若散 tar 不齐脚本会再找压缩包自动解压：
#   ./postgres.tar ./minio.tar ./mc.tar ./redis.tar ./nginx.tar ./app.tar ./games.tar ./images.sha256
#   ./docker-compose.intranet.yml  ./nginx.conf  ./.env.intranet.example
#   ./scripts/intranet-deploy.sh
# 用法：bash scripts/intranet-deploy.sh
set -euo pipefail

# 脚本在 scripts/ 下，部署目录是上一层
DEPLOY_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$DEPLOY_DIR"

COMPOSE_FILE="docker-compose.intranet.yml"
SHA="images.sha256"
TARS=(postgres.tar minio.tar mc.tar redis.tar nginx.tar app.tar games.tar)

echo "==> 0/6 前置检查：docker / compose / 文件"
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
NEED_EXTRACT=0
for f in "${TARS[@]}" "$SHA"; do
  [ -f "$f" ] || NEED_EXTRACT=1
done
if [ "$NEED_EXTRACT" = "1" ]; then
  if [ -f images.zip ]; then
    echo "==> 解压镜像包 images.zip"
    if command -v unzip >/dev/null 2>&1; then
      unzip -o images.zip
    elif command -v python3 >/dev/null 2>&1; then
      python3 -m zipfile -e images.zip .
    else
      echo "解压 images.zip 需要 unzip 或 python3，请先安装其中之一"; exit 1
    fi
  elif [ -f images.tar.gz ]; then
    echo "==> 解压镜像包 images.tar.gz"
    tar -xzf images.tar.gz
  else
    echo "缺少镜像文件：既无完整 tar，也无 images.zip/images.tar.gz（在 $DEPLOY_DIR）"; exit 1
  fi
fi

for f in "${TARS[@]}" "$SHA" "$COMPOSE_FILE" "nginx.conf" ".env.intranet.example"; do
  [ -f "$f" ] || { echo "缺少文件：$f（在 $DEPLOY_DIR）"; exit 1; }
done

# .env 不存在则从示例生成（app 通过 env_file 读取）
if [ ! -f .env ]; then
  cp .env.intranet.example .env
  echo "已生成 .env（默认值=localhost；其他机器访问请编辑 .env 把 localhost 换成内网 IP）"
fi

echo "==> 1/6 校验镜像包完整性 (sha256)"
sha256sum -c "$SHA"

echo "==> 2/6 载入镜像 (docker load)"
for f in "${TARS[@]}"; do
  echo "  loading $f"
  docker load -i "$f"
done

echo "==> 3/6 确认镜像就位"
docker images | grep -E 'postgres:16-alpine|minio/minio|minio/mc|redis:7-alpine|nginx:1.27-alpine|snapchat-app|snapchat-games' || true

echo "==> 4/6 启动服务 (compose up -d)"
"${COMPOSE[@]}" -f "$COMPOSE_FILE" up -d

echo "==> 5/6 等待并查看状态"
sleep 6
"${COMPOSE[@]}" -f "$COMPOSE_FILE" ps

echo "==> 6/6 冒烟验证"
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
