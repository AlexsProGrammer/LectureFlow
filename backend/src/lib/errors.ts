import type { FastifyError, FastifyInstance } from "fastify";
import type { z } from "zod";
import type { ErrorCode } from "@lectureflow/shared/errors";
import { safeError } from "./log.js";

/** An expected failure. Only the code reaches the client; texts live in the translation files. */
export class AppError extends Error {
  constructor(
    readonly code: ErrorCode,
    readonly status: number,
    readonly details?: unknown,
  ) {
    super(code);
  }
}

export function parse<T extends z.ZodType>(schema: T, data: unknown): z.infer<T> {
  const result = schema.safeParse(data);
  if (!result.success) {
    // Field names and reasons, never the submitted values.
    const details = result.error.issues.map((issue) => ({ field: issue.path.join("."), message: issue.message }));
    throw new AppError("VALIDATION_FAILED", 400, details);
  }
  return result.data;
}

/** Errors of Fastify and its plugins that are the client's fault. */
const CLIENT_CODES: Record<number, ErrorCode> = {
  413: "PAYLOAD_TOO_LARGE",
  429: "TOO_MANY_REQUESTS",
};

export function registerErrorHandler(app: FastifyInstance) {
  app.setErrorHandler((error: FastifyError | AppError, request, reply) => {
    if (error instanceof AppError) {
      return reply.code(error.status).send({ error: { code: error.code, details: error.details } });
    }
    const status = error.statusCode ?? 500;
    if (status >= 400 && status < 500) {
      return reply.code(status).send({ error: { code: CLIENT_CODES[status] ?? "BAD_REQUEST" } });
    }
    request.log.error({ err: safeError(error) }, "request failed");
    if (/\bOOM command not allowed/.test(error.message)) {
      return reply.code(503).send({ error: { code: "SERVER_BUSY" } });
    }
    return reply.code(500).send({ error: { code: "INTERNAL" } });
  });
}
