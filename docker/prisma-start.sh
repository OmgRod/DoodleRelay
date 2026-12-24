#!/bin/sh
set -e

# Sign an existing Prisma 5/6/7 database if it has no Prisma 8 signature yet.
# On a new empty database this fails and the migration below creates the tables.
npx prisma db sign --config prisma.config.mjs >/dev/null 2>&1 || true

npx prisma db migrate --config prisma.config.mjs

exec node dist/server/server.js
