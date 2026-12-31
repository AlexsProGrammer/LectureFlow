import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { errorCode, freshAddress, joinRoom, ORIGIN, send, startTestApp, type TestApp } from "./helpers.js";

await vi.hoisted(async () => {
  const { useSettings } = await import("./accessEnv.js");
  useSettings({ ROOM_CREATION: "guests" });
});

describe("guest hosts", () => {
  let t: TestApp;
  beforeAll(async () => {
    t = await startTestApp();
  });
  afterAll(() => t.close());

  const create = async (remoteAddress = freshAddress()) =>
    t.app.inject({ method: "POST", url: "/api/rooms", headers: { origin: ORIGIN }, remoteAddress, payload: {} });

  it("hosts with the key, on every device, and only with it", async () => {
    const { code, hostKey, expiresAt } = (await create()).json<{ code: string; hostKey: string; expiresAt: number }>();
    expect(expiresAt - Date.now()).toBeLessThanOrEqual(4 * 60 * 60 * 1000);

    const host = await t.connect();
    expect((await send(host, "room:join", { code, hostKey })).role).toBe("host");
    await send(host, "poll:create", { question: "?", options: ["a", "b"] });
    expect((await send(await t.connect(), "room:join", { code, hostKey })).role).toBe("host");
    expect(await errorCode(host, "quiz:start", { quizId: "00000000-0000-0000-0000-000000000000" })).toBe("FORBIDDEN");

    const stranger = await t.connect();
    const wrong = await send(stranger, "room:join", { code, hostKey: "wrong-key" });
    const without = await joinRoom(await t.connect(), code);
    expect([wrong.role, without.role]).toEqual(["participant", "participant"]);
    expect(await errorCode(stranger, "poll:create", { question: "?", options: ["a", "b"] })).toBe("UNAUTHORIZED");
    expect(JSON.stringify(wrong.snapshot)).not.toContain(hostKey);
    expect(t.logs.join("")).not.toContain(hostKey);
  });

  it("allows 5 rooms per hour and address", async () => {
    const address = freshAddress();
    const statuses = [];
    for (let i = 0; i < 6; i++) statuses.push((await create(address)).statusCode);
    expect(statuses).toEqual([201, 201, 201, 201, 201, 429]);
  });
});
