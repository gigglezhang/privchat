#!/bin/sh
set -e

# 直接调用 node，不经 corepack/pnpm（运行时不联网，corepack 会去查 npm registry 导致离线失败）
# 多副本部署：迁移由 compose 里独立的 migrate 一次性容器执行；这里等它跑完再启动，避免并发迁移。
# 判定：_prisma_migrations 表存在且无 finished_at IS NULL（进行中/失败）的记录。
echo "[entrypoint] waiting for prisma migrations..."
until node -e '
const { PrismaClient } = require("@prisma/client");
const p = new PrismaClient();
p.$queryRawUnsafe("SELECT COUNT(*)::int AS c FROM \"_prisma_migrations\" WHERE finished_at IS NULL")
  .then((r) => process.exit(Number(r[0].c) === 0 ? 0 : 1))
  .catch(() => process.exit(1))
  .finally(() => p.$disconnect());
'; do
  echo "[entrypoint] migrations not ready yet, retry in 2s..."
  sleep 2
done

echo "[entrypoint] starting server..."
exec env NODE_ENV=production node_modules/.bin/tsx server/index.ts
