# ---------- deps: 全量依赖（含 devDependencies，用于构建） ----------
FROM node:22-alpine AS deps
RUN sed -i 's/dl-cdn.alpinelinux.org/mirrors.aliyun.com/g' /etc/apk/repositories \
  && apk add --no-cache libc6-compat \
  && corepack enable && corepack prepare pnpm@11.15.1 --activate \
  && pnpm config set registry https://registry.npmmirror.com \
  && pnpm config set fetch-retries 10 \
  && pnpm config set fetch-retry-mintimeout 15000 \
  && pnpm config set fetch-retry-maxtimeout 120000 \
  && pnpm config set fetch-timeout 600000 \
  && pnpm config set network-concurrency 4
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile

# ---------- builder: prisma generate + next build ----------
FROM deps AS builder
WORKDIR /app
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
RUN pnpm prisma generate && pnpm build

# ---------- prod-deps: 仅生产依赖 + 生成 Prisma Client ----------
FROM deps AS prod-deps
WORKDIR /app
COPY prisma ./prisma
RUN pnpm prisma generate && pnpm prune --prod

# ---------- runner ----------
FROM node:22-alpine AS runner
RUN sed -i 's/dl-cdn.alpinelinux.org/mirrors.aliyun.com/g' /etc/apk/repositories \
  && apk add --no-cache libc6-compat curl \
  && corepack enable && corepack prepare pnpm@11.15.1 --activate \
  && addgroup -S app && adduser -S app -G app
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000

COPY --from=prod-deps /app/node_modules ./node_modules
COPY --from=builder /app/.next ./.next
COPY public ./public
COPY package.json pnpm-workspace.yaml ./
COPY prisma ./prisma
COPY server ./server
COPY lib ./lib
COPY auth.ts middleware.ts tsconfig.json next.config.ts postcss.config.mjs ./
COPY docker-entrypoint.sh ./
RUN chmod +x docker-entrypoint.sh && chown -R app:app /app

USER app
EXPOSE 3000
HEALTHCHECK --interval=15s --timeout=5s --retries=10 --start-period=40s \
  CMD curl -fsS http://localhost:3000/login > /dev/null || exit 1

ENTRYPOINT ["./docker-entrypoint.sh"]
