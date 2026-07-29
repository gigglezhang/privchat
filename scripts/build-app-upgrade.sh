#!/usr/bin/env bash
# 应用升级包构建脚本：在「有公网的 linux/amd64」构建机上执行，从项目根目录运行：
#   ./scripts/build-app-upgrade.sh
# 与 build-offline-images.sh（全量，首次部署用）的区别：
#   只构建/打包 app + games 两个自建镜像，基础镜像（postgres/minio/redis/nginx）不变不打。
# 产物：单个压缩包 app-upgrade.zip（构建机无 zip 工具时退为 app-upgrade.tar.gz），结构：
#   app.tar / games.tar / app-upgrade.sha256
#   scripts/intranet-upgrade.sh
#   config/docker-compose.intranet.yml / config/nginx.conf / config/.env.intranet.example
#   （配置放 config/ 下，解压不会覆盖线上配置，由内网升级脚本比对备份后再替换）
# 内网机只需拷这一个文件到部署目录，解压后 bash scripts/intranet-upgrade.sh 即可。
set -euo pipefail

# 仓库根（脚本在 scripts/ 下，向上一层即项目根）
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

APP_TAG="snapchat-app:latest"
GAMES_TAG="snapchat-games:latest"

APP_TAR="app.tar"
GAMES_TAR="games.tar"
SHA="app-upgrade.sha256"
STAGE=".app-upgrade-stage"

echo "==> 1/4 构建 app/games 生产镜像（Dockerfile 内部走 npmmirror/阿里云，需联网）"
docker build -t "$APP_TAG" -f Dockerfile .
docker build -t "$GAMES_TAG" -f games/Dockerfile ./games

echo "==> 2/4 导出镜像为 tar 并生成 sha256 校验文件"
docker save "$APP_TAG"   -o "$APP_TAR"
docker save "$GAMES_TAG" -o "$GAMES_TAR"
sha256sum "$APP_TAR" "$GAMES_TAR" > "$SHA"

echo "==> 3/4 组装升级包目录结构（配置归入 config/，避免内网解压覆盖线上配置）"
rm -rf "$STAGE"
mkdir -p "$STAGE/scripts" "$STAGE/config"
mv "$APP_TAR" "$GAMES_TAR" "$SHA" "$STAGE/"
cp scripts/intranet-upgrade.sh "$STAGE/scripts/"
cp docker-compose.intranet.yml nginx.conf .env.intranet.example "$STAGE/config/"

echo "==> 4/4 打成单个升级包"
# zip 优先；构建机没有 zip 工具时退为 tar.gz
if command -v zip >/dev/null 2>&1; then
  PKG="app-upgrade.zip"
  rm -f "$PKG" app-upgrade.tar.gz
  (cd "$STAGE" && zip -9 -r "$ROOT/$PKG" app.tar games.tar "$SHA" scripts config)
else
  echo "未找到 zip，改用 tar.gz 打包"
  PKG="app-upgrade.tar.gz"
  rm -f "$PKG" app-upgrade.zip
  tar -czf "$PKG" -C "$STAGE" app.tar games.tar "$SHA" scripts config
fi

rm -rf "$STAGE"

echo ""
echo "完成。产物：$PKG（app/games 镜像 tar + $SHA + config/ 配置 + 内网升级脚本）"
ls -lh "$PKG"
echo ""
echo "下一步：把 $PKG 拷到内网机部署目录（如 /opt/snapchat/），解压后执行："
if [ "$PKG" = "app-upgrade.zip" ]; then
  echo "  unzip $PKG        # 无 unzip 时：python3 -m zipfile -e $PKG ."
else
  echo "  tar -xzf $PKG"
fi
echo "  bash scripts/intranet-upgrade.sh"
