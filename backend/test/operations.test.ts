import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { logFailure, safeError } from "../src/lib/log.js";
import { redis } from "../src/plugins/redis.js";
import { withLock } from "../src/services/locks.js";
import { ORIGIN, errorCode, joinRoom, send, startTestApp, type TestApp } from "./helpers.js";

let t: TestApp;
let host: Awaited<ReturnType<TestApp["createUser"]>>;

beforeAll(async () => {
  t = await startTestApp();
  host = await t.createUser(`operations-${Date.now()}`);
});
afterEach(() => redis.config("SET", "maxmemory", "0"));
afterAll(() => t.close());

const createRoom = () => t.app.inject({ method: "POST", url: "/api/rooms", headers: host.headers, payload: {} });
const metrics = async (headers: Record<string, string> = {}) => t.app.inject({ url: "/metrics", headers });
/** A limit just above what is in use, so that `used / max` is about `ratio`. */
async function fill(ratio: number) {
  const used = Number((await redis.info("memory")).match(/^used_memory:(\d+)/m)![1]);
  await redis.config("SET", "maxmemory", String(Math.round(used / ratio)));
}

describe("metrics", () => {
  it("count events and errors without naming rooms or people", async () => {
    const { code } = (await createRoom()).json();
    const socket = await t.connect();
    await joinRoom(socket, code);
    await errorCode(socket, "quiz:answer", { questionId: "none", text: "secret answer" });

    const res = await metrics();
    expect(res.statusCode).toBe(200);
    expect(res.body).toContain('lectureflow_socket_events_total{event="room:join"}');
    expect(res.body).toContain('lectureflow_errors_total{code="QUIZ_NOT_ACTIVE"}');
    expect(res.body).toContain("lectureflow_ready 1");
    expect(res.body).toMatch(/lectureflow_connections [1-9]/);
    expect(res.body).not.toContain(code);
    expect(res.body).not.toContain("secret answer");
  });

  it("are refused when a proxy forwarded the request", async () => {
    expect((await metrics({ "x-forwarded-for": "203.0.113.7" })).statusCode).toBe(404);
  });
});

describe("a full Redis", () => {
  it("refuses new rooms from 85% on", async () => {
    await fill(0.9);
    const res = await createRoom();
    expect([res.statusCode, res.json().error.code]).toEqual([503, "SERVER_BUSY"]);
  });

  it("answers SERVER_BUSY when a write is rejected", async () => {
    const { code } = (await createRoom()).json();
    const socket = await t.connect(host.cookie);
    await joinRoom(socket, code);
    await redis.config("SET", "maxmemory", "1");
    expect(await errorCode(socket, "chat:send", { text: "hello" })).toBe("SERVER_BUSY");
    await redis.config("SET", "maxmemory", "0");
    await send(socket, "chat:send", { text: "hello" });
  });
});

describe("logs", () => {
  it("keep the route, not the requested address", async () => {
    await t.app.inject({ url: "/api/rooms/abc234", headers: { origin: ORIGIN } });
    await t.app.inject({ url: "/nothing/abc234" });
    const written = t.logs.join("");
    expect(written).toContain("/api/rooms/:code");
    expect(written).not.toContain("abc234");
  });

  it("drop the values an error carries", () => {
    const error = new Error("Failed query: insert\nparams: participant-7,secret text");
    expect(JSON.stringify(safeError(error))).not.toContain("secret text");
    const before = t.logs.length;
    logFailure("saving failed", error);
    expect(t.logs.slice(before).join("")).not.toContain("participant-7");
  });
});

describe("periodic jobs", () => {
  it("run on one instance only", async () => {
    let runs = 0;
    const job = () => withLock(`test-${process.pid}`, 5000, async () => void runs++);
    await Promise.all([job(), job()]);
    expect(runs).toBe(1);
  });
});
