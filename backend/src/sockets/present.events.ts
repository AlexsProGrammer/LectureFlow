import { PresentSetSchema, type PresentState } from "@lectureflow/shared";
import { getPresent, releaseAnswer, releasedAnswers, setPresent, type PresentSettings } from "../services/present.js";
import { handle } from "./handler.js";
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
export async function autoShow(io: AppServer, code: string, change: Partial<PresentSettings>) {
  if (await setPresent(code, change, true)) await sendPresent(io, code);
}

export function registerPresentEvents(socket: AppSocket) {
  handle(
    socket,
    "present:set",
    { schema: PresentSetSchema, role: "host", limit: { max: 60, seconds: 10 } },
    async ({ io, room }, { answer, ...change }) => {
      if (answer) await releaseAnswer(room.code, answer.id, answer.shown);
      if (Object.keys(change).length) await setPresent(room.code, change);
      await sendPresent(io, room.code);
      if (answer) await sendPresenterQuiz(io, room.code);
      return {};
    },
  );
}
