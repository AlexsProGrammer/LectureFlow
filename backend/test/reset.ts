import { fileURLToPath } from "node:url";
import { Redis } from "ioredis";
import pg from "pg";
import { runMigrations } from "../src/db/migrate.js";
import { applyTestEnv, testEnv } from "./testEnv.js";

/** Empties the test database and Redis and applies the migrations. */
export async function resetTestServices() {
  applyTestEnv();

  const client = new pg.Client({ connectionString: testEnv.DATABASE_URL });
  await client.connect();
  await client.query("DROP SCHEMA IF EXISTS drizzle CASCADE; DROP SCHEMA public CASCADE; CREATE SCHEMA public;");
  await client.end();

  const redis = new Redis(testEnv.REDIS_URL);
  await redis.flushall();
  redis.disconnect();

  const pool = new pg.Pool({ connectionString: testEnv.DATABASE_URL });
  await runMigrations(pool, fileURLToPath(new URL("../drizzle", import.meta.url)));
  await pool.end();
}
