import { getSession, sessionChannel, userChannel } from "../services/sessions.js";
import type { User } from "../services/permissions.js";
import type { AppSocket } from "./types.js";

// Not in `socket.data`: that travels between instances when sockets are counted.
const tokens = new WeakMap<AppSocket, string>();

/** Loads the login sent with the handshake, if any. */
export async function authenticateSocket(socket: AppSocket, token: string | undefined) {
  const session = await getSession(token);
  if (!session || !token) return;
  tokens.set(socket, token);
  await socket.join([userChannel(session.user.id), sessionChannel(session.id)]);
}

/** Checked again on every use: a login can expire while its socket stays open. */
export async function socketUser(socket: AppSocket): Promise<User | null> {
  return (await getSession(tokens.get(socket)))?.user ?? null;
}
