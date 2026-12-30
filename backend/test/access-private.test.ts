import { vi } from "vitest";
import { accessSuite } from "./accessSuite.js";

await vi.hoisted(async () => {
  const { example, useSettings } = await import("./accessEnv.js");
  useSettings(example("private"));
});

accessSuite("private example");
