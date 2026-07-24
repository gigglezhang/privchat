#!/bin/sh
set -e

# 直接调用 node_modules/.bin，不经 corepack/pnpm（运行时不联网，corepack 会去查 npm registry 导致离线失败）
echo "[entrypoint] running prisma migrate deploy..."
node_modules/.bin/prisma migrate deploy

echo "[entrypoint] starting server..."
exec env NODE_ENV=production node_modules/.bin/tsx server/index.ts
