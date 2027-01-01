import { nanoid } from "nanoid";
import { PollCreateSchema, PollIdSchema, PollVoteSchema, type Poll } from "@lectureflow/shared";
import { AppError } from "../lib/errors.js";
import {
  addVote,
  createPoll,
  deletePoll,
  getCounts,
  getPoll,
  hasVoted,
  listPolls,
  maySeeResults,
  setClosed,
  toPoll,
  type StoredPoll,
} from "../services/polls.js";
import { getPresent, setPresent } from "../services/present.js";
import type { Room } from "../services/rooms.js";
import { throttleRoom } from "../services/throttle.js";
import { handle } from "./handler.js";
import { autoShow, sendPresent } from "./present.events.js";
import type { Viewer } from "./snapshot.js";
import { channels, type AppServer, type AppSocket } from "./types.js";

const RESULTS_INTERVAL_MS = 250;
const MANAGE_LIMIT = { max: 30, seconds: 10 };

export async function pollSnapshot(socket: AppSocket, room: Room, viewer: Viewer): Promise<Poll[]> {
  const [polls, showPollResults] = await Promise.all([
    listPolls(room.code),
    viewer.role === "presenter" ? getPresent(room.code).then((p) => p.showPollResults) : Promise.resolve(false),
  ]);
  return Promise.all(
    polls.map(async (poll) => {
      const voted = viewer.role === "participant" && (await hasVoted(room.code, poll.id, viewer.participantId));
      // Before reading the numbers, so that no later change is missed.
      if (voted) await socket.join(channels.voted(room.code, poll.id));
      const canSee = maySeeResults(poll, viewer.role, voted) || (viewer.role === "presenter" && showPollResults);
      const results = canSee ? await getCounts(room.code, poll.id) : null;
      return toPoll(poll, voted, results);
    }),
  );
}

/** Sends current counts to the presenter window when showPollResults is enabled. */
export async function sendPresenterPollResults(io: AppServer, code: string, pollId?: string) {
  const polls = pollId ? [await getPoll(code, pollId)].filter((p): p is StoredPoll & { closed: boolean } => !!p) : await listPolls(code);
  const target = io.to(channels.presenter(code));
  await Promise.all(
    polls.map(async (poll) => {
      target.emit("poll:results", { pollId: poll.id, ...(await getCounts(code, poll.id)) });
    }),
  );
}

/** Sends the current numbers to everyone who may see them. */
async function sendResults(io: AppServer, code: string, pollId: string) {
  const poll = await getPoll(code, pollId);
  if (!poll) return;
  let audience: string[];
  if (maySeeResults(poll, "participant", false)) {
    audience = [channels.all(code)];
  } else {
    const { showPollResults } = await getPresent(code);
    audience = [channels.host(code)];
    if (maySeeResults(poll, "participant", true)) audience.push(channels.voted(code, pollId));
    if (showPollResults) audience.push(channels.presenter(code));
  }
  io.to(audience).emit("poll:results", { pollId, ...(await getCounts(code, pollId)) });
}

const notFound = () => new AppError("POLL_NOT_FOUND", 404);

export function registerPollEvents(socket: AppSocket) {
  handle(
    socket,
    "poll:create",
    { schema: PollCreateSchema, role: "host", watching: true, feature: "polls", limit: { max: 10, seconds: 60 } },
    async ({ io, room }, { question, options, showResults }) => {
      const poll: StoredPoll = {
        id: nanoid(),
        question,
        options: options.map((text) => ({ id: nanoid(8), text })),
        showResults,
        createdAt: Date.now(),
      };
      if (!(await createPoll(room.code, poll))) throw new AppError("POLL_LIMIT", 409);

      const open = { ...poll, closed: false };
      const none = { counts: {}, total: 0 };
      const host = channels.host(room.code);
      io.to(host).emit("poll:created", toPoll(open, false, none));
      io.to(channels.all(room.code))
        .except(host)
        .emit("poll:created", toPoll(open, false, maySeeResults(open, "participant", false) ? none : null));
      const showed = await autoShow(io, room.code, { view: "poll", pollId: null, showPollResults: false });
      if (!showed) {
        await setPresent(room.code, { showPollResults: false });
        await sendPresent(io, room.code);
      }
      return { id: poll.id };
    },
  );

  handle(
    socket,
    "poll:vote",
    { schema: PollVoteSchema, role: "participant", feature: "polls", limit: { max: 10, seconds: 10 } },
    async ({ io, room, role, participantId }, { pollId, optionId }) => {
      if (role === "host") throw new AppError("FORBIDDEN", 403);
      const outcome = await addVote(room.code, pollId, optionId, participantId);
      if (outcome !== "OK") throw new AppError(outcome, outcome === "POLL_NOT_FOUND" ? 404 : 409);
      // Every tab of this participant may see the numbers from now on.
      const tabs = channels.participant(room.code, participantId);
      // Tabs on this instance at once: the others are only told through Redis, which takes a moment.
      io.local.in(tabs).socketsJoin(channels.voted(room.code, pollId));
      io.in(tabs).socketsJoin(channels.voted(room.code, pollId));
      throttleRoom(room.code, `poll:${pollId}`, RESULTS_INTERVAL_MS, () => sendResults(io, room.code, pollId));
      return {};
    },
  );

  for (const [event, closed, announcement] of [
    ["poll:close", true, "poll:closed"],
    ["poll:reopen", false, "poll:reopened"],
  ] as const) {
    handle(
      socket,
      event,
      { schema: PollIdSchema, role: "host", watching: true, feature: "polls", limit: MANAGE_LIMIT },
      async ({ io, room }, { pollId }) => {
        if (!(await setClosed(room.code, pollId, closed))) throw notFound();
        io.to(channels.all(room.code)).emit(announcement, { pollId });
        if (closed) await sendResults(io, room.code, pollId);
        return {};
      },
    );
  }

  handle(
    socket,
    "poll:delete",
    { schema: PollIdSchema, role: "host", watching: true, feature: "polls", limit: MANAGE_LIMIT },
    async ({ io, room }, { pollId }) => {
      if (!(await deletePoll(room.code, pollId))) throw notFound();
      io.to(channels.all(room.code)).emit("poll:deleted", { pollId });
      return {};
    },
  );
}
