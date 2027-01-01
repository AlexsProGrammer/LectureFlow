import { PresentSetSchema, type PresentState } from "@lectureflow/shared";
import { getPresent, releaseAnswer, releasedAnswers, setPresent, type PresentSettings } from "../services/present.js";
import { handle } from "./handler.js";
import { sendPresenterPollResults } from "./poll.events.js";
import { sendPresenterQuiz } from "./quiz.events.js";
import { channels, type AppServer, type AppSocket } from "./types.js";

export async function presentSnapshot(io: AppServer, code: string): Promise<PresentState> {
  const [settings, answerIds, screens] = await Promise.all([
    getPresent(code),
    releasedAnswers(code),
    io.in(channels.presenter(code)).fetchSockets(),
  ]);
  return { ...settings, answerIds, screens: screens.length };
}

/** Tells the host and the projector what is shown now. */
export async function sendPresent(io: AppServer, code: string) {
  io.to([channels.host(code), channels.presenter(code)]).emit("present:state", await presentSnapshot(io, code));
}

/** Follows what the host just started, unless that was turned off. */
export async function autoShow(io: AppServer, code: string, change: Partial<PresentSettings>): Promise<boolean> {
  if (await setPresent(code, change, true)) {
    await sendPresent(io, code);
    return true;
  }
  return false;
}

export function registerPresentEvents(socket: AppSocket) {
  handle(
    socket,
    "present:set",
    { schema: PresentSetSchema, role: "host", watching: true, limit: { max: 60, seconds: 10 } },
    async ({ io, room }, { answer, ...change }) => {
      if (answer) await releaseAnswer(room.code, answer.id, answer.shown);
      const nextChange: Partial<PresentSettings> = { ...change };
      if ("pollId" in change && change.showPollResults === undefined) {
        const current = await getPresent(room.code);
        if (change.pollId !== current.pollId) nextChange.showPollResults = false;
      }
      if (Object.keys(nextChange).length) await setPresent(room.code, nextChange);
      await sendPresent(io, room.code);
      if (answer) await sendPresenterQuiz(io, room.code);
      if (nextChange.showPollResults === true) {
        await sendPresenterPollResults(io, room.code, nextChange.pollId ?? undefined);
      }
      return {};
    },
  );
}
