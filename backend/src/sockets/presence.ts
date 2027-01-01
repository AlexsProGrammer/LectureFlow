import { logFailure } from "../lib/log.js";
import { notifyPulsePresence } from "./pulse.events.js";
import { channels, type AppServer } from "./types.js";

const INTERVAL_MS = 2000;
/** Rooms that were just announced; `true` if something changed since. */
const cooling = new Map<string, boolean>();

/** The participant of every connected tab, so one person can appear several times. */
export async function participantIds(io: AppServer, code: string): Promise<string[]> {
  const sockets = await io.in(channels.participants(code)).fetchSockets();
  return sockets.map((socket) => socket.data.participantId!);
}

/** People, not tabs: every tab of one browser is the same participant. */
export async function countParticipants(io: AppServer, code: string): Promise<number> {
  return new Set(await participantIds(io, code)).size;
}

/** Tells the host and the projector how many are there, at most every two seconds. */
export function announceParticipants(io: AppServer, code: string) {
  if (cooling.has(code)) {
    cooling.set(code, true);
    return;
  }
  cooling.set(code, false);
  countParticipants(io, code)
    .then((count) => {
      io.to([channels.host(code), channels.presenter(code)]).emit("room:participants", { count });
      notifyPulsePresence(io, code);
    })
    .catch((err) => logFailure("participant count failed", err));
  setTimeout(() => {
    const changed = cooling.get(code);
    cooling.delete(code);
    if (changed) announceParticipants(io, code);
  }, INTERVAL_MS).unref();
}
