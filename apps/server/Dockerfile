# Stage 1: Build shared engine, multiplayer server, and 3D web frontend
FROM node:22-alpine AS builder
WORKDIR /app

COPY package.json package-lock.json tsconfig.base.json ./
COPY packages/shared/package.json ./packages/shared/
COPY apps/server/package.json ./apps/server/
COPY apps/mobile/package.json ./apps/mobile/

RUN npm ci

COPY packages/shared ./packages/shared
COPY apps/server ./apps/server
COPY apps/mobile/index.html apps/mobile/tsconfig.json apps/mobile/vite.config.ts ./apps/mobile/
COPY apps/mobile/public ./apps/mobile/public
COPY apps/mobile/src ./apps/mobile/src

RUN npm run build

# Stage 2: Production runtime (prod server deps + compiled dist for shared/server/mobile, non-root)
FROM node:22-alpine AS runner
WORKDIR /app

ENV NODE_ENV=production
ENV PORT=3001

COPY package.json package-lock.json ./
COPY packages/shared/package.json ./packages/shared/
COPY apps/server/package.json ./apps/server/
COPY apps/mobile/package.json ./apps/mobile/

RUN npm ci --omit=dev --workspace=packages/shared --workspace=apps/server --include-workspace-root \
  && npm cache clean --force

COPY --from=builder /app/packages/shared/dist ./packages/shared/dist
COPY --from=builder /app/apps/server/dist ./apps/server/dist
COPY --from=builder /app/apps/mobile/dist ./apps/mobile/dist

USER node
EXPOSE 3001

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:' + (process.env.PORT || 3001) + '/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"]

CMD ["node", "apps/server/dist/index.js"]
