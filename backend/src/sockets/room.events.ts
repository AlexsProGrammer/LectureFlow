import { RoomJoinSchema, RoomLeaveSchema } from "@lectureflow/shared";
import { AppError } from "../lib/errors.js";
import { can } from "../services/permissions.js";
import { createParticipantToken, newParticipantId, readParticipantToken } from "../services/participants.js";
import { addressKey, exhausted, hit } from "../services/rateLimit.js";
import { getRoom } from "../services/rooms.js";
import { socketUser } from "./auth.js";
import { handle } from "./handler.js";
import { announceParticipants } from "./presence.js";
import { buildSnapshot } from "./snapshot.js";
import { channels, type AppServer, type AppSocket } from "./types.js";

/** Per address. A whole lecture hall may share one, so these are generous. */
export const JOIN_LIMITS = {
  failed: { max: 60, seconds: 60 },
  newParticipants: { max: 1000, seconds: 10 * 60 },
};

const tooMany = (retryAfter: number) => new AppError("TOO_MANY_REQUESTS", 429, { retryAfter });

async function leaveRoom(io: AppServer, socket: AppSocket) {
  const { room, participantId } = socket.data;
  if (!room || !participantId) return;
  const { code } = room;
  socket.data.room = socket.data.participantId = socket.data.role = undefined;
  for (const channel of [
    channels.all(code),
    channels.host(code),
    channels.participants(code),
    channels.participant(code, participantId),
  ]) {
    await socket.leave(channel);
  }
  announceParticipants(io, code);
}

export function registerRoomEvents(socket: AppSocket) {
  handle(
    socket,
    "room:join",
    { schema: RoomJoinSchema, role: "visitor", limit: { max: 10, seconds: 10 } },
    async ({ io }, { code, participantToken }) => {
      const failed = addressKey("join-failed", socket.data.address);
      const blocked = await exhausted(failed, JOIN_LIMITS.failed);
      if (blocked) throw tooMany(blocked);

      const room = await getRoom(code);
      if (!room) {
        await hit(failed, JOIN_LIMITS.failed);
        throw new AppError("ROOM_NOT_FOUND", 404);
      }

      const user = await socketUser(socket);
      const role = user && can(user, "room.host", room) ? ("host" as const) : ("participant" as const);

      let participantId: string;
      if (role === "host") {
        participantId = `user:${user!.id}`;
      } else {
        const known = readParticipantToken(participantToken, room.id);
        if (!known) {
          const key = addressKey("new-participant", socket.data.address);
          const retryAfter = await hit(key, JOIN_LIMITS.newParticipants);
          if (retryAfter) throw tooMany(retryAfter);
        }
        participantId = known ?? newParticipantId();
      }

      await leaveRoom(io, socket);
      socket.data.room = { code: room.code, id: room.id };
      socket.data.participantId = participantId;
      socket.data.role = role;
      // Join first, then read: what changes in between arrives as an event.
      await socket.join([
        channels.all(room.code),
        role === "host" ? channels.host(room.code) : channels.participants(room.code),
        channels.participant(room.code, participantId),
      ]);
      const snapshot = await buildSnapshot(io, room, { role, participantId });
      if (role === "participant") announceParticipants(io, room.code);

      return {
        role,
        participantToken: role === "participant" ? createParticipantToken(room.id, participantId) : undefined,
        snapshot,
      };
    },
  );

  handle(
    socket,
    "room:leave",
    { schema: RoomLeaveSchema, role: "participant", limit: { max: 10, seconds: 10 } },
    async ({ io }) => {
      await leaveRoom(io, socket);
      return {};
    },
  );
}
