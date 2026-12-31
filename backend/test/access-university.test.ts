import { vi } from "vitest";
import { accessSuite } from "./accessSuite.js";

await vi.hoisted(async () => {
  const { example, useSettings } = await import("./accessEnv.js");
  // Nothing listens there: no test may send real mail.
  useSettings({ ...example("university"), SMTP_URL: "smtp://127.0.0.1:1" });
});

accessSuite("university example");
