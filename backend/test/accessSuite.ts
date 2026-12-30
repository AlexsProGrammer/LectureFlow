/** The permission table of plan 08, tried against real routes and socket events. */
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { config } from "../src/config.js";
import { db } from "../src/db/index.js";
import { quizzes } from "../src/db/schema.js";
import { createRoom } from "../src/services/rooms.js";
import { redis } from "../src/plugins/redis.js";
import { errorCode, freshAddress, joinRoom, ORIGIN, startTestApp, type TestApp } from "./helpers.js";

const WHO = ["guest", "user", "admin", "superadmin"] as const;
type Who = (typeof WHO)[number];

export function accessSuite(name: string) {
  describe(`who may do what: ${name}`, () => {
    let t: TestApp;
    const accounts = new Map<Who, Awaited<ReturnType<TestApp["createUser"]>>>();
    /** A room of the admin, and a quiz of theirs. */
    let code: string;
    let quizId: string;

    const logins = () => config.LOGIN_ENABLED;
    const loggedIn = (who: Who) => logins() && who !== "guest";
    const mayCreateRooms = (who: Who) =>
      !loggedIn(who) ? config.ROOM_CREATION === "guests" : who !== "user" || config.ROOM_CREATION !== "admin";
    const mayCreateQuizzes = (who: Who) => loggedIn(who) && (who !== "user" || config.ROOM_CREATION !== "admin");

    const call = (who: Who, method: "GET" | "POST", url: string, payload?: object) =>
      t.app.inject({
        method,
        url,
        headers: accounts.get(who)?.headers ?? { origin: ORIGIN },
        remoteAddress: freshAddress(),
        payload,
      });

    beforeAll(async () => {
      t = await startTestApp();
      const prefix = `access-${Math.random().toString(36).slice(2, 8)}`;
      // Without logins nobody can log in; such a server only knows guests.
      if (config.LOGIN_ENABLED) {
        for (const role of WHO.slice(1) as Exclude<Who, "guest">[]) {
          accounts.set(role, await t.createUser(`${prefix}-${role}`, role));
        }
        const owner = accounts.get("admin")!;
        code = (await createRoom({ ownerId: owner.id })).code;
        [{ id: quizId }] = await db.insert(quizzes).values({ ownerId: owner.id, title: "Theirs" }).returning();
      } else {
        code = (await createRoom({ hostKeyHash: "0".repeat(64) })).code;
      }
    });
    afterAll(async () => {
      if (quizId) await db.delete(quizzes).where(eq(quizzes.id, quizId));
      await redis.del(`room:${code}`);
      await t.close();
    });

    const roles = () => WHO.filter((who) => who === "guest" || config.LOGIN_ENABLED);

    it("creating rooms", async () => {
      for (const who of roles()) {
        const res = await call(who, "POST", "/api/rooms", {});
        const refused = who === "guest" ? 401 : 403;
        expect([who, res.statusCode]).toEqual([who, mayCreateRooms(who) ? 201 : refused]);
        // Only a guest gets a key: an account is the key of everybody else.
        expect("hostKey" in res.json()).toBe(res.statusCode === 201 && who === "guest");
      }
    });

    it("quizzes and results", async () => {
      const content = { title: "Mine", questions: [] };
      for (const who of roles()) {
        const res = await call(who, "POST", "/api/quizzes", content);
        const refused = who === "guest" ? 401 : 403;
        expect([who, res.statusCode]).toEqual([who, mayCreateQuizzes(who) ? 201 : refused]);
        expect((await call(who, "GET", "/api/runs")).statusCode).toBe(who === "guest" ? 401 : 200);
      }
    });

    it("managing users", async () => {
      for (const who of roles()) {
        const res = await call(who, "GET", "/api/users");
        const expected = !config.LOGIN_ENABLED ? 404 : who === "guest" ? 401 : who === "superadmin" ? 200 : 403;
        expect([who, res.statusCode]).toEqual([who, expected]);
        const invite = await call(who, "POST", "/api/invites", { role: "user" });
        expect(invite.statusCode).toBe(config.REGISTRATION_MODE === "invite" ? (who === "superadmin" ? 201 : 403) : 404);
      }
    });

    it("joining and hosting a room", async () => {
      for (const who of roles()) {
        const socket = await t.connect(accounts.get(who)?.cookie);
        const hosts = who === "admin" || who === "superadmin";
        if (who === "guest" && config.ROOM_JOIN === "users") {
          expect(await errorCode(socket, "room:join", { code })).toBe("LOGIN_REQUIRED");
          continue;
        }
        expect([who, (await joinRoom(socket, code)).role]).toEqual([who, hosts ? "host" : "participant"]);
        const poll = await errorCode(socket, "poll:create", { question: "?", options: ["a", "b"] });
        expect([who, poll]).toEqual([who, hosts ? "OK" : who === "guest" ? "UNAUTHORIZED" : "FORBIDDEN"]);
      }
    });

    it("switched off routes do not exist", async () => {
      const status = async (method: "GET" | "POST", url: string) => (await call("guest", method, url, {})).statusCode;
      expect((await status("POST", "/api/auth/register")) === 404).toBe(config.REGISTRATION_MODE === "closed");
      expect((await status("POST", "/api/auth/login")) === 404).toBe(!config.LOGIN_ENABLED);
      expect((await status("GET", "/api/setup/status")) === 404).toBe(!config.LOGIN_ENABLED);
      expect((await status("POST", "/api/media")) === 404).toBe(!config.UPLOADS_ENABLED);
    });
  });
}
