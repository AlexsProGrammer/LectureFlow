/**
 * Rooms live in Redis only. Every other key of a room is registered with it, so
 * that it expires with the room and is removed when the room is closed.
 */
import { randomUUID } from "node:crypto";
import { customAlphabet } from "nanoid";
import {
  ROOM_CODE_ALPHABET,
  ROOM_CODE_LENGTH,
  ROOM_CODE_PATTERN,
  ROOM_MAX_HOURS,
} from "@lectureflow/shared/limits";
import { config } from "../config.js";
import type { RoomDefaults } from "./features.js";
import { AppError } from "../lib/errors.js";
import { redis } from "../plugins/redis.js";
import { logFailure } from "../lib/log.js";
import { requireCapacity } from "./capacity.js";
import { channels, type AppServer } from "../sockets/types.js";
import { can, type User } from "./permissions.js";

const HOUR = 60 * 60 * 1000;
/**
 * Redis drops the keys this long after the room has ended. In between, the
 * cleanup job closes the room properly, while its data still exists.
 */
const GRACE_MS = 5 * 60 * 1000;
const CREATE_ATTEMPTS = 5;
/** A room of a guest, who has no account that could be asked later. */
export const GUEST_ROOM_HOURS = 4;
const ACTIVE = "rooms:active";

export interface Room {
  code: string;
  /** Tells a room apart from an earlier one with the same code. */
  id: string;
  ownerId: string;
  name: string;
  createdAt: number;
  expiresAt: number;
  /** What the host chose; `present` belongs to `present.ts`. */
  settings: RoomDefaults;
  /** Only rooms of guests: their `ownerId` is empty. */
  hostKeyHash?: string;
}

export const generateRoomCode = customAlphabet(ROOM_CODE_ALPHABET, ROOM_CODE_LENGTH);

const roomKey = (code: string) => `room:${code}`;
const keySet = (code: string) => `room:${code}:keys`;
const ownerSet = (ownerId: string) => `rooms:owner:${ownerId}`;

// Counting and creating in one step, so that parallel requests cannot exceed the limit.
const CREATE = `
if redis.call('exists', KEYS[1]) == 1 then return 0 end
if KEYS[3] then
  local open = 0
  for _, code in ipairs(redis.call('smembers', KEYS[3])) do
    if redis.call('exists', 'room:' .. code) == 1 then open = open + 1
    else redis.call('srem', KEYS[3], code) end
  end
  if open >= tonumber(ARGV[9]) then return -1 end
end
redis.call('hset', KEYS[1], 'id', ARGV[2], 'ownerId', ARGV[3], 'name', ARGV[4],
  'createdAt', ARGV[5], 'expiresAt', ARGV[6], 'settings', ARGV[10])
if ARGV[8] ~= '' then redis.call('hset', KEYS[1], 'hostKeyHash', ARGV[8]) end
redis.call('pexpireat', KEYS[1], ARGV[7])
redis.call('zadd', KEYS[2], ARGV[6], ARGV[1])
if KEYS[3] then redis.call('sadd', KEYS[3], ARGV[1]) end
return 1`;

// A write that arrives after the room is gone is undone here.
const REGISTER = `
local expires = redis.call('hget', KEYS[1], 'expiresAt')
if not expires then
  for i = 3, #KEYS do redis.call('del', KEYS[i]) end
  return 0
end
local at = tonumber(expires) + tonumber(ARGV[1])
for i = 3, #KEYS do
  redis.call('sadd', KEYS[2], KEYS[i])
  redis.call('pexpireat', KEYS[i], at)
end
redis.call('pexpireat', KEYS[2], at)
return 1`;

const CLAIM = `
if redis.call('exists', KEYS[1]) == 0 then return 0 end
return redis.call('hsetnx', KEYS[1], 'closing', '1')`;

const REMOVE = `
for _, key in ipairs(redis.call('smembers', KEYS[2])) do redis.call('del', key) end
redis.call('del', KEYS[1], KEYS[2])
redis.call('zrem', KEYS[3], ARGV[1])
if KEYS[4] then redis.call('srem', KEYS[4], ARGV[1]) end
return 1`;

const EXTEND = `
if redis.call('exists', KEYS[1]) == 0 or redis.call('hexists', KEYS[1], 'closing') == 1 then return 0 end
local at = tonumber(ARGV[2]) + tonumber(ARGV[3])
redis.call('hset', KEYS[1], 'expiresAt', ARGV[2])
redis.call('zadd', KEYS[3], ARGV[2], ARGV[1])
redis.call('pexpireat', KEYS[1], at)
redis.call('pexpireat', KEYS[2], at)
for _, key in ipairs(redis.call('smembers', KEYS[2])) do redis.call('pexpireat', key, at) end
return 1`;

// One script, so that two changes at once cannot undo each other. Objects are
// merged one level deep. It never brings back a room that was just closed.
const UPDATE_SETTINGS = `
local raw = redis.call('hget', KEYS[1], 'settings')
if not raw then return false end
local settings = cjson.decode(raw)
for name, value in pairs(cjson.decode(ARGV[1])) do
  -- A list replaces the old one, an object is merged into it.
  if type(value) == 'table' and value[1] == nil and type(settings[name]) == 'table' then
    for key, entry in pairs(value) do settings[name][key] = entry end
  else
    settings[name] = value
  end
end
local merged = cjson.encode(settings)
redis.call('hset', KEYS[1], 'settings', merged)
return merged`;

/** Returns the settings as they are afterwards. */
export async function updateSettings(code: string, change: RoomDefaults): Promise<RoomDefaults> {
  const merged = (await redis.eval(UPDATE_SETTINGS, 1, roomKey(code), JSON.stringify(change))) as string | null;
  if (!merged) throw new AppError("ROOM_NOT_FOUND", 404);
  return JSON.parse(merged);
}

let server: AppServer | null = null;
export function setRoomServer(io: AppServer | null) {
  server = io;
}

type CloseHook = (room: Room) => Promise<void>;
const closeHooks: CloseHook[] = [];

/**
 * Runs before the data of a room is deleted, for example to save it. A hook
 * that fails keeps the room.
 */
export function onRoomClose(hook: CloseHook) {
  closeHooks.push(hook);
}

function toRoom(code: string, raw: Record<string, string>): Room {
  return {
    code,
    id: raw.id,
    ownerId: raw.ownerId,
    name: raw.name,
    createdAt: Number(raw.createdAt),
    expiresAt: Number(raw.expiresAt),
    settings: JSON.parse(raw.settings),
    hostKeyHash: raw.hostKeyHash,
  };
}

export const countActiveRooms = () => redis.zcard(ACTIVE);

/** The room, unless it does not exist, has ended or is being closed. */
export async function getRoom(code: string): Promise<Room | null> {
  // Also keeps input like `abc:keys` away from the key names.
  if (!ROOM_CODE_PATTERN.test(code)) return null;
  const raw = await redis.hgetall(roomKey(code));
  if (!raw.id || raw.closing || Number(raw.expiresAt) <= Date.now()) return null;
  return toRoom(code, raw);
}

/** Without an owner it is a room of a guest, who proves to be its host with a key. */
export async function createRoom({
  ownerId = "",
  name = "",
  hostKeyHash = "",
  settings = {},
  lifetimeMs = (ownerId ? config.ROOM_TTL_HOURS : Math.min(config.ROOM_TTL_HOURS, GUEST_ROOM_HOURS)) * HOUR,
}: {
  ownerId?: string;
  name?: string;
  hostKeyHash?: string;
  settings?: RoomDefaults;
  lifetimeMs?: number;
}): Promise<Room> {
  await requireCapacity();
  const id = randomUUID();
  const createdAt = Date.now();
  const expiresAt = createdAt + lifetimeMs;

  for (let attempt = 0; attempt < CREATE_ATTEMPTS; attempt++) {
    const code = generateRoomCode();
    const keys = [roomKey(code), ACTIVE, ...(ownerId ? [ownerSet(ownerId)] : [])];
    const created = await redis.eval(
      CREATE, keys.length, ...keys,
      code, id, ownerId, name, createdAt, expiresAt, expiresAt + GRACE_MS, hostKeyHash, config.MAX_ROOMS_PER_USER,
      JSON.stringify(settings),
    );
    if (created === -1) throw new AppError("ROOM_LIMIT", 409);
    if (created === 1) {
      return { code, id, ownerId, name, createdAt, expiresAt, settings, hostKeyHash: hostKeyHash || undefined };
    }
  }
  throw new AppError("ROOM_CODE_UNAVAILABLE", 503);
}

/** Every room of an account, also one that has just ended. */
export const listOwnedCodes = (ownerId: string): Promise<string[]> => redis.smembers(ownerSet(ownerId));

/** Call after every write to a key of this room. */
export async function registerKey(code: string, ...keys: string[]): Promise<void> {
  await redis.eval(REGISTER, 2 + keys.length, roomKey(code), keySet(code), ...keys, GRACE_MS);
}

export async function closeRoom(code: string, reason: "closed" | "expired" = "closed"): Promise<void> {
  const claimed = await redis.eval(CLAIM, 1, roomKey(code));
  const raw = await redis.hgetall(roomKey(code));
  // Somebody else is closing it right now.
  if (claimed !== 1 && raw.id) return;

  if (raw.id) {
    const room = toRoom(code, raw);
    try {
      for (const hook of closeHooks) await hook(room);
    } catch (err) {
      await redis.hdel(roomKey(code), "closing");
      throw err;
    }
  }

  const all = [channels.all(code), channels.host(code), channels.participants(code), channels.presenter(code)];
  server?.to(channels.all(code)).emit("room:closed", { reason });
  server?.in(channels.all(code)).socketsLeave(all);

  const keys = [roomKey(code), keySet(code), ACTIVE, ...(raw.ownerId ? [ownerSet(raw.ownerId)] : [])];
  await redis.eval(REMOVE, keys.length, ...keys, code);
}

async function announceRoom(code: string): Promise<Room> {
  const room = await getRoom(code);
  if (!room) throw new AppError("ROOM_NOT_FOUND", 404);
  server?.to(channels.all(code)).emit("room:updated", { name: room.name, expiresAt: room.expiresAt });
  return room;
}

export async function renameRoom(code: string, name: string): Promise<Room> {
  // `hset` alone would bring back a room that was closed just now.
  await redis.eval(
    "if redis.call('exists', KEYS[1]) == 1 then redis.call('hset', KEYS[1], 'name', ARGV[1]) end",
    1, roomKey(code), name,
  );
  return announceRoom(code);
}

/** Adds time, but never ends more than `ROOM_MAX_HOURS` from now. */
export async function extendRoom(code: string, hours: number): Promise<Room> {
  const room = await getRoom(code);
  if (!room) throw new AppError("ROOM_NOT_FOUND", 404);
  const latest = Date.now() + ROOM_MAX_HOURS * HOUR;
  const expiresAt = Math.max(room.expiresAt, Math.min(room.expiresAt + hours * HOUR, latest));
  await redis.eval(EXTEND, 3, roomKey(code), keySet(code), ACTIVE, code, expiresAt, GRACE_MS);
  return announceRoom(code);
}

/** The rooms this user may host, newest first. */
export async function listRooms(user: User): Promise<Room[]> {
  // Without a resource this is only true for someone who may host any room.
  const all = can(user, "room.host");
  const codes = all ? await redis.zrange(ACTIVE, 0, -1) : await redis.smembers(ownerSet(user.id));
  const rooms: Room[] = [];
  for (const code of codes) {
    const room = await getRoom(code);
    if (room && can(user, "room.host", room)) {
      rooms.push(room);
    } else if (!(await redis.exists(roomKey(code)))) {
      await (all ? redis.zrem(ACTIVE, code) : redis.srem(ownerSet(user.id), code));
    }
  }
  return rooms.sort((a, b) => b.createdAt - a.createdAt);
}

export async function closeExpiredRooms(): Promise<void> {
  for (const code of await redis.zrangebyscore(ACTIVE, "-inf", Date.now())) {
    // One room that cannot be closed must not hold up the others; it is tried again.
    await closeRoom(code, "expired").catch((err) => logFailure("closing a room failed", err));
  }
}

/** Rooms that are still open but end within `ms`. */
export async function roomsEndingWithin(ms: number): Promise<Room[]> {
  const rooms: Room[] = [];
  for (const code of await redis.zrangebyscore(ACTIVE, Date.now(), Date.now() + ms)) {
    const room = await getRoom(code);
    if (room) rooms.push(room);
  }
  return rooms;
}

/** For the job that runs on every instance: only one of them does the work. */
export async function runRoomCleanup(): Promise<void> {
  if (await redis.set("lock:room-cleanup", "1", "PX", 30_000, "NX")) await closeExpiredRooms();
}
