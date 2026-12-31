/** Redis runs with `noeviction`: when it is full, writes fail. New rooms stop before that. */
import { AppError } from "../lib/errors.js";
import { redis } from "../plugins/redis.js";

export const FULL_FOR_NEW_ROOMS = 0.85;

export async function redisMemory() {
  const info = await redis.info("memory");
  const value = (name: string) => Number(info.match(new RegExp(`^${name}:(\\d+)`, "m"))?.[1] ?? 0);
  // A maximum of 0 means that none is set.
  return { used: value("used_memory"), max: value("maxmemory") };
}

/** The reply of Redis to a write it has no room for, also from inside a script. */
export const isOutOfMemory = (error: unknown) =>
  error instanceof Error && /\bOOM command not allowed/.test(error.message);

export async function requireCapacity(): Promise<void> {
  const { used, max } = await redisMemory();
  if (max > 0 && used / max >= FULL_FOR_NEW_ROOMS) throw new AppError("SERVER_BUSY", 503);
}
