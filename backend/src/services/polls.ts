/** Polls of a room. Redis knows who has voted and the totals, never who chose what. */
import type { Poll, Role, ShowResults } from "@lectureflow/shared";
import { LIMITS } from "@lectureflow/shared/limits";
import { redis } from "../plugins/redis.js";
import { toCounts } from "../utils/redisCounts.js";
import { registerKey } from "./rooms.js";

/** As stored, and never changed. */
export interface StoredPoll {
  id: string;
  question: string;
  options: { id: string; text: string }[];
  showResults: ShowResults;
  createdAt: number;
}

export type VoteOutcome = "OK" | "POLL_NOT_FOUND" | "POLL_CLOSED" | "INVALID_OPTION" | "ALREADY_VOTED";

const pollsKey = (code: string) => `room:${code}:polls`;
const closedKey = (code: string) => `room:${code}:polls:closed`;
const votersKey = (code: string, pollId: string) => `room:${code}:poll:${pollId}:voters`;
const countsKey = (code: string, pollId: string) => `room:${code}:poll:${pollId}:counts`;

const CREATE = `
if redis.call('hlen', KEYS[1]) >= tonumber(ARGV[3]) then return 0 end
redis.call('hset', KEYS[1], ARGV[1], ARGV[2])
return 1`;

// One script, so that no second vote can slip in between check and count.
const VOTE = `
local raw = redis.call('hget', KEYS[1], ARGV[1])
if not raw then return 'POLL_NOT_FOUND' end
if redis.call('sismember', KEYS[2], ARGV[1]) == 1 then return 'POLL_CLOSED' end
local exists = false
for _, option in ipairs(cjson.decode(raw).options) do
  if option.id == ARGV[2] then exists = true end
end
if not exists then return 'INVALID_OPTION' end
if redis.call('sadd', KEYS[3], ARGV[3]) == 0 then return 'ALREADY_VOTED' end
redis.call('hincrby', KEYS[4], ARGV[2], 1)
return 'OK'`;

const SET_CLOSED = `
if redis.call('hexists', KEYS[1], ARGV[1]) == 0 then return 0 end
redis.call(ARGV[2] == '1' and 'sadd' or 'srem', KEYS[2], ARGV[1])
return 1`;

const DELETE = `
if redis.call('hdel', KEYS[1], ARGV[1]) == 0 then return 0 end
redis.call('srem', KEYS[2], ARGV[1])
redis.call('del', KEYS[3], KEYS[4])
return 1`;

/** `false` if the room has as many polls as it may have. */
export async function createPoll(code: string, poll: StoredPoll): Promise<boolean> {
  const created = await redis.eval(CREATE, 1, pollsKey(code), poll.id, JSON.stringify(poll), LIMITS.pollsPerRoom);
  await registerKey(code, pollsKey(code));
  return created === 1;
}

export async function addVote(code: string, pollId: string, optionId: string, participantId: string) {
  const outcome = (await redis.eval(
    VOTE, 4,
    pollsKey(code), closedKey(code), votersKey(code, pollId), countsKey(code, pollId),
    pollId, optionId, participantId,
  )) as VoteOutcome;
  if (outcome === "OK") await registerKey(code, votersKey(code, pollId), countsKey(code, pollId));
  return outcome;
}

export async function setClosed(code: string, pollId: string, closed: boolean): Promise<boolean> {
  const found = await redis.eval(SET_CLOSED, 2, pollsKey(code), closedKey(code), pollId, closed ? "1" : "0");
  await registerKey(code, closedKey(code));
  return found === 1;
}

export async function deletePoll(code: string, pollId: string): Promise<boolean> {
  const keys = [pollsKey(code), closedKey(code), votersKey(code, pollId), countsKey(code, pollId)];
  return (await redis.eval(DELETE, keys.length, ...keys, pollId)) === 1;
}

export async function getPoll(code: string, pollId: string): Promise<(StoredPoll & { closed: boolean }) | null> {
  const [raw, closed] = await Promise.all([
    redis.hget(pollsKey(code), pollId),
    redis.sismember(closedKey(code), pollId),
  ]);
  return raw ? { ...(JSON.parse(raw) as StoredPoll), closed: closed === 1 } : null;
}

export async function getCounts(code: string, pollId: string) {
  const counts = toCounts(await redis.hgetall(countsKey(code, pollId)));
  return { counts, total: Object.values(counts).reduce((sum, n) => sum + n, 0) };
}

/** Oldest first. */
export async function listPolls(code: string): Promise<(StoredPoll & { closed: boolean })[]> {
  const [raw, closedIds] = await Promise.all([redis.hgetall(pollsKey(code)), redis.smembers(closedKey(code))]);
  const closed = new Set(closedIds);
  return Object.values(raw)
    .map((entry) => JSON.parse(entry) as StoredPoll)
    .sort((a, b) => a.createdAt - b.createdAt)
    .map((poll) => ({ ...poll, closed: closed.has(poll.id) }));
}

export const hasVoted = async (code: string, pollId: string, participantId: string) =>
  (await redis.sismember(votersKey(code, pollId), participantId)) === 1;

/** Who may see the numbers. A closed poll can no longer be influenced, so everyone may. */
export const maySeeResults = (poll: { showResults: ShowResults; closed: boolean }, role: Role, voted: boolean) =>
  role === "host" || poll.closed || poll.showResults === "live" || (poll.showResults === "afterVote" && voted);

export function toPoll(
  poll: StoredPoll & { closed: boolean },
  voted: boolean,
  results: { counts: Record<string, number>; total: number } | null,
): Poll {
  return { ...poll, hasVoted: voted, counts: results?.counts ?? null, total: results?.total ?? null };
}
