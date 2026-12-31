# Build from the repository root: docker build -f backend/Dockerfile .
FROM node:22-alpine@sha256:83d923b3c7447fd998cbada9d918d67f64efc7375a104f4ce681f0e8cd496400 AS base
RUN corepack enable && corepack prepare pnpm@12.14.0 --activate
WORKDIR /app
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml .npmrc ./
COPY shared/package.json shared/
COPY backend/package.json backend/
COPY frontend/package.json frontend/
COPY e2e/package.json e2e/
COPY loadtest/package.json loadtest/

FROM base AS build
# `...` includes the workspace packages the backend depends on.
RUN pnpm install --frozen-lockfile --filter @lectureflow/backend...
COPY shared/tsconfig.json shared/
COPY shared/src shared/src
COPY backend/tsconfig.json backend/tsconfig.build.json backend/
COPY backend/src backend/src
RUN pnpm --filter @lectureflow/backend... build

FROM base AS dependencies
RUN pnpm install --frozen-lockfile --prod --filter @lectureflow/backend...

FROM node:22-alpine@sha256:83d923b3c7447fd998cbada9d918d67f64efc7375a104f4ce681f0e8cd496400
ENV NODE_ENV=production
WORKDIR /app/backend
# `node_modules/@lectureflow/shared` is a link to this folder.
COPY shared/package.json /app/shared/
COPY --from=dependencies /app/shared/node_modules /app/shared/node_modules
COPY --from=build /app/shared/dist /app/shared/dist
COPY --from=dependencies /app/node_modules /app/node_modules
COPY --from=dependencies /app/backend/node_modules ./node_modules
COPY backend/package.json ./
COPY --from=build /app/backend/dist ./dist
COPY backend/drizzle ./drizzle
# A new named volume takes over the owner of this folder.
RUN mkdir uploads && chown node:node uploads
USER node
EXPOSE 3000
CMD ["node", "dist/index.js"]
