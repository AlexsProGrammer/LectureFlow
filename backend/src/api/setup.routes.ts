import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import type { FastifyInstance } from "fastify";
import { eq, sql } from "drizzle-orm";
import { config } from "../config.js";
import { db } from "../db/index.js";
import { admins } from "../db/schema.js";
import { hashPassword } from "../utils/hash.js";

/** Arbitrary, but the same for every instance. */
const SETUP_LOCK = 727_002;

async function hasSuperAdmin(executor: Pick<typeof db, "select"> = db) {
  const existing = await executor.select().from(admins).where(eq(admins.is_super_admin, true)).limit(1);
  return existing.length > 0;
}

// Hashing first gives both sides the length `timingSafeEqual` requires.
const digest = (value: string) => createHash("sha256").update(value).digest();
const sameToken = (a: string, b: string) => timingSafeEqual(digest(a), digest(b));

export async function setupRoutes(fastify: FastifyInstance) {
  // Only a server without a super admin accepts a setup token.
  let setupToken: string | null = null;
  if (!(await hasSuperAdmin())) {
    setupToken = config.SETUP_TOKEN ?? randomBytes(24).toString("hex");
    fastify.log.warn(
      config.SETUP_TOKEN
        ? "No super admin yet. Open /admin/setup and enter SETUP_TOKEN from your .env file."
        : `No super admin yet. Open /admin/setup and enter this setup token: ${setupToken}`,
    );
  }

  fastify.get("/status", async (_request, reply) => {
    return reply.send({ hasSuperAdmin: await hasSuperAdmin() });
  });

  const limited = { config: { rateLimit: { max: 5, timeWindow: "1 minute" } } };

  fastify.post("/init", limited, async (request, reply) => {
    const { username, password, token } = (request.body ?? {}) as Record<string, unknown>;

    if (!setupToken || typeof token !== "string" || !sameToken(token, setupToken)) {
      return reply.code(403).send({ error: "Forbidden", message: "Invalid setup token" });
    }

    if (typeof username !== "string" || typeof password !== "string" || !username || !password) {
      return reply.code(400).send({ error: "Bad Request", message: "Username and password are required" });
    }

    if (username.length > 100) {
      return reply.code(400).send({ error: "Bad Request", message: "Username is too long" });
    }

    if (password.length < 8) {
      return reply.code(400).send({ error: "Bad Request", message: "Password must be at least 8 characters" });
    }

    const password_hash = await hashPassword(password);

    // The lock makes "check, then insert" atomic, also across instances.
    const outcome = await db.transaction(async (tx) => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(${SETUP_LOCK})`);
      if (await hasSuperAdmin(tx)) return "exists";
      const inserted = await tx
        .insert(admins)
        .values({ username, password_hash, is_super_admin: true })
        .onConflictDoNothing()
        .returning();
      return inserted.length > 0 ? "created" : "taken";
    });

    if (outcome === "exists") {
      return reply.code(403).send({ error: "Forbidden", message: "Super Admin already exists" });
    }
    if (outcome === "taken") {
      return reply.code(409).send({ error: "Conflict", message: "Username is already taken" });
    }

    setupToken = null;
    return reply.code(201).send({ message: "Super Admin created successfully" });
  });
}
