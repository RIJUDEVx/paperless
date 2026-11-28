# One image for the migrate, server and worker services; compose picks the command.
# The server and worker run their TypeScript directly on Node's type stripping, so
# there is no build step and the code that runs is the code that was reviewed.
FROM node:24-slim
RUN npm install -g pnpm@12.6.0
WORKDIR /app
COPY . .
RUN --mount=type=cache,target=/pnpm-store pnpm install --frozen-lockfile --store-dir /pnpm-store --ignore-scripts
ENV NODE_ENV=production
USER node
CMD ["node", "apps/server/src/main.ts"]
