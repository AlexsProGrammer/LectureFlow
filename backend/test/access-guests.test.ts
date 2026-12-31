import { vi } from "vitest";
import { accessSuite } from "./accessSuite.js";

await vi.hoisted(async () => {
  const { useSettings } = await import("./accessEnv.js");
  useSettings({ LOGIN_ENABLED: "false", ROOM_CREATION: "guests", UPLOADS_ENABLED: "false" });
});

accessSuite("public without accounts");
