/** Rules for usernames and passwords, shared by setup, login and password change. */
import { z } from "zod";

export const PASSWORD_MIN_LENGTH = 10;
/** bcrypt ignores everything beyond. */
export const PASSWORD_MAX_BYTES = 72;

/** Lowercased, so that `Alex` and `alex` cannot be two accounts. */
export const usernameSchema = z.string().trim().toLowerCase().min(1).max(100);

export const newPasswordSchema = z
  .string()
  .min(PASSWORD_MIN_LENGTH, "PASSWORD_TOO_SHORT")
  .refine((value) => Buffer.byteLength(value, "utf8") <= PASSWORD_MAX_BYTES, "PASSWORD_TOO_LONG");

/** For checking an existing password: no rules, only a bound on the work. */
export const passwordSchema = z.string().min(1).max(1000);
