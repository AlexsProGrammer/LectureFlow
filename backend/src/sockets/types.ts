import type { DefaultEventsMap, Server, Socket } from "socket.io";
import type { ClientToServerEvents, Role, ServerToClientEvents } from "@lectureflow/shared";

/** Kept on the server. Nothing in here is ever sent to a client. */
export interface SocketData {
  /** Client address, only used for rate limits. */
  address: string;
  /** Set once the socket has joined a room. */
  room?: { code: string; id: string };
  participantId?: string;
  role?: Role;
  /** Host because of the key of a guest room, not because of a login. */
  hostByKey?: boolean;
}

export type AppServer = Server<ClientToServerEvents, ServerToClientEvents, DefaultEventsMap, SocketData>;
export type AppSocket = Socket<ClientToServerEvents, ServerToClientEvents, DefaultEventsMap, SocketData>;

/** Socket.io channels of one room. */
export const channels = {
  all: (code: string) => `room:${code}`,
  host: (code: string) => `room:${code}:host`,
  participants: (code: string) => `room:${code}:participants`,
  presenter: (code: string) => `room:${code}:presenter`,
  /** Every tab of one participant. */
  participant: (code: string, participantId: string) => `room:${code}:p:${participantId}`,
  /** Participants who have voted in this poll. */
  voted: (code: string, pollId: string) => `room:${code}:poll:${pollId}:voted`,
};
