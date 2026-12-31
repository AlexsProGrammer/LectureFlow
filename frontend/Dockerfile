# Build from the repository root: docker build -f frontend/Dockerfile .
FROM node:22-alpine@sha256:83d923b3c7447fd998cbada9d918d67f64efc7375a104f4ce681f0e8cd496400 AS build
RUN corepack enable && corepack prepare pnpm@12.14.0 --activate
WORKDIR /app
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml .npmrc ./
COPY shared/package.json shared/
COPY backend/package.json backend/
COPY frontend/package.json frontend/
COPY e2e/package.json e2e/
COPY loadtest/package.json loadtest/
RUN pnpm install --frozen-lockfile --filter @lectureflow/frontend...
COPY shared/tsconfig.json shared/
COPY shared/src shared/src
COPY frontend frontend
RUN pnpm --filter @lectureflow/frontend... build

FROM caddy:2-alpine@sha256:003a97808e781aa9f7e75cc2f43d34d461099031faf5e20faefb9f61126836f0
COPY frontend/Caddyfile /etc/caddy/Caddyfile
COPY --from=build /app/frontend/dist /srv
