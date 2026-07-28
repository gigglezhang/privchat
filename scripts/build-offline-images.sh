#!/usr/bin/env bash
# 在「有公网的 linux/amd64」构建机上执行，从项目根目录运行：./scripts/build-offline-images.sh
# 产物：单个压缩包 images.zip（构建机无 zip 工具时退为 images.tar.gz），内含 7 个镜像 tar + images.sha256
#   + docker-compose.intranet.yml / nginx.conf / .env.intranet.example / scripts/intranet-deploy.sh
# 内网机只需拷这一个文件，解压后 bash scripts/intranet-deploy.sh 即可。
set -euo pipefail

# 仓库根（脚本在 scripts/ 下，向上一层即项目根）
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

# 镜像清单（与 docker-compose.intranet.yml 严格一致）
PG_TAG="postgres:16-alpine"
MINIO_TAG="minio/minio:RELEASE.2025-09-07T16-13-09Z"
MC_TAG="minio/mc:RELEASE.2025-08-13T08-35-41Z"
REDIS_TAG="redis:7-alpine"
NGINX_TAG="nginx:1.27-alpine"
APP_TAG="snapchat-app:latest"
GAMES_TAG="snapchat-games:latest"

# 导出文件名（每个镜像单独一个 tar，最后统一打成一个压缩包）
PG_TAR="postgres.tar"
MINIO_TAR="minio.tar"
MC_TAR="mc.tar"
REDIS_TAR="redis.tar"
NGINX_TAR="nginx.tar"
APP_TAR="app.tar"
GAMES_TAR="games.tar"
SHA="images.sha256"

echo "==> 1/4 拉取基础镜像（原生 amd64）"
docker pull "$PG_TAG"
docker pull "$MINIO_TAG"
docker pull "$MC_TAG"
docker pull "$REDIS_TAG"
docker pull "$NGINX_TAG"

echo "==> 2/4 构建 app/games 生产镜像（Dockerfile 内部走 npmmirror/阿里云，需联网）"
docker build -t "$APP_TAG" -f Dockerfile .
docker build -t "$GAMES_TAG" -f games/Dockerfile ./games

echo "==> 3/4 逐个导出镜像为 tar（7 个文件）"
docker save "$PG_TAG"    -o "$PG_TAR"
docker save "$MINIO_TAG" -o "$MINIO_TAR"
docker save "$MC_TAG"    -o "$MC_TAR"
docker save "$REDIS_TAG" -o "$REDIS_TAR"
docker save "$NGINX_TAG" -o "$NGINX_TAR"
docker save "$APP_TAG"   -o "$APP_TAR"
docker save "$GAMES_TAG" -o "$GAMES_TAR"

echo "==> 4/4 生成 sha256 校验文件并打成一个压缩包"
sha256sum "$PG_TAR" "$MINIO_TAR" "$MC_TAR" "$REDIS_TAR" "$NGINX_TAR" "$APP_TAR" "$GAMES_TAR" > "$SHA"

# zip 优先；构建机没有 zip 工具时退为 tar.gz
# 部署所需文件一并打入（scripts/ 路径在包内保持结构，解压即用）
DEPLOY_FILES=(docker-compose.intranet.yml nginx.conf .env.intranet.example scripts/intranet-deploy.sh)
if command -v zip >/dev/null 2>&1; then
  PKG="images.zip"
  rm -f "$PKG" images.tar.gz
  zip -9 "$PKG" "$PG_TAR" "$MINIO_TAR" "$MC_TAR" "$REDIS_TAR" "$NGINX_TAR" "$APP_TAR" "$GAMES_TAR" "$SHA" "${DEPLOY_FILES[@]}"
else
  echo "未找到 zip，改用 tar.gz 打包"
  PKG="images.tar.gz"
  rm -f "$PKG" images.zip
  tar -czf "$PKG" "$PG_TAR" "$MINIO_TAR" "$MC_TAR" "$REDIS_TAR" "$NGINX_TAR" "$APP_TAR" "$GAMES_TAR" "$SHA" "${DEPLOY_FILES[@]}"
fi

# 散 tar 已进包，删除避免误拷（DEPLOY_FILES 是源文件，保留）
rm -f "$PG_TAR" "$MINIO_TAR" "$MC_TAR" "$REDIS_TAR" "$NGINX_TAR" "$APP_TAR" "$GAMES_TAR" "$SHA"

echo ""
echo "完成。产物：$PKG（内含 7 个镜像 tar + $SHA + 部署所需全部文件）"
ls -lh "$PKG"
echo ""
echo "下一步：只需把 $PKG 拷到内网机，然后："
if [ "$PKG" = "images.zip" ]; then
  echo "  unzip $PKG        # 无 unzip 时：python3 -m zipfile -e $PKG ."
else
  echo "  tar -xzf $PKG"
fi
echo "  bash scripts/intranet-deploy.sh"
