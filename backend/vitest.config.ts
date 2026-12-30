import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["test/**/*.test.ts"],
    globalSetup: ["test/globalSetup.ts"],
    setupFiles: ["test/setup.ts"],
    // All test files share one database and one Redis.
    fileParallelism: false,
    testTimeout: 15_000,
  },
});
