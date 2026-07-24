#!/usr/bin/env bash
# 内网 Linux amd64 机器上执行。前置：已装 Docker Engine + compose 插件。
# 本脚本与以下文件须放在同一目录（默认结构）：
#   ./postgres.tar ./minio.tar ./mc.tar ./app.tar ./images.sha256
#   ./docker-compose.intranet.yml
#   ./scripts/intranet-deploy.sh
# 用法：bash scripts/intranet-deploy.sh
set -euo pipefail

# 脚本在 scripts/ 下，部署目录是上一层
DEPLOY_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$DEPLOY_DIR"

COMPOSE_FILE="docker-compose.intranet.yml"
SHA="images.sha256"
TARS=(postgres.tar minio.tar mc.tar app.tar)

echo "==> 0/5 前置检查：docker / compose / 文件"
command -v docker >/dev/null || { echo "未找到 docker，请先安装 Docker Engine"; exit 1; }
docker compose version >/dev/null 2>&1 || { echo "未找到 docker compose 插件"; exit 1; }
for f in "${TARS[@]}" "$SHA" "$COMPOSE_FILE"; do
  [ -f "$f" ] || { echo "缺少文件：$f（在 $DEPLOY_DIR）"; exit 1; }
done

echo "==> 1/5 校验镜像包完整性 (sha256)"
sha256sum -c "$SHA"

echo "==> 2/5 载入镜像 (docker load)"
for f in "${TARS[@]}"; do
  echo "  loading $f"
  docker load -i "$f"
done

echo "==> 3/5 确认镜像就位"
docker images | grep -E 'postgres:16-alpine|minio/minio|minio/mc|snapchat-app' || true

echo "==> 4/5 启动服务 (compose up -d)"
docker compose -f "$COMPOSE_FILE" up -d

echo "==> 5/5 冒烟验证"
sleep 6
docker compose -f "$COMPOSE_FILE" ps
echo "--- app 日志尾部 ---"
docker compose -f "$COMPOSE_FILE" logs --tail=30 app || true
echo "--- HTTP 冒烟 ---"
if curl -fsS http://localhost:3000/login >/dev/null 2>&1; then
  echo "app ok: http://localhost:3000/login 200"
else
  echo "app 尚未就绪，可能还在跑 prisma migrate / 启动；稍后再试："
  echo "  docker compose -f $COMPOSE_FILE logs -f app"
fi
