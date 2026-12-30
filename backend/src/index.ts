import "dotenv/config";
import { buildApp } from "./app.js";

const port = parseInt(process.env.APP_PORT || "3000", 10);

try {
  const app = await buildApp();
  await app.listen({ port, host: "0.0.0.0" });
  console.log(`Server running on http://0.0.0.0:${port}`);
} catch (err) {
  console.error(err);
  process.exit(1);
}
