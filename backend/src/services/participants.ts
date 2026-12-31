/**
 * Anonymous identities. A participant has a random ID per room, which the
 * browser keeps as a signed token. The ID never leaves the server otherwise.
 */
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { config } from "../config.js";

const payloadSchema = z.object({ r: z.string(), p: z.string() });

const sign = (payload: string) =>
  createHmac("sha256", config.APP_SECRET).update(`participant:${payload}`).digest("base64url");

export const newParticipantId = () => randomBytes(16).toString("base64url");

export function createParticipantToken(roomId: string, participantId: string): string {
  const payload = Buffer.from(JSON.stringify({ r: roomId, p: participantId })).toString("base64url");
  return `${payload}.${sign(payload)}`;
}

/** The participant, if the token is genuine and belongs to this very room. */
export function readParticipantToken(token: string | undefined, roomId: string): string | null {
  const [payload, signature, ...rest] = token?.split(".") ?? [];
  if (!payload || !signature || rest.length > 0) return null;
  const expected = Buffer.from(sign(payload));
  const given = Buffer.from(signature);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  // Signed by us, so it parses.
  const data = payloadSchema.parse(JSON.parse(Buffer.from(payload, "base64url").toString()));
  return data.r === roomId ? data.p : null;
}
