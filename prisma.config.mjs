import "dotenv/config";
import process from "node:process";
import { definePrismaConfig } from "prisma/config";
import { defineConfig, postgres16, postgresDriver, prisma7Schema } from "@prisma/orm-postgres/config";

export default definePrismaConfig({
  orm: defineConfig({
    contract: prisma7Schema("prisma/schema.prisma", {
      requiredCapabilities: [...postgres16, ...postgresDriver],
    }),
    output: "src/prisma",
    db: {
      connection: process.env.DATABASE_URL,
    },
  }),
});
