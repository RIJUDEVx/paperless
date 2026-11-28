FROM node:24-slim AS builder
RUN npm install -g pnpm@12.6.0
WORKDIR /app
COPY . .
# Lifecycle scripts install git hooks (no git here); the build needs only varlock codegen.
RUN --mount=type=cache,target=/pnpm-store pnpm install --frozen-lockfile --store-dir /pnpm-store --ignore-scripts && pnpm exec varlock codegen --path ./apps/web/
ENV NODE_ENV=production
RUN cd apps/web && pnpm run build

FROM node:24-slim AS runner
WORKDIR /app
ENV NODE_ENV=production
COPY --from=builder /app /app
ENV HOST=0.0.0.0
ENV PORT=3001
EXPOSE 3001
# SSR chunks require workspace dependencies at runtime
WORKDIR /app/apps/web
USER node
CMD ["node", ".output/server/index.mjs"]
