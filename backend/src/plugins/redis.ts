import { logFailure } from "../lib/log.js";
import { Redis } from "ioredis";
import { config } from "../config.js";

const redis = new Redis(config.REDIS_URL);

redis.on("error", (err) => {
  logFailure("Redis connection error", err);
});

export { redis };
