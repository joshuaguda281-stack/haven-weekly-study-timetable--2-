# syntax=docker/dockerfile:1

# ---- Build stage: install deps, build the client, bundle the server ----
FROM node:24-alpine AS build
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

COPY . .
# Build the client bundle into dist/
RUN npm run build
# Compile the TypeScript server to a single plain-JS ESM file
RUN npx esbuild server.ts --bundle --platform=node --format=esm \
    --outfile=server.js --packages=external

# ---- Runtime stage: production server only ----
FROM node:24-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=3000

COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund \
    && npm cache clean --force

COPY --from=build /app/dist ./dist
COPY --from=build /app/server.js ./server.js

EXPOSE 3000
CMD ["node", "server.js"]
