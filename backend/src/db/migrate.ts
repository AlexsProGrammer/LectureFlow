import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import type pg from "pg";

/** Arbitrary, but the same for every instance. */
const MIGRATION_LOCK = 727_001;

/** Applies pending migrations. Instances starting together wait for each other. */
export async function runMigrations(pool: pg.Pool, migrationsFolder: string) {
  const client = await pool.connect();
  try {
    // A migration, or waiting for another instance, may take longer than any request.
    await client.query("SET statement_timeout = 0");
    await client.query("SELECT pg_advisory_lock($1)", [MIGRATION_LOCK]);
    try {
      await migrate(drizzle(client), { migrationsFolder });
    } finally {
      await client.query("SELECT pg_advisory_unlock($1)", [MIGRATION_LOCK]);
    }
  } finally {
    // Not back into the pool: it has no time limit any more.
    client.release(true);
  }
}
