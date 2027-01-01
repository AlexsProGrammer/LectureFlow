import { logFailure } from "../lib/log.js";
import { PulsePressSchema, PulseResetSchema, PulseSetKindsSchema, type PulseState, type PulseSummary } from "@lectureflow/shared";
import { config } from "../config.js";
import { AppError } from "../lib/errors.js";
import { featuresOf, pulseKindsOf, saveRoomDefaults } from "../services/features.js";
import { ownPresses, press, pressCounts, resetPresses } from "../services/pulse.js";
import { onRoomClose, updateSettings, type Room } from "../services/rooms.js";
import { throttleRoom } from "../services/throttle.js";
import { handle } from "./handler.js";
import { countParticipants } from "./presence.js";
import type { Viewer } from "./snapshot.js";
import { channels, type AppServer, type AppSocket } from "./types.js";

/** The host hears about the mood at most this often. */
const INTERVAL_MS = 3000;

/** Rooms of this instance with presses that may still change. */
const watched = new Map<string, { timer: NodeJS.Timeout; last?: string }>();

async function read(io: AppServer, code: string) {
  const [active, counts] = await Promise.all([countParticipants(io, code), pressCounts(code)]);
  const min = config.PULSE_MIN_PARTICIPANTS;
  const summary: PulseSummary = { active, counts: active >= min ? counts : null, minParticipants: min };
  return { summary, quiet: Object.values(counts).every((count) => count === 0) };
}

/** Re-reads and emits pulse state to the host when participant count changes. */
export function notifyPulsePresence(io: AppServer, code: string) {
  read(io, code)
    .then(({ summary }) => {
      const entry = watched.get(code);
      const next = JSON.stringify(summary);
      if (entry && entry.last === next) return;
      if (entry) entry.last = next;
      io.to(channels.host(code)).emit("pulse:state", summary);
    })
    .catch((err) => logFailure("pulse presence update failed", err));
}

function unwatch(code: string) {
  clearInterval(watched.get(code)?.timer);
  watched.delete(code);
}

/**
 * Sends the host the numbers every few seconds, if they changed. Presses run out
 * without an event, so it keeps looking until none is left.
 */
export function watchPulse(io: AppServer, code: string) {
  if (watched.has(code)) return;
  const tick = async () => {
    const { summary, quiet } = await read(io, code);
    const entry = watched.get(code);
    if (!entry) return;
    const next = JSON.stringify(summary);
    if (next !== entry.last) io.to(channels.host(code)).emit("pulse:state", summary);
    entry.last = next;
    if (quiet) unwatch(code);
  };
  const timer = setInterval(() => {
    tick().catch((err) => logFailure("pulse update failed", err));
  }, INTERVAL_MS).unref();
  watched.set(code, { timer });
}

export const clearPulseTimers = () => [...watched.keys()].forEach(unwatch);
onRoomClose(async (room) => unwatch(room.code));

export async function pulseSnapshot(io: AppServer, room: Room, viewer: Viewer): Promise<PulseState> {
  const kinds = pulseKindsOf(room.settings);
  if (viewer.role === "participant") return { kinds, mine: await ownPresses(room.code, viewer.participantId) };
  if (viewer.role === "presenter") return { kinds, mine: {} };
  watchPulse(io, room.code);
  return { kinds, mine: {}, summary: (await read(io, room.code)).summary };
}

export function registerPulseEvents(socket: AppSocket) {
  handle(
    socket,
    "pulse:press",
    { schema: PulsePressSchema, role: "participant", feature: "pulse", limit: { max: 10, seconds: 10 } },
    async ({ io, room, role, participantId }, { kind }) => {
      if (role === "host") throw new AppError("FORBIDDEN", 403);
      if (!pulseKindsOf(room.settings).includes(kind)) throw new AppError("FEATURE_DISABLED", 409);
      await press(room.code, participantId, kind);
      io.to(channels.participant(room.code, participantId)).emit("pulse:mine", {
        mine: await ownPresses(room.code, participantId),
      });
      watchPulse(io, room.code);
      throttleRoom(room.code, "pulse:emit", 250, async () => notifyPulsePresence(io, room.code));
      return {};
    },
  );

  handle(
    socket,
    "pulse:reset",
    { schema: PulseResetSchema, role: "host", feature: "pulse", limit: { max: 10, seconds: 10 } },
    async ({ io, room }) => {
      await resetPresses(room.code);
      io.to(channels.participants(room.code)).emit("pulse:cleared", {});
      io.to(channels.host(room.code)).emit("pulse:state", (await read(io, room.code)).summary);
      return {};
    },
  );

  handle(
    socket,
    "pulse:setKinds",
    { schema: PulseSetKindsSchema, role: "host", limit: { max: 30, seconds: 10 } },
    async ({ io, room, user }, { kinds }) => {
      await updateSettings(room.code, { pulseKinds: kinds });
      const settings = { ...room.settings, pulseKinds: kinds };
      if (user && user.id === room.ownerId) await saveRoomDefaults(user.id, settings);
      io.to(channels.all(room.code)).emit("room:features", { features: featuresOf(settings), pulseKinds: kinds });
      return {};
    },
  );
}
