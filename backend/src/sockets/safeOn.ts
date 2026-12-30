import type { Socket } from "socket.io";

/** Registers a socket handler that cannot crash the process on bad input. */
export function safeOn<T extends object>(
  socket: Socket,
  event: string,
  handler: (payload: T) => Promise<unknown>,
) {
  socket.on(event, async (payload: unknown) => {
    if (typeof payload !== "object" || payload === null) {
      socket.emit("error", { message: "Invalid payload" });
      return;
    }
    try {
      await handler(payload as T);
    } catch (err) {
      console.error(`socket event ${event} failed`, err);
      socket.emit("error", { message: "Internal error" });
    }
  });
}
