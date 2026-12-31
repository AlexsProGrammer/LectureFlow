/**
 * Maintenance on the server itself:
 *   node dist/cli.js reset-password <username>
 */
import { eq } from "drizzle-orm";
import { db, pool } from "./db/index.js";
import { users } from "./db/schema.js";
import { usernameSchema } from "./lib/credentials.js";
import { createUserLink } from "./services/accounts.js";
import { redis } from "./plugins/redis.js";

async function resetPasswordLink(input: string | undefined): Promise<string | null> {
  const username = usernameSchema.safeParse(input);
  if (!username.success) return null;
  const [user] = await db.select({ id: users.id }).from(users).where(eq(users.username, username.data));
  return user ? createUserLink(user.id, "reset") : null;
}

const [command, argument] = process.argv.slice(2);
if (command !== "reset-password") {
  console.error("Usage: node dist/cli.js reset-password <username>");
  process.exitCode = 1;
} else {
  const link = await resetPasswordLink(argument);
  if (link) {
    console.log(`Open this link to set a new password. It works once, within 24 hours:\n${link}`);
  } else {
    console.error("There is no such user.");
    process.exitCode = 1;
  }
}
await pool.end();
redis.disconnect();
