import { loadEnvConfig } from "@next/env";
import { Pool } from "pg";

loadEnvConfig(process.cwd());

const globalForPool = globalThis as typeof globalThis & {
  celebriaPool?: Pool;
};

function createPool() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("يجب تعيين DATABASE_URL للاتصال بقاعدة PostgreSQL.");
  }
  return new Pool({
    connectionString,
    max: 10,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000,
  });
}

export const pool = globalForPool.celebriaPool ?? createPool();

if (process.env.NODE_ENV !== "production") {
  globalForPool.celebriaPool = pool;
}
