import { createHmac } from "node:crypto";
import { RoomJoinSchema, RoomLeaveSchema, type Role } from "@lectureflow/shared";
import { config } from "../config.js";
import { AppError } from "../lib/errors.js";
import { matchesHash } from "../lib/tokens.js";
import { can } from "../services/permissions.js";
import { createParticipantToken, newParticipantId, readParticipantToken } from "../services/participants.js";
import { addressKey, exhausted, hit } from "../services/rateLimit.js";
import { getRoom } from "../services/rooms.js";
import { socketUser } from "./auth.js";
import { handle } from "./handler.js";
import { announceParticipants, participantIds } from "./presence.js";
import { sendPresent } from "./present.events.js";
import { watchPulse } from "./pulse.events.js";
import { buildSnapshot } from "./snapshot.js";
import { channels, type AppServer, type AppSocket } from "./types.js";

/** Per address. A whole lecture hall may share one, so these are generous. */
export const JOIN_LIMITS = {
  failed: { max: 60, seconds: 60 },
  newParticipants: { max: 1000, seconds: 10 * 60 },
};

const tooMany = (retryAfter: number) => new AppError("TOO_MANY_REQUESTS", 429, { retryAfter });

/**
 * With logins required, one account is one participant on all devices. The ID
 * cannot be traced back without the secret, so live data holds no user ID.
 */
const memberId = (roomId: string, userId: string) =>
  createHmac("sha256", config.APP_SECRET).update(`member:${roomId}:${userId}`).digest("base64url").slice(0, 22);

async function leaveRoom(io: AppServer, socket: AppSocket) {
  const { room, role } = socket.data;
  if (!room) return;
  const { code } = room;
  socket.data.room = socket.data.participantId = socket.data.role = socket.data.hostByKey = undefined;
  // Every channel of the room starts with the same name.
  for (const channel of [...socket.rooms]) {
    if (channel.startsWith(channels.all(code))) await socket.leave(channel);
  }
  if (role === "presenter") await sendPresent(io, code);
  else {
    announceParticipants(io, code);
    watchPulse(io, code);
  }
}

export function registerRoomEvents(socket: AppSocket) {
  handle(
    socket,
    "room:join",
    { schema: RoomJoinSchema, role: "visitor", limit: { max: 10, seconds: 10 } },
    async ({ io }, { code, participantToken, hostKey, as }) => {
      const failed = addressKey("join-failed", socket.data.address);
      const blocked = await exhausted(failed, JOIN_LIMITS.failed);
      if (blocked) throw tooMany(blocked);

      const room = await getRoom(code);
      if (!room) {
        await hit(failed, JOIN_LIMITS.failed);
        throw new AppError("ROOM_NOT_FOUND", 404);
      }

      const user = await socketUser(socket);
      // A wrong key is not mentioned: its sender is a participant like any other.
      const hostByKey =
        config.ROOM_CREATION === "guests" && !!hostKey && !!room.hostKeyHash && matchesHash(hostKey, room.hostKeyHash);
      const resource = { ownerId: room.ownerId, hasHostKey: hostByKey };
      let role: Role = can(user, "room.host", resource) ? "host" : "participant";
      if (as === "presenter") {
        if (!can(user, "room.present", resource)) {
          throw user ? new AppError("FORBIDDEN", 403) : new AppError("UNAUTHORIZED", 401);
        }
        role = "presenter";
      }
      if (role === "participant" && !can(user, "room.join")) throw new AppError("LOGIN_REQUIRED", 401);

      /** A participant token keeps the identity; with logins required the account does. */
      const byToken = role === "participant" && config.ROOM_JOIN === "guests";
      let participantId: string;
      if (role === "presenter") {
        // Not a person: it is never counted, and nothing is ever "mine".
        participantId = `presenter:${socket.id}`;
      } else if (role === "host") {
        participantId = user ? `user:${user.id}` : `host:${room.id}`;
      } else if (!byToken) {
        participantId = memberId(room.id, user!.id);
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
      socket.data.hostByKey = role !== "participant" && hostByKey;
      // Join first, then read: what changes in between arrives as an event.
      const own = { host: channels.host, participant: channels.participants, presenter: channels.presenter }[role];
      await socket.join([channels.all(room.code), own(room.code), channels.participant(room.code, participantId)]);
      // Counted after joining, so that people arriving together cannot exceed the limit.
      if (role === "participant") {
        const present = await participantIds(io, room.code);
        const others = new Set(present.filter((id) => id !== participantId)).size;
        // No other tab of this person was already there.
        const isNew = present.filter((id) => id === participantId).length === 1;
        if (isNew && others >= config.MAX_PARTICIPANTS_PER_ROOM) {
          await leaveRoom(io, socket);
          throw new AppError("ROOM_FULL", 409);
        }
      }
      const snapshot = await buildSnapshot(socket, room, { role, participantId });
      if (role === "participant") {
        announceParticipants(io, room.code);
        watchPulse(io, room.code);
      }
      if (role === "presenter") await sendPresent(io, room.code);

      return {
        role,
        participantToken: byToken ? createParticipantToken(room.id, participantId) : undefined,
        snapshot,
      };
    },
  );

  handle(
    socket,
    "room:leave",
    { schema: RoomLeaveSchema, role: "participant", watching: true, limit: { max: 10, seconds: 10 } },
    async ({ io }) => {
      await leaveRoom(io, socket);
      return {};
    },
  );
}
