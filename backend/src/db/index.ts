import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import { config } from "../config.js";
import * as schema from "./schema.js";
import { logFailure } from "../lib/log.js";

const { Pool } = pg;

const pool = new Pool({
  connectionString: config.DATABASE_URL,
  // Live data is in Redis: Postgres sees logins, quizzes and saved results only.
  max: 10,
  connectionTimeoutMillis: 5_000,
  idleTimeoutMillis: 30_000,
  statement_timeout: 30_000,
});
// Without a listener, a lost idle connection (a restart of Postgres) ends the process.
pool.on("error", (err) => logFailure("database connection error", err));

export const db = drizzle(pool, { schema });
export { schema, pool };