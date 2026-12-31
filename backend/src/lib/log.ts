/**
 * The one logger. Logs never contain addresses, participant IDs, texts or room
 * codes, so errors are reduced before they are written.
 */
import type { FastifyBaseLogger } from "fastify";

let logger: Pick<FastifyBaseLogger, "info" | "warn" | "error"> = console;

export const setLogger = (next: FastifyBaseLogger) => {
  logger = next;
};

/**
 * Database and Redis errors carry the values of the failed command, in the
 * object and in every line of the message after the first one.
 */
export function safeError(error: unknown) {
  if (!(error instanceof Error)) return { message: "unknown error" };
  return {
    type: error.name,
    message: error.message.split("\n")[0],
    code: (error as { code?: string }).code,
    stack: error.stack?.split("\n").filter((line) => /^\s+at /.test(line)).join("\n"),
  };
}

export function logFailure(message: string, error: unknown, fields: Record<string, string> = {}) {
  logger.error({ ...fields, err: safeError(error) }, message);
}
