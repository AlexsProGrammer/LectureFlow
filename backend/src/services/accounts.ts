/** Accounts beyond logging in: links, invites, registration and user management. */
import { and, count, eq, gt, isNull, lte, ne, notExists, sql } from "drizzle-orm";
import type { Invite, ManagedUser, UserRole } from "@lectureflow/shared";
import { config } from "../config.js";
import { db } from "../db/index.js";
import { invites, quizRuns, quizzes, userTokens, users } from "../db/schema.js";
import { AppError } from "../lib/errors.js";
import { hashToken, newToken } from "../lib/tokens.js";
import { hashPassword } from "../utils/hash.js";
import { mailer, type Language } from "./mail.js";
import { deleteFiles, releaseMedia } from "./media.js";
import { addressKey, hit } from "./rateLimit.js";
import { closeRoom, listOwnedCodes } from "./rooms.js";
import { revokeAllSessions } from "./sessions.js";

const HOUR = 60 * 60 * 1000;
export const LINK_LIFETIME_MS = 24 * HOUR;
export const INVITE_LIFETIME_MS = 7 * 24 * HOUR;
const MAILS_PER_RECIPIENT = { max: 3, seconds: 60 * 60 };
/** Arbitrary, but the same for every instance. */
const SUPERADMIN_LOCK = 727_003;

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type Purpose = "verify" | "reset";

const link = (path: string) => `${config.PUBLIC_URL}${path}`;

/** A new link of this kind replaces the earlier one. The token stays behind `#`, so no server logs it. */
export async function createUserLink(userId: string, purpose: Purpose, executor: Tx | typeof db = db): Promise<string> {
  const token = newToken();
  await executor.delete(userTokens).where(and(eq(userTokens.userId, userId), eq(userTokens.purpose, purpose)));
  await executor.insert(userTokens).values({
    tokenHash: hashToken(token),
    userId,
    purpose,
    expiresAt: new Date(Date.now() + LINK_LIFETIME_MS),
  });
  return link(`/${purpose}#token=${token}`);
}

/** Takes the token out, so that it works once. */
async function useToken(tx: Tx, token: string, purpose: Purpose): Promise<string> {
  const [row] = await tx
    .delete(userTokens)
    .where(
      and(
        eq(userTokens.tokenHash, hashToken(token)),
        eq(userTokens.purpose, purpose),
        gt(userTokens.expiresAt, new Date()),
      ),
    )
    .returning({ userId: userTokens.userId });
  if (!row) throw new AppError("INVALID_TOKEN", 400);
  return row.userId;
}

export async function verifyAddress(token: string): Promise<void> {
  await db.transaction(async (tx) => {
    const userId = await useToken(tx, token, "verify");
    await tx.update(users).set({ isActive: true, pending: false }).where(and(eq(users.id, userId), eq(users.pending, true)));
  });
}

export async function resetPassword(token: string, password: string): Promise<void> {
  const password_hash = await hashPassword(password);
  const userId = await db.transaction(async (tx) => {
    const userId = await useToken(tx, token, "reset");
    const [user] = await tx.select({ pending: users.pending }).from(users).where(eq(users.id, userId));
    // Opening the link also proves the address. A deactivated account stays deactivated.
    await tx
      .update(users)
      .set({ password_hash, ...(user?.pending ? { pending: false, isActive: true } : {}) })
      .where(eq(users.id, userId));
    await tx.delete(userTokens).where(eq(userTokens.userId, userId));
    return userId;
  });
  await revokeAllSessions(userId);
}

/** Silently drops what is beyond the limit, so that nobody can flood a mailbox. */
async function mail(to: string, ...[kind, language, target]: [Parameters<typeof mailer.send>[1], Language, string]) {
  if (await hit(addressKey("mail", to), MAILS_PER_RECIPIENT)) return;
  void mailer.send(to, kind, language, target);
}

/** Whether the part behind the only `@` is one of the allowed domains. */
export function isAllowedAddress(email: string, allowed: readonly string[]): boolean {
  const parts = email.split("@");
  return parts.length === 2 && !!parts[0] && allowed.includes(parts[1].toLowerCase());
}

/**
 * Registration with an address. The caller answers the same whatever happens
 * here: what is wrong is only told to the owner of the address.
 */
export async function registerByMail(
  { username, password, email }: { username: string; password: string; email: string },
  language: Language,
): Promise<void> {
  // Hashed in every case, so that all of them take about as long.
  const password_hash = await hashPassword(password);
  await deleteUnconfirmed();

  const [existing] = await db.select({ id: users.id }).from(users).where(eq(users.email, email));
  if (existing) return mail(email, "exists", language, link("/forgot"));

  const [created] = await db
    .insert(users)
    .values({ username, email, password_hash, role: "user", isActive: false, pending: true })
    .onConflictDoNothing()
    .returning({ id: users.id });
  if (!created) return mail(email, "usernameTaken", language, link("/register"));

  await mail(email, "verify", language, await createUserLink(created.id, "verify"));
}

export async function sendResetMail(email: string, language: Language): Promise<void> {
  const [user] = await db.select().from(users).where(eq(users.email, email));
  if (!user || (!user.isActive && !user.pending)) return;
  await mail(email, "reset", language, await createUserLink(user.id, "reset"));
}

/** Frees the usernames and addresses of registrations that were never confirmed. */
export async function deleteUnconfirmed(): Promise<void> {
  await db.delete(users).where(
    and(
      eq(users.pending, true),
      notExists(
        db
          .select()
          .from(userTokens)
          .where(and(eq(userTokens.userId, users.id), gt(userTokens.expiresAt, new Date()))),
      ),
    ),
  );
}

export async function deleteExpiredLinks(): Promise<void> {
  await db.delete(userTokens).where(lte(userTokens.expiresAt, new Date()));
  await db.delete(invites).where(lte(invites.expiresAt, new Date()));
  await deleteUnconfirmed();
}

// --- Invites ----------------------------------------------------------------

const toInvite = ({ id, role, expiresAt }: typeof invites.$inferSelect): Invite => ({
  id,
  role,
  expiresAt: expiresAt.toISOString(),
});

export async function createInvite(createdBy: string, role: "user" | "admin"): Promise<Invite & { link: string }> {
  const token = newToken();
  const [row] = await db
    .insert(invites)
    .values({ tokenHash: hashToken(token), role, createdBy, expiresAt: new Date(Date.now() + INVITE_LIFETIME_MS) })
    .returning();
  return { ...toInvite(row), link: link(`/register?invite=${token}`) };
}

/** Invites that can still be used. */
export async function listInvites(): Promise<Invite[]> {
  const rows = await db
    .select()
    .from(invites)
    .where(and(isNull(invites.usedAt), gt(invites.expiresAt, new Date())))
    .orderBy(invites.expiresAt);
  return rows.map(toInvite);
}

export async function withdrawInvite(id: string): Promise<void> {
  const rows = await db.delete(invites).where(and(eq(invites.id, id), isNull(invites.usedAt))).returning();
  if (rows.length === 0) throw new AppError("INVITE_NOT_FOUND", 404);
}

export async function registerByInvite(token: string, username: string, password: string): Promise<void> {
  const password_hash = await hashPassword(password);
  await db.transaction(async (tx) => {
    // The row stays locked until the end: a second use waits and then finds it used.
    const [invite] = await tx
      .update(invites)
      .set({ usedAt: new Date() })
      .where(and(eq(invites.tokenHash, hashToken(token)), isNull(invites.usedAt), gt(invites.expiresAt, new Date())))
      .returning();
    if (!invite) throw new AppError("INVALID_TOKEN", 400);
    const [created] = await tx
      .insert(users)
      .values({ username, password_hash, role: invite.role })
      .onConflictDoNothing()
      .returning({ id: users.id });
    // Rolls back, so the invite can be used with another name.
    if (!created) throw new AppError("USERNAME_TAKEN", 409);
  });
}

/** Registration without mail and without invite. */
export async function registerPlain(username: string, password: string): Promise<void> {
  const [created] = await db
    .insert(users)
    .values({ username, password_hash: await hashPassword(password), role: "user" })
    .onConflictDoNothing()
    .returning({ id: users.id });
  if (!created) throw new AppError("USERNAME_TAKEN", 409);
}

// --- Management by a super admin ---------------------------------------------

export async function listUsers(): Promise<ManagedUser[]> {
  const [rows, quizCounts, runCounts] = await Promise.all([
    db.select().from(users).orderBy(users.username),
    db.select({ id: quizzes.ownerId, count: count() }).from(quizzes).groupBy(quizzes.ownerId),
    db.select({ id: quizRuns.ownerId, count: count() }).from(quizRuns).groupBy(quizRuns.ownerId),
  ]);
  const quizzesOf = new Map(quizCounts.map((row) => [row.id, row.count]));
  const runsOf = new Map(runCounts.map((row) => [row.id, row.count]));
  return rows.map(({ id, username, email, role, isActive, pending, createdAt }) => ({
    id,
    username,
    email,
    role: role as UserRole,
    isActive,
    pending,
    createdAt: createdAt.toISOString(),
    quizCount: quizzesOf.get(id) ?? 0,
    resultCount: runsOf.get(id) ?? 0,
  }));
}

/** The account has no password anyone knows until the link is used. */
export async function createAccount({ username, email, role }: { username: string; email?: string; role: UserRole }) {
  if (email) {
    const [existing] = await db.select({ id: users.id }).from(users).where(eq(users.email, email));
    if (existing) throw new AppError("EMAIL_TAKEN", 409);
  }
  const [created] = await db
    .insert(users)
    .values({ username, email: email ?? null, role, password_hash: await hashPassword(newToken()) })
    .onConflictDoNothing()
    .returning({ id: users.id });
  if (!created) throw new AppError("USERNAME_TAKEN", 409);
  return { id: created.id };
}

/** A link to set a password, also mailed if possible. */
export async function passwordLink(userId: string, language: Language): Promise<{ link: string }> {
  const [user] = await db.select().from(users).where(eq(users.id, userId));
  if (!user) throw new AppError("USER_NOT_FOUND", 404);
  const target = await createUserLink(user.id, "reset");
  if (user.email) await mail(user.email, "reset", language, target);
  return { link: target };
}

/** Runs `change` unless it would leave the server without an active super admin. */
async function keepingASuperAdmin(userId: string, stays: boolean, change: (tx: Tx) => Promise<void>): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(${SUPERADMIN_LOCK})`);
    const [user] = await tx.select().from(users).where(eq(users.id, userId));
    if (!user) throw new AppError("USER_NOT_FOUND", 404);
    if (user.role === "superadmin" && user.isActive && !stays) {
      const [others] = await tx
        .select({ count: count() })
        .from(users)
        .where(and(eq(users.role, "superadmin"), eq(users.isActive, true), ne(users.id, userId)));
      if (others.count === 0) throw new AppError("LAST_SUPERADMIN", 409);
    }
    await change(tx);
  });
}

export async function updateAccount(userId: string, changes: { role?: UserRole; isActive?: boolean }): Promise<void> {
  const stays = (changes.role ?? "superadmin") === "superadmin" && (changes.isActive ?? true);
  await keepingASuperAdmin(userId, stays, async (tx) => {
    await tx
      .update(users)
      .set({ ...changes, ...(changes.isActive === undefined ? {} : { pending: false }) })
      .where(eq(users.id, userId));
    // An earlier link must not work for an account that was switched off.
    if (changes.isActive === false) await tx.delete(userTokens).where(eq(userTokens.userId, userId));
  });
  await revokeAllSessions(userId);
}

export async function deleteAccount(userId: string): Promise<void> {
  // Checked before anything is closed; checked again with the deletion itself.
  await keepingASuperAdmin(userId, false, async () => {});
  await revokeAllSessions(userId);
  // While the account exists, so that running quizzes can be saved and then go with it.
  for (const code of await listOwnedCodes(userId)) await closeRoom(code);
  let files: string[] = [];
  await keepingASuperAdmin(userId, false, async (tx) => {
    files = await releaseMedia(tx, userId);
    await tx.delete(users).where(eq(users.id, userId));
  });
  await deleteFiles(files);
}
