/** Slows down password guessing. Only failed attempts count. */
import { createHmac } from "node:crypto";
import { config } from "../config.js";
import { AppError } from "../lib/errors.js";
import { redis } from "../plugins/redis.js";

const PAIR = { max: 10, seconds: 15 * 60 };
/** High, because a whole campus can share one address. */
const ADDRESS = { max: 100, seconds: 15 * 60 };
/** Over all addresses: slow down instead of blocking, so nobody can lock out an account. */
const ACCOUNT = { from: 50, seconds: 60 * 60, delayMs: 2000 };

// Redis never sees usernames or addresses in readable form.
const key = (kind: string, value: string) =>
  `login:fail:${kind}:${createHmac("sha256", config.APP_SECRET).update(value).digest("hex")}`;

/** Counts and starts the window on the first hit, in one step. */
async function count(name: string, seconds: number): Promise<number> {
  const result = await redis.multi().incr(name).expire(name, seconds, "NX").exec();
  return Number(result?.[0]?.[1]);
}

/**
 * Call before checking a password. The attempt counts as failed until
 * `succeeded()` is called, so parallel guesses cannot slip past the limit.
 */
export async function startPasswordAttempt(username: string, address: string) {
  const pair = key("pair", JSON.stringify([username, address]));
  const byAddress = key("address", address);
  const account = key("account", username);

  const blocked = async (name: string) =>
    new AppError("TOO_MANY_ATTEMPTS", 429, { retryAfter: Math.max(await redis.ttl(name), 1) });

  if ((await count(pair, PAIR.seconds)) > PAIR.max) throw await blocked(pair);
  if ((await count(byAddress, ADDRESS.seconds)) > ADDRESS.max) throw await blocked(byAddress);
  if (Number(await redis.get(account)) >= ACCOUNT.from) {
    await new Promise((resolve) => setTimeout(resolve, ACCOUNT.delayMs));
  }

  return {
    async succeeded() {
      await redis.multi().del(pair).decr(byAddress).exec();
    },
    async failed() {
      await count(account, ACCOUNT.seconds);
    },
  };
}
