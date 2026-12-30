import { eq } from "drizzle-orm";
import { io, type Socket } from "socket.io-client";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "../src/db/index.js";
import { sessions, users } from "../src/db/schema.js";
import { startPasswordAttempt } from "../src/services/loginGuard.js";
import { deleteExpiredSessions, revokeAllSessions, SESSION_IDLE_MS, SESSION_MAX_AGE_MS } from "../src/services/sessions.js";
import { freshAddress, joinRoom, nextEvent, ORIGIN, PASSWORD, startTestApp, type TestApp } from "./helpers.js";

let t: TestApp;
beforeAll(async () => {
  t = await startTestApp();
});
afterAll(() => t.close());
afterEach(() => vi.useRealTimers());

let counter = 0;
const newUser = () => t.createUser(`auth-${++counter}`);
type Headers = Record<string, string>;

const post = (url: string, headers: Headers, payload?: object, remoteAddress = freshAddress()) =>
  t.app.inject({ method: "POST", url, headers, payload, remoteAddress });

const me = async (headers: Headers) =>
  (await t.app.inject({ method: "GET", url: "/api/auth/me", headers, remoteAddress: freshAddress() })).json<{
    user: { username: string } | null;
  }>().user;

const tryLogin = (username: string, password: string, remoteAddress = freshAddress()) =>
  post("/api/auth/login", { origin: ORIGIN }, { username, password }, remoteAddress);

const disconnected = (socket: Socket) => nextEvent<string>(socket, "disconnect");

async function hostedRoom(user: Awaited<ReturnType<typeof newUser>>) {
  const code = (await post("/api/rooms", user.headers)).json<{ code: string }>().code;
  const socket = await t.connect(user.cookie);
  expect((await joinRoom(socket, code)).isHost).toBe(true);
  return { code, socket };
}

describe("login", () => {
  it("sets an HttpOnly cookie and returns no token or hash", async () => {
    const { username } = await newUser();
    const res = await tryLogin(username.toUpperCase(), PASSWORD);
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ user: { id: expect.any(String), username, role: "admin" } });
    const [cookie] = res.cookies;
    expect(cookie).toMatchObject({ name: "lf_session", httpOnly: true, sameSite: "Lax", path: "/" });
    expect(res.body).not.toContain(cookie.value);
    const stored = await db.select().from(sessions);
    expect(stored.map((s) => s.tokenHash)).not.toContain(cookie.value);
  });

  it("gives the same answer for unknown, wrong and inactive", async () => {
    const { username } = await newUser();
    const inactive = await newUser();
    await db.update(users).set({ isActive: false }).where(eq(users.id, inactive.id));
    for (const [name, password] of [["nobody-here", PASSWORD], [username, "wrong-password"], [inactive.username, PASSWORD]]) {
      const res = await tryLogin(name, password);
      expect([res.statusCode, res.json()]).toEqual([401, { error: { code: "INVALID_CREDENTIALS" } }]);
    }
  });

  it("takes about as long for unknown users as for known ones", async () => {
    const { username } = await newUser();
    const times: Record<string, number[]> = { known: [], unknown: [] };
    for (let i = 0; i < 7; i++) {
      for (const [kind, name] of [["known", username], ["unknown", "no-such-user"]]) {
        const start = performance.now();
        await tryLogin(name, "wrong-password");
        times[kind].push(performance.now() - start);
      }
    }
    const median = (values: number[]) => values.sort((a, b) => a - b)[3];
    const [known, unknown] = [median(times.known), median(times.unknown)];
    expect(Math.abs(known - unknown) / known).toBeLessThan(0.2);
  });

  it("blocks the 11th wrong password, but not another user on the same address", async () => {
    const victim = await newUser();
    const neighbour = await newUser();
    const address = freshAddress();
    for (let i = 0; i < 10; i++) expect((await tryLogin(victim.username, "wrong-password", address)).statusCode).toBe(401);

    const blocked = await tryLogin(victim.username, PASSWORD, address);
    expect(blocked.statusCode).toBe(429);
    expect(blocked.json().error.code).toBe("TOO_MANY_ATTEMPTS");
    expect(Number(blocked.headers["retry-after"])).toBeGreaterThan(0);
    expect((await tryLogin(neighbour.username, PASSWORD, address)).statusCode).toBe(200);
  });

  it("does not count successful logins", async () => {
    const { username } = await newUser();
    const address = freshAddress();
    for (let i = 0; i < 12; i++) expect((await tryLogin(username, PASSWORD, address)).statusCode).toBe(200);
  });

  it("limits one address over all usernames", async () => {
    const address = freshAddress();
    for (let i = 0; i < 100; i++) await (await startPasswordAttempt(`spray-${i}`, address)).failed();
    await expect(startPasswordAttempt("spray-next", address)).rejects.toMatchObject({ code: "TOO_MANY_ATTEMPTS" });
  });

  it("slows down a username attacked from many addresses instead of blocking it", async () => {
    for (let i = 0; i < 50; i++) await (await startPasswordAttempt("popular", freshAddress())).failed();
    const start = performance.now();
    await startPasswordAttempt("popular", freshAddress());
    expect(performance.now() - start).toBeGreaterThanOrEqual(1900);
  });
});

describe("ending access", () => {
  it("logs out one login, also for its open socket", async () => {
    const user = await newUser();
    const second = await t.login(user.username);
    const { socket } = await hostedRoom(user);
    const otherDevice = await t.connect(second.cookie);

    const gone = disconnected(socket);
    expect((await post("/api/auth/logout", user.headers)).statusCode).toBe(204);
    expect(await gone).toBe("io server disconnect");
    expect(await me(user.headers)).toBeNull();
    expect(await me(second.headers)).not.toBeNull();
    expect(otherDevice.connected).toBe(true);
  });

  it("logs out everywhere", async () => {
    const user = await newUser();
    const second = await t.login(user.username);
    const sockets = [await t.connect(user.cookie), await t.connect(second.cookie)];
    const gone = Promise.all(sockets.map(disconnected));
    expect((await post("/api/auth/logout-all", user.headers)).statusCode).toBe(204);
    await gone;
    expect([await me(user.headers), await me(second.headers)]).toEqual([null, null]);
  });

  it("ends all other logins when the password changes", async () => {
    const user = await newUser();
    const second = await t.login(user.username);
    const own = await t.connect(user.cookie);
    const other = await t.connect(second.cookie);

    const wrong = await post("/api/auth/change-password", user.headers, {
      currentPassword: "wrong-password",
      newPassword: "a-new-password",
    });
    expect([wrong.statusCode, wrong.json().error.code]).toEqual([403, "WRONG_PASSWORD"]);

    const gone = disconnected(other);
    const changed = await post("/api/auth/change-password", user.headers, {
      currentPassword: PASSWORD,
      newPassword: "a-new-password",
    });
    expect(changed.statusCode).toBe(204);
    await gone;
    expect(own.connected).toBe(true);
    expect(await me(user.headers)).not.toBeNull();
    expect(await me(second.headers)).toBeNull();
    expect((await tryLogin(user.username, "a-new-password")).statusCode).toBe(200);
  });

  it("locks out a deactivated account at once", async () => {
    const user = await newUser();
    const { code, socket } = await hostedRoom(user);
    await db.update(users).set({ isActive: false }).where(eq(users.id, user.id));

    // Even before the sockets are closed, host actions are refused.
    const error = nextEvent<{ message: string }>(socket, "error");
    socket.emit("next_question", { roomCode: code });
    expect((await error).message).toBe("Admin access required");
    expect(await me(user.headers)).toBeNull();
    expect((await post("/api/rooms", user.headers)).statusCode).toBe(401);

    const gone = disconnected(socket);
    await revokeAllSessions(user.id);
    await gone;
  });

  it.each([
    ["idle", SESSION_IDLE_MS],
    ["expired", SESSION_MAX_AGE_MS],
  ])("rejects an %s session", async (_label, age) => {
    const user = await newUser();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(Date.now() + age + 1000);
    expect(await me(user.headers)).toBeNull();
    await deleteExpiredSessions();
    expect(await db.select().from(sessions).where(eq(sessions.userId, user.id))).toHaveLength(0);
  });

  it("ends a session in use after 14 days", async () => {
    const user = await newUser();
    const start = Date.now();
    vi.useFakeTimers({ toFake: ["Date"] });
    for (let day = 2; day < 14; day += 2) {
      vi.setSystemTime(start + day * 86_400_000);
      expect(await me(user.headers), `day ${day}`).not.toBeNull();
    }
    vi.setSystemTime(start + SESSION_MAX_AGE_MS + 1000);
    expect(await me(user.headers)).toBeNull();
  });
});

describe("foreign websites", () => {
  it.each([["https://evil.example"], [undefined], ["null"]])("cannot change anything with Origin %s", async (origin) => {
    const { cookie } = await newUser();
    const res = await post("/api/rooms", origin === undefined ? { cookie } : { cookie, origin });
    expect([res.statusCode, res.json().error.code]).toEqual([403, "BAD_ORIGIN"]);
  });

  it("cannot open a WebSocket", async () => {
    const { cookie } = await newUser();
    const attempts: Record<string, string>[] = [{ cookie, origin: "https://evil.example" }, { cookie }];
    for (const extraHeaders of attempts) {
      const socket = io(t.url, { extraHeaders, transports: ["websocket"], reconnection: false });
      await nextEvent(socket, "connect_error");
      socket.close();
    }
  });

  it("cannot start long polling, while our own page can without an Origin header", async () => {
    const handshake = (headers: Headers) => fetch(`${t.url}/socket.io/?EIO=4&transport=polling`, { headers });
    expect((await handshake({ origin: "https://evil.example" })).status).toBe(403);
    expect((await handshake({ "sec-fetch-site": "cross-site" })).status).toBe(403);
    expect((await handshake({})).status).toBe(200);
  });
});
