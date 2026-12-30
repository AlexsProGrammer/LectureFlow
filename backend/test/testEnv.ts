import os from "node:os";
import path from "node:path";

/**
 * Points the app at the throwaway services from docker-compose.test.yml and
 * refuses anything else, so tests can never touch real data.
 */
const POSTGRES_PORT = "55432";
const REDIS_PORT = "56379";
const LOCAL_HOSTS = ["127.0.0.1", "localhost"];

export const testEnv = {
  DATABASE_URL:
    process.env.TEST_DATABASE_URL ?? `postgresql://test:test@127.0.0.1:${POSTGRES_PORT}/lectureflow_test`,
  REDIS_URL: process.env.TEST_REDIS_URL ?? `redis://127.0.0.1:${REDIS_PORT}`,
  NODE_ENV: "test",
  UPLOAD_DIR: path.join(os.tmpdir(), "lectureflow-test-uploads"),
  PUBLIC_URL: "http://localhost:54173",
  APP_SECRET: "test-only-secret-test-only-secret",
  SETUP_TOKEN: "test-setup-token",
  TRUSTED_PROXY: "172.30.0.0/24",
  // The suites reuse their accounts for many rooms.
  MAX_ROOMS_PER_USER: "10000",
  MAX_PARTICIPANTS_PER_ROOM: "1000",
};

function assertTestService(value: string, port: string) {
  const url = new URL(value);
  if (url.port !== port || !LOCAL_HOSTS.includes(url.hostname)) {
    throw new Error(`Refusing to run tests against ${url.hostname}:${url.port}, expected 127.0.0.1:${port}`);
  }
}

export function applyTestEnv() {
  assertTestService(testEnv.DATABASE_URL, POSTGRES_PORT);
  assertTestService(testEnv.REDIS_URL, REDIS_PORT);
  Object.assign(process.env, testEnv);
}
