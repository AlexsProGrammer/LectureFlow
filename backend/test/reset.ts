import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import Redis from "ioredis";
import pg from "pg";
import { applyTestEnv, testEnv } from "./testEnv.js";

/** Empties the test database and Redis and creates the current schema. */
export async function resetTestServices() {
  applyTestEnv();

  const client = new pg.Client({ connectionString: testEnv.DATABASE_URL });
  await client.connect();
  await client.query("DROP SCHEMA public CASCADE; CREATE SCHEMA public;");
  await client.end();

  const redis = new Redis(testEnv.REDIS_URL);
  await redis.flushall();
  redis.disconnect();

  execFileSync("pnpm", ["exec", "drizzle-kit", "push", "--force"], {
    cwd: fileURLToPath(new URL("..", import.meta.url)),
    env: process.env,
    stdio: "pipe",
  });
}
