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

# ---------- builder: next build ----------
FROM deps AS builder
WORKDIR /app
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
RUN pnpm build

# ---------- prod-deps: 仅生产依赖 ----------
FROM deps AS prod-deps
WORKDIR /app
RUN pnpm prune --prod

# ---------- runner ----------
FROM node:22-alpine AS runner
RUN sed -i 's/dl-cdn.alpinelinux.org/mirrors.aliyun.com/g' /etc/apk/repositories \
  && apk add --no-cache libc6-compat curl \
  && corepack enable && corepack prepare pnpm@11.15.1 --activate \
  && addgroup -S app && adduser -S app -G app
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3100

COPY --from=prod-deps /app/node_modules ./node_modules
COPY --from=builder /app/.next ./.next
COPY package.json server.ts tsconfig.json next.config.ts postcss.config.mjs ./
COPY src ./src
RUN chown -R app:app /app

USER app
EXPOSE 3100
HEALTHCHECK --interval=15s --timeout=5s --retries=10 --start-period=40s \
  CMD curl -fsS http://localhost:3100/games > /dev/null || exit 1

ENTRYPOINT ["node_modules/.bin/tsx", "server.ts"]
