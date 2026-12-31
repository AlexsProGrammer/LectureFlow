/**
 * The only place that listens to sockets (ESLint enforces it). Every event goes
 * through the same checks and gets an answer.
 */
import type { z } from "zod";
import type { Ack, ClientEvent, ClientEvents, ErrorCode, Role } from "@lectureflow/shared";
import type { Feature } from "@lectureflow/shared/limits";
import { randomUUID } from "node:crypto";
import { config } from "../config.js";
import { logFailure } from "../lib/log.js";
import { isOutOfMemory } from "../services/capacity.js";
import { recordEvent } from "../services/metrics.js";
import { AppError } from "../lib/errors.js";
import { featuresOf } from "../services/features.js";
import { can, type User } from "../services/permissions.js";
import { hit, type Limit } from "../services/rateLimit.js";
import { getRoom, type Room } from "../services/rooms.js";
import { socketUser } from "./auth.js";
import { channels, type AppServer, type AppSocket } from "./types.js";

export interface VisitorContext {
  io: AppServer;
  socket: AppSocket;
}

export interface RoomContext extends VisitorContext {
  room: Room;
  role: Role;
  participantId: string;
  /** Set for host events only; `null` for a guest who hosts with the key. */
  user: User | null;
}

interface Options<S> {
  schema: S;
  limit?: Limit;
  /** A presenter may send it too. Everything else it may only receive. */
  watching?: boolean;
  /** Refused while the room has this switched off. */
  feature?: Feature;
}

/** Who may send the event: anyone, somebody who joined a room, or its host. */
type Handler<E extends ClientEvent, S extends z.ZodType, C> = (
  ctx: C,
  data: z.output<S>,
) => Promise<ClientEvents[E][1]>;

/** Asked on each call: a login can end while its socket stays open. */
async function hostAccess(socket: AppSocket, room: Room) {
  const user = await socketUser(socket);
  const allowed = can(user, "room.host", { ownerId: room.ownerId, hasHostKey: socket.data.hostByKey });
  return { user, allowed };
}

/** For events that hosts and participants share. */
export async function stillHost(socket: AppSocket, room: Room): Promise<boolean> {
  return socket.data.role === "host" && (await hostAccess(socket, room)).allowed;
}

async function joinedRoom(socket: AppSocket, needsHost: boolean, watching = false) {
  const { room: joined, role, participantId } = socket.data;
  if (!joined || !role || !participantId) throw new AppError("NOT_JOINED", 409);
  const room = await getRoom(joined.code);
  if (!room || room.id !== joined.id) throw new AppError("ROOM_NOT_FOUND", 404);
  if (role === "presenter" && !watching) throw new AppError("FORBIDDEN", 403);
  if (!needsHost) {
    if (role === "participant" && config.ROOM_JOIN === "users" && !(await socketUser(socket))) {
      throw new AppError("LOGIN_REQUIRED", 401);
    }
    return { room, role, participantId, user: null };
  }

  const { user, allowed } = await hostAccess(socket, room);
  if (!allowed) {
    await socket.leave(channels.host(room.code));
    throw user ? new AppError("FORBIDDEN", 403) : new AppError("UNAUTHORIZED", 401);
  }
  return { room, role, participantId, user };
}

function toFailure(event: string, err: unknown): Ack<never> {
  if (err instanceof AppError) {
    const retryAfter = (err.details as { retryAfter?: number } | undefined)?.retryAfter;
    return { ok: false, error: { code: err.code, ...(retryAfter ? { retryAfter } : {}) } };
  }
  logFailure("socket event failed", err, { event, reqId: randomUUID() });
  const code: ErrorCode = isOutOfMemory(err) ? "SERVER_BUSY" : "INTERNAL";
  return { ok: false, error: { code } };
}

export function handle<E extends ClientEvent, S extends z.ZodType>(
  socket: AppSocket,
  event: E,
  options: Options<S> & { role: "visitor" },
  handler: Handler<E, S, VisitorContext>,
): void;
export function handle<E extends ClientEvent, S extends z.ZodType>(
  socket: AppSocket,
  event: E,
  options: Options<S> & { role: Role },
  handler: Handler<E, S, RoomContext>,
): void;
export function handle<E extends ClientEvent, S extends z.ZodType>(
  socket: AppSocket,
  event: E,
  options: Options<S> & { role: Role | "visitor" },
  handler: Handler<E, S, RoomContext>,
): void {
  const io = socket.nsp.server as unknown as AppServer;

  async function run(payload: unknown) {
    let context: VisitorContext | RoomContext = { io, socket };
    if (options.role !== "visitor") {
      const joined = await joinedRoom(socket, options.role === "host", options.watching);
      if (options.feature && !featuresOf(joined.room.settings)[options.feature]) {
        throw new AppError("FEATURE_DISABLED", 409);
      }
      context = { io, socket, ...joined };
    }

    if (options.limit) {
      // Visitors have no identity yet, so their limit counts per connection.
      const who = options.role === "visitor" ? socket.id : socket.data.participantId;
      const retryAfter = await hit(`rl:${event}:${who}`, options.limit);
      if (retryAfter) throw new AppError("TOO_MANY_REQUESTS", 429, { retryAfter });
    }

    const parsed = options.schema.safeParse(payload);
    if (!parsed.success) throw new AppError("VALIDATION_FAILED", 400);
    return handler(context as RoomContext, parsed.data);
  }

  const listener = async (...args: unknown[]) => {
    // A client chooses what it sends: the callback may be missing.
    const last = args.at(-1);
    const ack = typeof last === "function" ? (args.pop() as (answer: Ack<unknown>) => void) : undefined;
    let answer: Ack<unknown>;
    const started = performance.now();
    try {
      answer = { ok: true, data: await run(args[0]) };
    } catch (err) {
      answer = toFailure(event, err);
    }
    recordEvent(event, (performance.now() - started) / 1000, answer.ok ? undefined : answer.error.code);
    ack?.(answer);
  };
  (socket as { on(event: string, listener: (...args: unknown[]) => void): void }).on(event, (...args) => {
    void listener(...args);
  });
}

/** A client may send an event named "error"; without a listener Node would stop the process. */
export function ignoreClientErrors(socket: AppSocket) {
  socket.on("error", () => {});
}

export function onDisconnect(socket: AppSocket, listener: () => void) {
  socket.on("disconnect", listener);
}
