/**
 * Bundles frequent updates of a room: sends at once if nothing was sent lately,
 * otherwise once at the end of the pause. The last state is always delivered,
 * so `send` has to read what it sends when it runs.
 */
import { logFailure } from "../lib/log.js";
import { onRoomClose } from "./rooms.js";

interface Pause {
  timer: NodeJS.Timeout;
  next: (() => Promise<void>) | null;
}

const rooms = new Map<string, Map<string, Pause>>();

export function throttleRoom(roomCode: string, topic: string, ms: number, send: () => Promise<void>): void {
  let topics = rooms.get(roomCode);
  if (!topics) rooms.set(roomCode, (topics = new Map()));
  const running = topics.get(topic);
  if (running) {
    running.next = send;
    return;
  }

  const pause: Pause = { next: null, timer: setTimeout(end, ms).unref() };
  topics.set(topic, pause);
  run(send);

  function end() {
    topics!.delete(topic);
    if (pause.next) throttleRoom(roomCode, topic, ms, pause.next);
    else if (topics!.size === 0) rooms.delete(roomCode);
  }
}

function run(send: () => Promise<void>) {
  send().catch((err) => logFailure("throttled update failed", err));
}

/** Without a room code, for every room. */
export function clearThrottles(roomCode?: string): void {
  for (const code of roomCode ? [roomCode] : [...rooms.keys()]) {
    rooms.get(code)?.forEach(({ timer }) => clearTimeout(timer));
    rooms.delete(code);
  }
}

onRoomClose(async (room) => clearThrottles(room.code));
