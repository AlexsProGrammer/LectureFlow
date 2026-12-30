import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import type { FastifyInstance } from "fastify";
import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import { config } from "../config.js";
import { db } from "../db/index.js";
import { users } from "../db/schema.js";
import { newPasswordSchema, usernameSchema } from "../lib/credentials.js";
import { AppError, parse } from "../lib/errors.js";
import { hashPassword } from "../utils/hash.js";

const accountSchema = z.object({ username: usernameSchema, password: newPasswordSchema });

/** Arbitrary, but the same for every instance. */
const SETUP_LOCK = 727_002;

async function hasSuperAdmin(executor: Pick<typeof db, "select"> = db) {
  const existing = await executor.select().from(users).where(eq(users.role, "superadmin")).limit(1);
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
    const { token } = (request.body ?? {}) as Record<string, unknown>;

    // Checked first: without the token nothing else is worth an answer.
    if (!setupToken || typeof token !== "string" || !sameToken(token, setupToken)) {
      throw new AppError("INVALID_SETUP_TOKEN", 403);
    }
    const { username, password } = parse(accountSchema, request.body);

    const password_hash = await hashPassword(password);

    // The lock makes "check, then insert" atomic, also across instances.
    const outcome = await db.transaction(async (tx) => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(${SETUP_LOCK})`);
      if (await hasSuperAdmin(tx)) return "exists";
      const inserted = await tx
        .insert(users)
        .values({ username, password_hash, role: "superadmin" })
        .onConflictDoNothing()
        .returning();
      return inserted.length > 0 ? "created" : "taken";
    });

    if (outcome === "exists") {
      throw new AppError("SUPER_ADMIN_EXISTS", 403);
    }
    if (outcome === "taken") {
      throw new AppError("USERNAME_TAKEN", 409);
    }

    setupToken = null;
    return reply.code(201).send({ message: "Super Admin created successfully" });
  });
}
