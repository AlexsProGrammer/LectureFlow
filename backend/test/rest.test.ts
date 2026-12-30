import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startTestApp, type TestApp } from "./helpers.js";

let t: TestApp;
let owner: Awaited<ReturnType<TestApp["createUser"]>>;
let other: Awaited<ReturnType<TestApp["createUser"]>>;

beforeAll(async () => {
  t = await startTestApp();
  owner = await t.createUser("rest-owner");
  other = await t.createUser("rest-other");
});
afterAll(() => t.close());

const createQuiz = async () => {
  const res = await t.app.inject({
    method: "POST",
    url: "/api/quizzes",
    headers: owner.headers,
    payload: { title: "Mine" },
  });
  return res.json<{ id: string }>().id;
};

describe("quiz ownership", () => {
  it("keeps other admins out", async () => {
    const id = await createQuiz();
    const attempts = [
      { method: "PUT" as const, url: `/api/quizzes/${id}`, payload: { title: "Stolen" } },
      { method: "DELETE" as const, url: `/api/quizzes/${id}` },
      { method: "GET" as const, url: `/api/quizzes/${id}/questions` },
      { method: "POST" as const, url: `/api/quizzes/${id}/questions`, payload: { content: "?" } },
      { method: "GET" as const, url: `/api/export/quizzes/${id}` },
    ];
    for (const attempt of attempts) {
      const res = await t.app.inject({ ...attempt, headers: other.headers });
      expect(res.statusCode, `${attempt.method} ${attempt.url}`).toBe(403);
    }
  });

  it("lists only own quizzes, except for the super admin", async () => {
    const id = await createQuiz();
    const listFor = async (headers: typeof owner.headers) =>
      (await t.app.inject({ method: "GET", url: "/api/quizzes", headers })).json<{ id: string }[]>().map((q) => q.id);
    const root = await t.createUser("rest-root", "superadmin");
    expect(await listFor(owner.headers)).toContain(id);
    expect(await listFor(other.headers)).not.toContain(id);
    expect(await listFor(root.headers)).toContain(id);
  });

  it("rejects an upload for a foreign question before storing it", async () => {
    const id = await createQuiz();
    const question = await t.app.inject({
      method: "POST",
      url: `/api/quizzes/${id}/questions`,
      headers: owner.headers,
      payload: { content: "?" },
    });
    const form = new FormData();
    form.set("question_id", question.json<{ id: string }>().id);
    form.set("file", new Blob(["x"]), "x.txt");
    const res = await fetch(`${t.url}/api/upload`, { method: "POST", headers: other.headers, body: form });
    expect(res.status).toBe(403);
  });

  it("rejects an unknown question type", async () => {
    const id = await createQuiz();
    const added = await t.app.inject({
      method: "POST",
      url: `/api/quizzes/${id}/questions`,
      headers: owner.headers,
      payload: { content: "?", type: "essay" },
    });
    const imported = await t.app.inject({
      method: "POST",
      url: "/api/import/quizzes",
      headers: owner.headers,
      payload: { title: "Import", questions: [{ content: "?", type: "essay" }] },
    });
    expect(added.statusCode).toBe(400);
    expect(imported.statusCode).toBe(400);
  });
});

describe("request log", () => {
  it("contains no IP address", async () => {
    t.logs.length = 0;
    await t.app.inject({ method: "GET", url: "/api/config", remoteAddress: "203.0.113.7" });
    await fetch(`${t.url}/api/config`);
    const output = t.logs.join("");
    expect(output).toContain("/api/config");
    expect(output).not.toContain("203.0.113.7");
    expect(output).not.toMatch(/remoteAddress|remotePort|"ip"|"host"/);
  });
});
