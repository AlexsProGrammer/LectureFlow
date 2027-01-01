/**
 * What the projector of a room shows. It lives in the settings of the room, so
 * that a reload of the projector keeps it.
 */
import type { PresentState } from "@lectureflow/shared";
import { redis } from "../plugins/redis.js";
import { registerKey } from "./rooms.js";

export type PresentSettings = Omit<PresentState, "answerIds" | "screens">;

const DEFAULTS: PresentSettings = {
  view: "join",
  showChat: false,
  zoom: 0,
  auto: true,
  messageId: null,
  pollId: null,
  showPollResults: false,
};

const roomKey = (code: string) => `room:${code}`;
const answersKey = (code: string) => `room:${code}:present:answers`;

// One script, so that two changes at once cannot undo each other. It never
// brings back a room that was just closed. ARGV[2] is '1' for automatic
// switches, which the host may have turned off.
const MERGE = `
local raw = redis.call('hget', KEYS[1], 'settings')
if not raw then return 0 end
local settings = cjson.decode(raw)
local present = settings.present or {}
if ARGV[2] == '1' and present.auto == false then return 0 end
for name, value in pairs(cjson.decode(ARGV[1])) do present[name] = value end
settings.present = present
redis.call('hset', KEYS[1], 'settings', cjson.encode(settings))
return 1`;

export async function getPresent(code: string): Promise<PresentSettings> {
  const raw = await redis.hget(roomKey(code), "settings");
  return { ...DEFAULTS, ...(raw ? (JSON.parse(raw) as { present?: Partial<PresentSettings> }).present : {}) };
}

/** `false` if nothing changed: the room is gone, or automatic switching is off. */
export async function setPresent(code: string, change: Partial<PresentSettings>, automatic = false): Promise<boolean> {
  return (await redis.eval(MERGE, 1, roomKey(code), JSON.stringify(change), automatic ? "1" : "0")) === 1;
}

export async function releaseAnswer(code: string, answerId: string, shown: boolean): Promise<void> {
  if (shown) await redis.sadd(answersKey(code), answerId);
  else await redis.srem(answersKey(code), answerId);
  await registerKey(code, answersKey(code));
}

export const releasedAnswers = (code: string) => redis.smembers(answersKey(code));
