#!/bin/sh
set -e

echo "[entrypoint] running prisma migrate deploy..."
pnpm exec prisma migrate deploy

echo "[entrypoint] starting server..."
exec env NODE_ENV=production pnpm exec tsx server/index.ts
