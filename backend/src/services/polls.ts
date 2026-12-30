import type { Poll } from "@lectureflow/shared";
import { redis } from "../plugins/redis.js";
import { toCounts } from "../utils/redisCounts.js";
import { registerKey } from "./rooms.js";

export interface StoredPoll {
  id: string;
  question: string;
  options: string[];
  createdAt: number;
}

const pollsKey = (code: string) => `polls:${code}`;
const votesKey = (code: string, pollId: string) => `poll:${code}:${pollId}`;

export const optionIds = (poll: StoredPoll) => poll.options.map((_, index) => `${poll.id}-${index}`);

export async function createPoll(code: string, poll: StoredPoll): Promise<void> {
  await redis.hset(pollsKey(code), poll.id, JSON.stringify(poll));
  await registerKey(code, pollsKey(code));
}

export async function getPoll(code: string, pollId: string): Promise<StoredPoll | null> {
  const raw = await redis.hget(pollsKey(code), pollId);
  return raw ? JSON.parse(raw) : null;
}

export async function getResults(code: string, pollId: string): Promise<Record<string, number>> {
  return toCounts(await redis.hgetall(votesKey(code, pollId)));
}

export async function addVote(code: string, pollId: string, optionId: string): Promise<Record<string, number>> {
  await redis.hincrby(votesKey(code, pollId), optionId, 1);
  await registerKey(code, votesKey(code, pollId));
  return getResults(code, pollId);
}

export const toPoll = ({ id, question, options }: StoredPoll, results: Record<string, number>): Poll => ({
  id,
  question,
  options,
  results,
});

export async function getPolls(code: string): Promise<Poll[]> {
  const stored: StoredPoll[] = Object.values(await redis.hgetall(pollsKey(code))).map((raw) => JSON.parse(raw));
  stored.sort((a, b) => a.createdAt - b.createdAt);
  return Promise.all(stored.map(async (poll) => toPoll(poll, await getResults(code, poll.id))));
}
