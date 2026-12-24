# Umami built with a base path, so the dashboard can live under /admin/stats.
# Based on the official Umami Dockerfile (v3.5.1).
ARG NODE_IMAGE_VERSION="22.23.5-alpine"
ARG PNPM_VERSION="12.3.4"
ARG PRISMA_VERSION="7.10.0"
ARG UMAMI_VERSION="v3.5.1"

FROM node:${NODE_IMAGE_VERSION} AS deps
ARG PNPM_VERSION
ARG UMAMI_VERSION

RUN apk add --no-cache libc6-compat git
WORKDIR /app

RUN npm install -g pnpm@${PNPM_VERSION}
RUN git clone --depth 1 --branch ${UMAMI_VERSION} https://github.com/umami-software/umami.git .
RUN printf 'strictDepBuilds: false\n' >> pnpm-workspace.yaml
RUN pnpm install --frozen-lockfile

FROM node:${NODE_IMAGE_VERSION} AS builder
ARG PNPM_VERSION
ARG BASE_PATH=/admin/stats

WORKDIR /app
RUN npm install -g pnpm@${PNPM_VERSION}

COPY --from=deps /app/node_modules ./node_modules
COPY --from=deps /app/packages/api-client/node_modules ./packages/api-client/node_modules
COPY --from=deps /app/packages/mcp/node_modules ./packages/mcp/node_modules
COPY --from=deps /app/ .

ARG BASE_PATH
ENV BASE_PATH=$BASE_PATH
ENV NEXT_TELEMETRY_DISABLED=1
ENV DATABASE_URL="postgresql://user:pass@localhost:5432/dummy"

RUN pnpm build:docker

FROM node:${NODE_IMAGE_VERSION} AS runner
WORKDIR /app

ARG NODE_OPTIONS
ARG PNPM_VERSION
ARG PRISMA_VERSION

ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV NODE_OPTIONS=$NODE_OPTIONS

RUN addgroup --system --gid 1001 nodejs
RUN adduser --system --uid 1001 nextjs

RUN set -x \
    && apk add --no-cache curl libc6-compat \
    && npm install -g pnpm@${PNPM_VERSION} \
    && rm -rf /usr/local/lib/node_modules/npm /usr/local/bin/npm /usr/local/bin/npx

RUN echo {} > package.json

COPY --from=deps /app/pnpm-workspace.yaml /tmp/pnpm-workspace.yaml
RUN printf "allowBuilds:\n  '@prisma/engines': true\n  prisma: false\nverifyDepsBeforeRun: false\n" > pnpm-workspace.yaml \
    && awk '/^overrides:/{f=1;print;next} f&&/^[^ #]/{f=0} f' /tmp/pnpm-workspace.yaml >> pnpm-workspace.yaml \
    && rm /tmp/pnpm-workspace.yaml

RUN pnpm add npm-run-all dotenv chalk semver \
    prisma@${PRISMA_VERSION} \
    @prisma/client@${PRISMA_VERSION} \
    @prisma/adapter-pg@${PRISMA_VERSION}

RUN ls node_modules/.pnpm/@prisma+engines@${PRISMA_VERSION}/node_modules/@prisma/engines/*engine* \
    || (echo "ERROR: Prisma engine binaries missing" && exit 1)

COPY --from=builder --chown=nextjs:nodejs /app/public ./public
COPY --from=builder /app/prisma ./prisma
COPY --from=builder /app/prisma.config.ts ./prisma.config.ts
COPY --from=builder /app/scripts ./scripts
COPY --from=builder /app/generated ./generated
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static

USER nextjs

EXPOSE 3000

ENV HOSTNAME=0.0.0.0
ENV PORT=3000

CMD ["sh", "scripts/start-docker.sh"]
