import type { Socket } from "socket.io";
import { AppError } from "../lib/errors.js";
import { can, type User } from "../services/permissions.js";
import { getRoomOwner } from "../services/redisState.js";
import { getSession, sessionChannel, userChannel } from "../services/sessions.js";

/** Loads the login sent with the handshake, if any. */
export async function authenticateSocket(socket: Socket, token: string | undefined) {
  const session = await getSession(token);
  socket.data.authToken = session ? token : undefined;
  if (session) await socket.join([userChannel(session.user.id), sessionChannel(session.id)]);
}

/** Checked again on every use: a login can expire while its socket stays open. */
export async function socketUser(socket: Socket): Promise<User | null> {
  return (await getSession(socket.data.authToken))?.user ?? null;
}

export async function isHost(socket: Socket, roomCode: string): Promise<boolean> {
  const user = await socketUser(socket);
  const ownerId = user ? await getRoomOwner(roomCode) : null;
  return !!ownerId && can(user, "room.host", { ownerId });
}

/** The logged-in user, if they host this room. Otherwise tells the socket why not. */
export async function requireHost(socket: Socket, roomCode: string): Promise<User | null> {
  const user = await socketUser(socket);
  if (!user) {
    socket.emit("error", { message: "Admin access required" });
    return null;
  }
  const ownerId = await getRoomOwner(roomCode);
  if (!ownerId || !can(user, "room.host", { ownerId })) {
    socket.emit("error", { message: "You do not own this room" });
    return null;
  }
  return user;
}

/** Message for the errors the shared services throw. */
export const socketMessage = (err: AppError) =>
  err.code === "QUIZ_NOT_FOUND" ? "Quiz not found" : "You do not own this quiz";
