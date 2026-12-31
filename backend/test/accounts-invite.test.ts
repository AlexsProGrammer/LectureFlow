import { existsSync } from "node:fs";
import path from "node:path";
import { eq } from "drizzle-orm";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { config } from "../src/config.js";
import { db } from "../src/db/index.js";
import { media, quizzes, users } from "../src/db/schema.js";
import { storeImage } from "../src/services/media.js";
import { createRoom, getRoom } from "../src/services/rooms.js";
import { errorCode, freshAddress, joinRoom, nextEvent, ORIGIN, PASSWORD, startTestApp, type TestApp } from "./helpers.js";

await vi.hoisted(async () => {
  const { useSettings } = await import("./accessEnv.js");
  useSettings({
    REGISTRATION_MODE: "invite",
    ROOM_JOIN: "users",
    MAX_ROOMS_PER_USER: "3",
    MAX_PARTICIPANTS_PER_ROOM: "2",
    ROOM_TTL_HOURS: "2",
  });
});

let t: TestApp;
beforeAll(async () => {
  t = await startTestApp();
});
afterAll(() => t.close());

type Account = Awaited<ReturnType<TestApp["createUser"]>>;
let counter = 0;
const newUser = (role: "user" | "admin" | "superadmin" = "admin") =>
  t.createUser(`invite-${++counter}`, role);

const call = (who: Account | null, method: "GET" | "POST" | "PATCH" | "DELETE", url: string, payload?: object) =>
  t.app.inject({
    method,
    url,
    headers: who?.headers ?? { origin: ORIGIN },
    remoteAddress: freshAddress(),
    payload,
  });

const inviteToken = async (admin: Account, role = "user") => {
  const res = await call(admin, "POST", "/api/invites", { role });
  expect(res.statusCode).toBe(201);
  return new URL(res.json().link).searchParams.get("invite")!;
};

const login = (username: string, password = PASSWORD) =>
  call(null, "POST", "/api/auth/login", { username, password });

describe("invites", () => {
  it("creates one account, also when used twice at once", async () => {
    const root = await newUser("superadmin");
    const invite = await inviteToken(root, "admin");
    const results = await Promise.all(
      ["first-guest", "second-guest"].map((username) =>
        call(null, "POST", "/api/auth/register", { username, password: PASSWORD, invite }),
      ),
    );
    expect(results.map((res) => res.statusCode).sort()).toEqual([201, 400]);
    const created = results[0].statusCode === 201 ? "first-guest" : "second-guest";
    expect((await login(created)).json().user.role).toBe("admin");
  });

  it("stays usable if the name is taken, and can be withdrawn", async () => {
    const root = await newUser("superadmin");
    const invite = await inviteToken(root);
    const register = (username: string) =>
      call(null, "POST", "/api/auth/register", { username, password: PASSWORD, invite });
    expect((await register(root.username)).json().error.code).toBe("USERNAME_TAKEN");

    const open = (await call(root, "GET", "/api/invites")).json<{ id: string }[]>();
    expect(open.length).toBeGreaterThan(0);
    for (const { id } of open) {
      expect((await call(root, "DELETE", `/api/invites/${id}`)).statusCode).toBe(204);
    }
    expect((await register("too-late")).json().error.code).toBe("INVALID_TOKEN");
  });
});

describe("user management", () => {
  const activeSuperAdmins = async () =>
    (await db.select().from(users).where(eq(users.role, "superadmin"))).filter((user) => user.isActive);

  it("keeps one super admin when two downgrade each other", async () => {
    await db.update(users).set({ role: "admin" }).where(eq(users.role, "superadmin"));
    const [a, b] = [await newUser("superadmin"), await newUser("superadmin")];
    const results = await Promise.all([
      call(a, "PATCH", `/api/users/${b.id}`, { role: "admin" }),
      call(b, "PATCH", `/api/users/${a.id}`, { role: "admin" }),
    ]);
    expect(await activeSuperAdmins()).toHaveLength(1);
    expect(results.filter((res) => res.statusCode === 204)).toHaveLength(1);

    const [last] = await activeSuperAdmins();
    const root = last.id === a.id ? a : b;
    for (const [method, payload] of [["PATCH", { isActive: false }], ["PATCH", { role: "user" }], ["DELETE"]] as const) {
      const res = await call(root, method, `/api/users/${root.id}`, payload);
      expect(res.json().error.code).toBe("LAST_SUPERADMIN");
    }
  });

  it("ends the sessions when the role changes or the account is switched off", async () => {
    const root = await newUser("superadmin");
    for (const change of [{ role: "user" }, { isActive: false }]) {
      const other = await newUser();
      const socket = await t.connect(other.cookie);
      const gone = nextEvent(socket, "disconnect");
      expect((await call(root, "PATCH", `/api/users/${other.id}`, change)).statusCode).toBe(204);
      await gone;
      expect((await call(other, "GET", "/api/auth/me")).json().user).toBeNull();
    }
  });

  it("creates an account whose password is set through a link that works once", async () => {
    const root = await newUser("superadmin");
    const res = await call(root, "POST", "/api/users", { username: "made-by-root", role: "user" });
    expect(res.statusCode).toBe(201);
    const token = new URL(res.json().link).hash.slice("#token=".length);
    const set = () => call(null, "POST", "/api/auth/reset", { token, password: "a-new-password" });
    expect((await set()).statusCode).toBe(204);
    expect((await login("made-by-root", "a-new-password")).statusCode).toBe(200);
    expect((await set()).json().error.code).toBe("INVALID_TOKEN");
  });

  it("deletes a user with rooms, quizzes and files, but not the images others use", async () => {
    const root = await newUser("superadmin");
    const leaving = await newUser();
    const png = await sharp({ create: { width: 2, height: 2, channels: 3, background: "red" } }).png().toBuffer();
    const image = await storeImage(leaving.id, png);
    await db.insert(quizzes).values({ ownerId: leaving.id, title: "Gone" });
    const { code } = await createRoom({ ownerId: leaving.id });

    const list = (await call(root, "GET", "/api/users")).json<{ id: string; quizCount: number }[]>();
    expect(list.find((user) => user.id === leaving.id)?.quizCount).toBe(1);
    expect(JSON.stringify(list)).not.toContain("password");

    expect((await call(root, "DELETE", `/api/users/${leaving.id}`)).statusCode).toBe(204);
    expect(await getRoom(code)).toBeNull();
    expect(await db.select().from(media).where(eq(media.id, image.id))).toEqual([]);
    expect(existsSync(path.join(config.UPLOAD_DIR, path.basename(image.url)))).toBe(false);
    expect((await call(root, "DELETE", `/api/users/${leaving.id}`)).statusCode).toBe(404);
  });
});

describe("limits and required logins", () => {
  it("limits the open rooms of an account, also for parallel requests", async () => {
    const host = await newUser();
    const results = await Promise.all(Array.from({ length: 5 }, () => call(host, "POST", "/api/rooms", {})));
    expect(results.filter((res) => res.statusCode === 201)).toHaveLength(3);
    const open = results.find((res) => res.statusCode === 201)!.json<{ code: string; expiresAt: number }>();
    expect(open.expiresAt - Date.now()).toBeLessThanOrEqual(2 * 60 * 60 * 1000);
    expect((await call(host, "DELETE", `/api/rooms/${open.code}`)).statusCode).toBe(204);
    expect((await call(host, "POST", "/api/rooms", {})).statusCode).toBe(201);
  });

  it("makes one account one participant, and fills the room up to the limit", async () => {
    const host = await newUser();
    const { code } = await createRoom({ ownerId: host.id });
    const [first, second, third] = [await newUser("user"), await newUser("user"), await newUser("user")];

    expect(await errorCode(await t.connect(), "room:join", { code })).toBe("LOGIN_REQUIRED");
    const answer = await joinRoom(await t.connect(first.cookie), code);
    expect(answer.participantToken).toBeUndefined();
    expect(JSON.stringify(answer)).not.toContain(first.id);
    // A second device of the same account takes no second place.
    await joinRoom(await t.connect(first.cookie), code);
    await joinRoom(await t.connect(second.cookie), code);
    expect(await errorCode(await t.connect(third.cookie), "room:join", { code })).toBe("ROOM_FULL");
    await joinRoom(await t.connect(second.cookie), code);
    // The host is never turned away.
    expect((await joinRoom(await t.connect(host.cookie), code)).role).toBe("host");
  });
});
