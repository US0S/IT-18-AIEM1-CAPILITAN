import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { config as loadEnv } from "dotenv";
import { defineConfig } from "prisma/config";

const backendDirectory = dirname(fileURLToPath(import.meta.url));
loadEnv({
  path: [
    resolve(backendDirectory, "../.env"),
    resolve(backendDirectory, ".env"),
  ],
});

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "npm run prisma:seed",
  },
  datasource: {
    url: process.env["DATABASE_URL"],
  },
});
