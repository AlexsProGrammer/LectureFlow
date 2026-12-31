/** Counters with a time window, for socket events. */
import { createHmac } from "node:crypto";
import { config } from "../config.js";
import { redis } from "../plugins/redis.js";

export interface Limit {
  max: number;
  seconds: number;
}

const HIT = `
local count = redis.call('incr', KEYS[1])
if count == 1 then redis.call('pexpire', KEYS[1], ARGV[1]) end
return { count, redis.call('pttl', KEYS[1]) }`;

/** Redis never sees an address in readable form. */
export const addressKey = (kind: string, address: string) =>
  `rl:${kind}:${createHmac("sha256", config.APP_SECRET).update(address).digest("hex")}`;

const seconds = (ms: number) => Math.max(Math.ceil(ms / 1000), 1);

/** Counts one use. Returns the seconds to wait if that was one too many. */
export async function hit(key: string, limit: Limit): Promise<number | null> {
  const [count, ttl] = (await redis.eval(HIT, 1, key, limit.seconds * 1000)) as [number, number];
  return count > limit.max ? seconds(ttl) : null;
}

/** Like `hit`, without counting: is the limit already used up? */
export async function exhausted(key: string, limit: Limit): Promise<number | null> {
  if (Number(await redis.get(key)) < limit.max) return null;
  return seconds(await redis.pttl(key));
}
