import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { config as loadEnv } from "dotenv";
import { defineConfig, env } from "prisma/config";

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
    url: env("DATABASE_URL"), // postgres://user:pass@host:5432/db
  },
});