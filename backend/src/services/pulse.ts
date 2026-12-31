/**
 * The mood buttons of a room. One sorted set per button: the participant with the
 * time their press stops counting.
 */
import type { PulseMine } from "@lectureflow/shared";
import { PULSE_KINDS, PULSE_TTL_MS, type PulseKind } from "@lectureflow/shared/limits";
import { redis } from "../plugins/redis.js";
import { registerKey } from "./rooms.js";

const key = (code: string, kind: PulseKind) => `room:${code}:pulse:${kind}`;
const keys = (code: string) => PULSE_KINDS.map((kind) => key(code, kind));

/** Nobody can find the lecture too fast and too slow at once. */
const OPPOSITE: Partial<Record<PulseKind, PulseKind>> = { tooFast: "tooSlow", tooSlow: "tooFast" };

/** Pressing again renews the press; it does not add up. */
export async function press(code: string, participantId: string, kind: PulseKind): Promise<void> {
  const changes = redis.multi().zadd(key(code, kind), Date.now() + PULSE_TTL_MS, participantId);
  const opposite = OPPOSITE[kind];
  if (opposite) changes.zrem(key(code, opposite), participantId);
  await changes.exec();
  await registerKey(code, key(code, kind));
}

/** Old presses are removed here, when somebody reads. */
export async function pressCounts(code: string): Promise<Record<PulseKind, number>> {
  const now = Date.now();
  const entries = await Promise.all(
    PULSE_KINDS.map(async (kind) => {
      await redis.zremrangebyscore(key(code, kind), "-inf", now);
      return [kind, await redis.zcard(key(code, kind))] as const;
    }),
  );
  return Object.fromEntries(entries) as Record<PulseKind, number>;
}

export async function ownPresses(code: string, participantId: string): Promise<PulseMine> {
  const now = Date.now();
  const mine: PulseMine = {};
  await Promise.all(
    PULSE_KINDS.map(async (kind) => {
      const left = Number(await redis.zscore(key(code, kind), participantId)) - now;
      if (left > 0) mine[kind] = left;
    }),
  );
  return mine;
}

export const resetPresses = (code: string) => redis.del(...keys(code));
