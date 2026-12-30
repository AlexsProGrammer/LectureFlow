import { nanoid } from "nanoid";
import { PollCreateSchema, PollVoteSchema, type Poll } from "@lectureflow/shared";
import { AppError } from "../lib/errors.js";
import { addVote, createPoll, getPoll, getPolls, optionIds, toPoll } from "../services/polls.js";
import type { Room } from "../services/rooms.js";
import { handle } from "./handler.js";
import { channels, type AppSocket } from "./types.js";

export const pollSnapshot = (room: Room): Promise<Poll[]> => getPolls(room.code);

export function registerPollEvents(socket: AppSocket) {
  handle(
    socket,
    "poll:create",
    { schema: PollCreateSchema, role: "host", limit: { max: 10, seconds: 60 } },
    async ({ io, room }, { question, options }) => {
      const poll = { id: nanoid(), question, options, createdAt: Date.now() };
      await createPoll(room.code, poll);
      io.to(channels.all(room.code)).emit("poll:created", toPoll(poll, {}));
      return { id: poll.id };
    },
  );

  handle(
    socket,
    "poll:vote",
    { schema: PollVoteSchema, role: "participant", limit: { max: 10, seconds: 10 } },
    async ({ io, room }, { pollId, optionId }) => {
      const poll = await getPoll(room.code, pollId);
      if (!poll) throw new AppError("POLL_NOT_FOUND", 404);
      if (!optionIds(poll).includes(optionId)) throw new AppError("VALIDATION_FAILED", 400);
      const results = await addVote(room.code, pollId, optionId);
      io.to(channels.all(room.code)).emit("poll:updated", { pollId, results });
      return {};
    },
  );
}
