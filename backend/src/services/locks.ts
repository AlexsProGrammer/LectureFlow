/** Periodic jobs run on every instance; only the one with the lock does the work. */
import { redis } from "../plugins/redis.js";

/** `ms` is a little less than the interval of the job, so that the next run gets it again. */
export async function withLock(name: string, ms: number, job: () => Promise<unknown>): Promise<void> {
  if (await redis.set(`lock:${name}`, "1", "PX", ms, "NX")) await job();
}
