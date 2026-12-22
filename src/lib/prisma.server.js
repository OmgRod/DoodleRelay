import { PrismaClient } from "@prisma/client";

const DATABASE_URL = process.env.DATABASE_URL || "file:./dev.db";

// Singleton Prisma client for server-side use only.
let prisma;
export function getPrisma() {
  if (!prisma) {
    prisma = new PrismaClient({ datasources: { db: { url: DATABASE_URL } } });
  }
  return prisma;
}