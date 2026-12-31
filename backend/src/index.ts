import { config } from "./config.js";
import { buildApp } from "./app.js";
import { pool } from "./db/index.js";
import { runMigrations } from "./db/migrate.js";
import { redis } from "./plugins/redis.js";
import { mailer } from "./services/mail.js";

const SHUTDOWN_TIMEOUT_MS = 10_000;

try {
  await runMigrations(pool, config.MIGRATIONS_DIR);
  const app = await buildApp();

  let stopping = false;
  const shutdown = async (signal: string) => {
    if (stopping) return;
    stopping = true;
    app.log.info(`${signal} received, shutting down`);
    setTimeout(() => process.exit(1), SHUTDOWN_TIMEOUT_MS).unref();
    try {
      await app.close(); // stops accepting requests and closes the sockets
      await Promise.all([pool.end(), redis.quit()]);
      process.exit(0);
    } catch (err) {
      app.log.error(err, "shutdown failed");
      process.exit(1);
    }
  };
  for (const signal of ["SIGTERM", "SIGINT"] as const) {
    process.on(signal, () => void shutdown(signal));
  }

  await app.listen({ port: config.APP_PORT, host: "0.0.0.0" });
  if (config.REGISTRATION_MODE === "open" && config.ROOM_CREATION === "users") {
    app.log.warn("REGISTRATION_MODE=open with ROOM_CREATION=users: anyone can register and create rooms");
  }
  void mailer.check().then((works) => {
    if (!works) app.log.warn("SMTP_URL: the mail server cannot be reached, no mail will be sent");
  });
  if (config.NODE_ENV === "production") {
    for (const name of ["IMPRINT_URL", "PRIVACY_URL"] as const) {
      if (!config[name]) app.log.warn(`${name} is empty: a public server usually needs this legal page`);
    }
  }
} catch (err) {
  console.error(err);
  process.exit(1);
}
