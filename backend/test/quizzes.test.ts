import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Media, Question, Quiz, QuizSummary } from "@lectureflow/shared";
import sharp from "sharp";
import { freshAddress, startTestApp, type TestApp } from "./helpers.js";
import { choice, openText } from "./quizData.js";

type User = Awaited<ReturnType<TestApp["createUser"]>>;

let t: TestApp;
let owner: User;
let other: User;

beforeAll(async () => {
  t = await startTestApp();
  owner = await t.createUser("quiz-owner");
  other = await t.createUser("quiz-other");
});
afterAll(() => t.close());

const call = (user: User, method: "GET" | "POST" | "PUT" | "DELETE", url: string, payload?: object) =>
  // Each call from its own address, or these tests would use up the request limit of all others.
  t.app.inject({ method, url: `/api${url}`, headers: user.headers, payload, remoteAddress: freshAddress() });

async function create(questions: object[], title = "Quiz") {
  const res = await call(owner, "POST", "/quizzes", { title, questions });
  expect(res.statusCode, res.body).toBe(201);
  return res.json<Quiz>();
}

const load = async (id: string) => (await call(owner, "GET", `/quizzes/${id}`)).json<Quiz>();

/** What the editor sends back for a loaded quiz. */
const asInput = ({ title, updatedAt, questions }: Quiz) => ({
  title,
  updatedAt,
  questions: questions.map(({ media, ...question }) => ({ ...question, mediaId: media?.id ?? null })),
});

async function upload(user: User) {
  const image = await sharp({ create: { width: 4, height: 4, channels: 3, background: "#f00" } }).png().toBuffer();
  const form = new FormData();
  form.set("file", new Blob([new Uint8Array(image)]), "image.png");
  const res = await fetch(`${t.url}/api/media`, { method: "POST", headers: user.headers, body: form });
  expect(res.status).toBe(201);
  return (await res.json()) as Media;
}

const five = () => [1, 2, 3, 4, 5].map((n) => choice(`Question ${n}`, ["A", "B"], ["a"]));
const contents = (quiz: Quiz) => quiz.questions.map((q: Question) => q.content);

describe("saving a quiz", () => {
  it("keeps order and IDs when one question changes", async () => {
    const quiz = await create(five());
    const input = asInput(quiz);
    input.questions[0].content = "Changed";
    expect((await call(owner, "PUT", `/quizzes/${quiz.id}`, input)).statusCode).toBe(200);
    const saved = await load(quiz.id);
    expect(contents(saved)).toEqual(["Changed", "Question 2", "Question 3", "Question 4", "Question 5"]);
    expect(saved.questions.map((q) => q.id)).toEqual(quiz.questions.map((q) => q.id));
  });

  it("applies removals, additions and a new order", async () => {
    const quiz = await create(five());
    const input = asInput(quiz);
    const [one, , three, four, five_] = input.questions;
    input.questions = [five_, one, { ...openText("New"), mediaId: null } as never, three, four];
    await call(owner, "PUT", `/quizzes/${quiz.id}`, input);
    const saved = await load(quiz.id);
    expect(contents(saved)).toEqual(["Question 5", "Question 1", "New", "Question 3", "Question 4"]);
    expect(saved.questions.map((q) => q.id)).not.toContain(quiz.questions[1].id);
  });

  it("gives a question ID of another quiz a new one", async () => {
    const source = await create([choice("Source")]);
    const quiz = await create([choice("Mine")]);
    const input = asInput(quiz);
    input.questions = [asInput(source).questions[0]];
    await call(owner, "PUT", `/quizzes/${quiz.id}`, input);
    expect((await load(quiz.id)).questions[0].id).not.toBe(source.questions[0].id);
    expect((await load(source.id)).questions).toHaveLength(1);
  });

  it("rejects the second of two saves of the same version", async () => {
    const quiz = await create([choice("Q")]);
    const save = (title: string) => call(owner, "PUT", `/quizzes/${quiz.id}`, { ...asInput(quiz), title });
    const results = await Promise.all([save("First"), save("Second")]);
    expect(results.map((res) => res.statusCode).sort()).toEqual([200, 409]);
    const winner = results.findIndex((res) => res.statusCode === 200);
    expect(results[1 - winner].json()).toMatchObject({ error: { code: "QUIZ_CHANGED" } });
    expect((await load(quiz.id)).title).toBe(["First", "Second"][winner]);
  });

  it("names the broken field and saves nothing", async () => {
    const bad = [
      choice("Q", ["same", "same"]),
      { ...choice("Q", ["A", "B"], ["a", "b"]), type: "single_choice" },
      choice("Q", ["A", "B"], ["z"]),
      choice("Q", ["A"]),
      choice(" "),
      { ...openText("Q"), options: [{ id: "a", text: "A" }] },
      { ...choice("Q"), timeLimitSeconds: 4 },
      { ...choice("Q"), type: "essay" },
      choice("x".repeat(5001)),
    ];
    const before = (await call(owner, "GET", "/quizzes")).json<QuizSummary[]>().length;
    for (const question of bad) {
      const res = await call(owner, "POST", "/quizzes", { title: "Bad", questions: [choice("Fine"), question] });
      expect(res.statusCode, JSON.stringify(question).slice(0, 80)).toBe(400);
      expect(res.json().error.details[0].field).toMatch(/^questions\.1\./);
    }
    expect((await call(owner, "GET", "/quizzes")).json()).toHaveLength(before);
  });

  it("accepts a quiz at all limits", async () => {
    const texts = Array.from({ length: 10 }, (_, i) => `${i}`.padEnd(500, "ü"));
    const question = { ...choice("ü".repeat(5000), texts), explanation: "ü".repeat(5000) };
    const quiz = await create(Array.from({ length: 100 }, () => question), "t".repeat(200));
    expect(quiz.questions).toHaveLength(100);
  });

  it("lists quizzes with their number of questions", async () => {
    const quiz = await create(five(), "Counted");
    const empty = await create([], "Empty");
    const list = (await call(owner, "GET", "/quizzes")).json<QuizSummary[]>();
    expect(list.find((q) => q.id === quiz.id)).toMatchObject({ questionCount: 5, updatedAt: quiz.updatedAt });
    expect(list.find((q) => q.id === empty.id)).toMatchObject({ questionCount: 0 });
  });
});

describe("foreign quizzes", () => {
  it("look like missing ones", async () => {
    const quiz = await create([choice("Secret")]);
    const attempts = [
      ["GET", `/quizzes/${quiz.id}`],
      ["PUT", `/quizzes/${quiz.id}`, asInput(quiz)],
      ["DELETE", `/quizzes/${quiz.id}`],
      ["POST", `/quizzes/${quiz.id}/duplicate`],
      ["GET", `/quizzes/${quiz.id}/export`],
    ] as const;
    for (const [method, url, payload] of attempts) {
      const res = await call(other, method, url, payload);
      expect(res.statusCode, `${method} ${url}`).toBe(404);
      expect(res.json()).toMatchObject({ error: { code: "QUIZ_NOT_FOUND" } });
    }
    expect((await call(other, "GET", "/quizzes")).body).not.toContain(quiz.id);
    expect((await load(quiz.id)).questions).toHaveLength(1);
  });

  it("cannot lend their images", async () => {
    const image = await upload(owner);
    const question = { ...choice("Q"), mediaId: image.id };
    const res = await call(other, "POST", "/quizzes", { title: "Theft", questions: [question] });
    expect(res.statusCode).toBe(404);
    expect(res.json()).toMatchObject({ error: { code: "MEDIA_NOT_FOUND" } });
    await create([question]);
  });

  it("are all visible to the super admin, who can edit and copy them", async () => {
    const root = await t.createUser("quiz-root", "superadmin");
    const quiz = await create([{ ...choice("Q"), mediaId: (await upload(owner)).id }]);
    expect((await call(root, "GET", "/quizzes")).body).toContain(quiz.id);
    expect((await call(root, "PUT", `/quizzes/${quiz.id}`, asInput(quiz))).statusCode).toBe(200);
    const copy = (await call(root, "POST", `/quizzes/${quiz.id}/duplicate`)).json<Quiz>();
    expect(copy.ownerId).toBe(root.id);
    expect((await call(root, "PUT", `/quizzes/${copy.id}`, asInput(copy))).statusCode).toBe(200);
  });
});

describe("copy, export and import", () => {
  const rich = () => [
    { ...choice("```java\nint a;\n```", ["$x^2$", "no", "maybe"], ["a", "c"]), explanation: "Because" },
    { ...choice("Survey"), timeLimitSeconds: 30 },
    openText("Why?"),
  ];
  const bare = (quiz: Quiz) => quiz.questions.map(({ id: _, ...question }) => question);

  it("copies a quiz with its images", async () => {
    const image = await upload(owner);
    const quiz = await create([{ ...rich()[0], mediaId: image.id }], "Original");
    const copy = (await call(owner, "POST", `/quizzes/${quiz.id}/duplicate`)).json<Quiz>();
    expect(copy.title).toBe("Original (Copy)");
    expect(copy.id).not.toBe(quiz.id);
    expect(bare(copy)).toEqual(bare(quiz));
  });

  it("imports what it exported", async () => {
    const quiz = await create(rich(), "Ünïcode");
    const exported = await call(owner, "GET", `/quizzes/${quiz.id}/export`);
    expect(exported.headers["content-disposition"]).toContain("%C3%9Cn%C3%AFcode.json");
    expect(exported.json()).toMatchObject({ version: 1 });
    const imported = (await call(owner, "POST", "/quizzes/import", exported.json())).json<Quiz>();
    expect(imported.title).toBe(quiz.title);
    expect(bare(imported)).toEqual(bare(quiz));
  });

  it("imports everything or nothing", async () => {
    const before = (await call(owner, "GET", "/quizzes")).json<unknown[]>().length;
    for (const file of [
      { version: 2, title: "Future", questions: [] },
      { version: 1, title: "Broken", questions: [choice("Fine"), { content: "no type" }] },
    ]) {
      expect((await call(owner, "POST", "/quizzes/import", file)).statusCode).toBe(400);
    }
    expect((await call(owner, "GET", "/quizzes")).json()).toHaveLength(before);
  });
});
