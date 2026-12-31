/** Two instances behind one Redis: the host on one, the students on the other. */
import { spawn, type ChildProcess } from "node:child_process";
import net from "node:net";
import { fileURLToPath } from "node:url";
import { io, type Socket } from "socket.io-client";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { ORIGIN, joinRoom, nextEvent, send, startTestApp, type TestApp } from "./helpers.js";
import { testEnv } from "./testEnv.js";

let t: TestApp;
let other: ChildProcess;
let otherUrl: string;
const students: Socket[] = [];
let host: Socket;
let code: string;

const freePort = () =>
  new Promise<number>((resolve) => {
    const server = net.createServer().listen(0, "127.0.0.1", () => {
      const { port } = server.address() as net.AddressInfo;
      server.close(() => resolve(port));
    });
  });

beforeAll(async () => {
  t = await startTestApp();
  const port = await freePort();
  otherUrl = `http://127.0.0.1:${port}`;
  // A real second process: an instance keeps some state in its modules.
  other = spawn(process.execPath, ["--import", "tsx", "src/index.ts"], {
    cwd: fileURLToPath(new URL("..", import.meta.url)),
    env: { ...process.env, ...testEnv, APP_PORT: String(port) },
    stdio: ["ignore", "ignore", "inherit"],
  });
  await vi.waitFor(async () => expect((await fetch(`${otherUrl}/ready`)).ok).toBe(true), { timeout: 30_000, interval: 200 });

  const user = await t.createUser(`instances-${Date.now()}`);
  const res = await t.app.inject({ method: "POST", url: "/api/rooms", headers: user.headers, payload: {} });
  code = res.json().code;
  host = await t.connect(user.cookie);
  await joinRoom(host, code);
  for (let i = 0; i < 2; i++) {
    const socket = io(otherUrl, { extraHeaders: { origin: ORIGIN }, transports: ["websocket"], reconnection: false });
    students.push(socket);
    await nextEvent(socket, "connect");
    await joinRoom(socket, code);
  }
}, 60_000);

afterAll(async () => {
  students.forEach((socket) => socket.disconnect());
  other.kill();
  await t.close();
});

describe("two instances", () => {
  it("count the participants of both", async () => {
    const socket = await t.connect((await t.createUser(`second-host-${Date.now()}`, "superadmin")).cookie);
    const { snapshot } = await joinRoom(socket, code);
    expect(snapshot.room.participants).toBe(2);
  });

  it("carry chat messages across", async () => {
    const added = nextEvent<{ message: { text: string } }>(host, "chat:added");
    await send(students[0], "chat:send", { text: "from the other side" });
    expect((await added).message.text).toBe("from the other side");
  });

  it("carry polls and their results across", async () => {
    const created = students.map((socket) => nextEvent<{ id: string; options: { id: string }[] }>(socket, "poll:created"));
    await send(host, "poll:create", { question: "?", options: ["a", "b"], showResults: "afterVote" });
    const [poll] = await Promise.all(created);
    const results = nextEvent<{ total: number }>(students[0], "poll:results");
    await send(students[0], "poll:vote", { pollId: poll.id, optionId: poll.options[0].id });
    expect((await results).total).toBe(1);
  });

  it("run a quiz across", async () => {
    const shown = nextEvent<{ question: { id: string; options: { id: string }[] } }>(students[1], "quiz:state");
    await send(host, "quiz:startAdhoc", {
      title: "Across",
      question: {
        type: "single_choice",
        content: "?",
        options: [{ id: "a", text: "A" }, { id: "b", text: "B" }],
        correctOptionIds: ["a"],
      },
    });
    const { question } = await shown;
    const results = nextEvent<{ counts: Record<string, number> }>(host, "quiz:results");
    await send(students[1], "quiz:answer", { questionId: question.id, optionIds: ["a"] });
    expect((await results).counts).toEqual({ a: 1 });
  });
});
