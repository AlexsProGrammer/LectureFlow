import { channels, type AppServer } from "./types.js";

const INTERVAL_MS = 2000;
/** Rooms that were just announced; `true` if something changed since. */
const cooling = new Map<string, boolean>();

/** People, not tabs: every tab of one browser is the same participant. */
export async function countParticipants(io: AppServer, code: string): Promise<number> {
  const sockets = await io.in(channels.participants(code)).fetchSockets();
  return new Set(sockets.map((socket) => socket.data.participantId)).size;
}

/** Tells the host how many are there, at most every two seconds. */
export function announceParticipants(io: AppServer, code: string) {
  if (cooling.has(code)) {
    cooling.set(code, true);
    return;
  }
  cooling.set(code, false);
  countParticipants(io, code)
    .then((count) => void io.to(channels.host(code)).emit("room:participants", { count }))
    .catch((err: Error) => console.error("participant count failed:", err.message));
  setTimeout(() => {
    const changed = cooling.get(code);
    cooling.delete(code);
    if (changed) announceParticipants(io, code);
  }, INTERVAL_MS).unref();
}
