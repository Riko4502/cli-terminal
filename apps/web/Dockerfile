# ── Stage 1: Install dependencies ──
FROM node:22-alpine AS deps

WORKDIR /app

# Install pnpm
RUN corepack enable && corepack prepare pnpm@11.22.0 --activate

COPY pnpm-workspace.yaml pnpm-lock.yaml package.json ./
COPY apps/web/package.json ./apps/web/
COPY packages/ ./packages/

# Install only web dependencies
RUN pnpm fetch --frozen-lockfile
RUN pnpm install --frozen-lockfile --prod-only

# ── Stage 2: Build ──
FROM node:22-alpine AS builder

WORKDIR /app

COPY . .

RUN corepack enable && corepack prepare pnpm@11.22.0 --activate

# Install all dependencies (including dev) for build
RUN pnpm install --frozen-lockfile

# Build web app
ENV NEXT_TELEMETRY_DISABLED=1
RUN pnpm --filter=web build

# ── Stage 3: Production ──
FROM node:22-alpine AS runner

WORKDIR /app

ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1

# Create non-root user
RUN addgroup --system --gid 1001 nodejs && \
    adduser --system --uid 1001 nextjs

# Copy built assets
COPY --from=builder /app/apps/web/public ./apps/web/public
COPY --from=builder --chown=nextjs:nodejs /app/apps/web/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/apps/web/.next/static ./apps/web/.next/static

USER nextjs

EXPOSE 3000

ENV PORT=3000
ENV HOSTNAME="0.0.0.0"

CMD ["node", "apps/web/server.js", "--port", "3000"]
