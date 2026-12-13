import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { config as loadEnv } from "dotenv";
import { defineConfig } from "prisma/config";
import { getMigrationDatabaseUrl } from "./src/prisma/database-url";

const backendDirectory = dirname(fileURLToPath(import.meta.url));
loadEnv({
  path: [
    resolve(backendDirectory, "../.env"),
    resolve(backendDirectory, ".env"),
  ],
});

export default defineConfig({
  schema: "prisma/schema.prisma",
  datasource: {
    url: getMigrationDatabaseUrl(),
  },
});