/** The state of a room as one viewer may see it. Each feature adds its own part. */
import type { Role, Snapshot } from "@lectureflow/shared";
import { featuresOf } from "../services/features.js";
import type { Room } from "../services/rooms.js";
import { chatSnapshot } from "./chat.events.js";
import { pollSnapshot } from "./poll.events.js";
import { presentSnapshot } from "./present.events.js";
import { pulseSnapshot } from "./pulse.events.js";
import { countParticipants } from "./presence.js";
import { quizSnapshot } from "./quiz.events.js";
import type { AppServer, AppSocket } from "./types.js";

export interface Viewer {
  role: Role;
  participantId: string;
}

export async function buildSnapshot(socket: AppSocket, room: Room, viewer: Viewer): Promise<Snapshot> {
  const io = socket.nsp.server as unknown as AppServer;
  const [chat, polls, quiz, participants, present, pulse] = await Promise.all([
    chatSnapshot(room, viewer),
    pollSnapshot(socket, room, viewer),
    quizSnapshot(room, viewer, io),
    viewer.role === "participant" ? undefined : countParticipants(io, room.code),
    viewer.role === "participant" ? undefined : presentSnapshot(io, room.code),
    pulseSnapshot(io, room, viewer),
  ]);
  const { code, name, expiresAt } = room;
  const features = featuresOf(room.settings);
  return { room: { code, name, expiresAt, participants }, features, pulse, ...chat, polls, quiz, present };
}
