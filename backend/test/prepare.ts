// Prepares the test services for the end-to-end test: fresh schema plus accounts.
import { resetTestServices } from "./reset.js";

await resetTestServices();

const { db, pool } = await import("../src/db/index.js");
const { users } = await import("../src/db/schema.js");
const { hashPassword } = await import("../src/utils/hash.js");

const password_hash = await hashPassword("e2e-password");
await db.insert(users).values([
  { username: "e2e-super", password_hash, role: "superadmin" },
  { username: "e2e-host", password_hash, role: "admin" },
]);
await pool.end();
