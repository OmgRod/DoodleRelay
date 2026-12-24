FROM node:24-slim AS base
WORKDIR /app

RUN apt-get update -y \
  && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/*

FROM base AS deps
COPY package.json package-lock.json* ./
COPY shims ./shims
COPY prisma ./prisma
RUN npm ci

FROM deps AS builder
ARG VITE_UMAMI_WEBSITE_ID=
ENV VITE_UMAMI_WEBSITE_ID=$VITE_UMAMI_WEBSITE_ID
COPY . .
RUN npx prisma contract emit --config prisma.config.mjs
RUN npm run build

FROM base AS runner
ENV NODE_ENV=production
ENV HOST=0.0.0.0
ENV PORT=3000

COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/package.json ./package.json
COPY --from=builder /app/prisma ./prisma
COPY --from=builder /app/src/prisma ./src/prisma
COPY --from=builder /app/migrations ./migrations
COPY --from=builder /app/prisma.config.mjs ./prisma.config.mjs
COPY --from=builder /app/shims ./shims
COPY --from=builder /app/docker ./docker
COPY --from=builder /app/dist ./dist

EXPOSE 3000
CMD ["sh", "/app/docker/prisma-start.sh"]
