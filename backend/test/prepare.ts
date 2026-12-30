// Prepares the test services for the end-to-end test: fresh schema plus accounts.
import { resetTestServices } from "./reset.js";

await resetTestServices();

const { db, pool } = await import("../src/db/index.js");
const { admins } = await import("../src/db/schema.js");
const { hashPassword } = await import("../src/utils/hash.js");

const password_hash = await hashPassword("e2e-password");
await db.insert(admins).values([
  { username: "e2e-super", password_hash, is_super_admin: true },
  { username: "e2e-host", password_hash, is_super_admin: false },
]);
await pool.end();
