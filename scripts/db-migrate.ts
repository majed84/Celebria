import { loadEnvConfig } from "@next/env";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { pool } from "../src/lib/db/pool";

loadEnvConfig(process.cwd());

async function main() {
  const client = await pool.connect();
  try {
    await client.query("SELECT pg_advisory_lock($1)", [803202610]);
    await client.query(`
      CREATE TABLE IF NOT EXISTS celebria_schema_migrations (
        name text PRIMARY KEY,
        applied_at timestamptz NOT NULL DEFAULT now()
      )
    `);
    const migrationDirectory = path.join(process.cwd(), "db", "migrations");
    const migrations = (await readdir(migrationDirectory))
      .filter((name) => /^\d{4}_[a-z0-9_-]+\.sql$/i.test(name))
      .sort();

    for (const name of migrations) {
      const { rows } = await client.query(
        "SELECT 1 FROM celebria_schema_migrations WHERE name = $1",
        [name],
      );
      if (rows.length) continue;

      const sql = await readFile(path.join(migrationDirectory, name), "utf8");
      await client.query("BEGIN");
      try {
        await client.query(sql);
        await client.query(
          "INSERT INTO celebria_schema_migrations(name) VALUES ($1)",
          [name],
        );
        await client.query("COMMIT");
        console.info(`Applied ${name}`);
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      }
    }
    console.info("PostgreSQL migrations are up to date.");
  } finally {
    try {
      await client.query("SELECT pg_advisory_unlock($1)", [803202610]);
    } finally {
      client.release();
      await pool.end();
    }
  }
}

main().catch((error: unknown) => {
  console.error("Database migration failed.", error);
  process.exitCode = 1;
});
