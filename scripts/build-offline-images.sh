#!/usr/bin/env bash
# 在「有公网的 linux/amd64」构建机上执行，从项目根目录运行：./scripts/build-offline-images.sh
# 产物：4 个镜像 tar（postgres.tar / minio.tar / mc.tar / app.tar）+ images.sha256
# 之后把这些 + docker-compose.intranet.yml + .env.intranet.example + scripts/intranet-deploy.sh 拷到内网机。
set -euo pipefail

# 仓库根（脚本在 scripts/ 下，向上一层即项目根）
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

# 镜像清单（与 docker-compose.intranet.yml 严格一致）
PG_TAG="postgres:16-alpine"
MINIO_TAG="minio/minio:RELEASE.2025-09-07T16-13-09Z"
MC_TAG="minio/mc:RELEASE.2025-08-13T08-35-41Z"
APP_TAG="snapchat-app:latest"

# 导出文件名（每个镜像单独一个 tar，不合并、不压缩）
PG_TAR="postgres.tar"
MINIO_TAR="minio.tar"
MC_TAR="mc.tar"
APP_TAR="app.tar"
SHA="images.sha256"

echo "==> 1/4 拉取基础镜像（原生 amd64）"
docker pull "$PG_TAG"
docker pull "$MINIO_TAG"
docker pull "$MC_TAG"

echo "==> 2/4 构建 app 生产镜像（Dockerfile 内部走 npmmirror/阿里云，需联网）"
docker build -t "$APP_TAG" -f Dockerfile .

echo "==> 3/4 逐个导出镜像为 tar（4 个文件，不合并、不压缩）"
docker save "$PG_TAG"    -o "$PG_TAR"
docker save "$MINIO_TAG" -o "$MINIO_TAR"
docker save "$MC_TAG"    -o "$MC_TAR"
docker save "$APP_TAG"   -o "$APP_TAR"

echo "==> 4/4 生成 sha256 校验文件"
sha256sum "$PG_TAR" "$MINIO_TAR" "$MC_TAR" "$APP_TAR" > "$SHA"

echo ""
echo "完成。产物："
ls -lh "$PG_TAR" "$MINIO_TAR" "$MC_TAR" "$APP_TAR" "$SHA"
echo ""
echo "下一步：把以下文件拷到内网机同一目录："
echo "  $ROOT/$PG_TAR"
echo "  $ROOT/$MINIO_TAR"
echo "  $ROOT/$MC_TAR"
echo "  $ROOT/$APP_TAR"
echo "  $ROOT/$SHA"
echo "  $ROOT/docker-compose.intranet.yml"
echo "  $ROOT/.env.intranet.example"
echo "  $ROOT/scripts/intranet-deploy.sh"
