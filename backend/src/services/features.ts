/** Which parts of a room are switched on, and what a user chose last. */
import { eq } from "drizzle-orm";
import type { RoomFeatures } from "@lectureflow/shared";
import { FEATURES, PULSE_KINDS, type PulseKind } from "@lectureflow/shared/limits";
import { db } from "../db/index.js";
import { users } from "../db/schema.js";

export interface RoomDefaults {
  features?: Partial<RoomFeatures>;
  pulseKinds?: PulseKind[];
}

/** Everything is on unless it was switched off. */
export const featuresOf = ({ features }: RoomDefaults) =>
  Object.fromEntries(FEATURES.map((feature) => [feature, features?.[feature] ?? true])) as RoomFeatures;

export const pulseKindsOf = ({ pulseKinds }: RoomDefaults): PulseKind[] => pulseKinds ?? [...PULSE_KINDS];

/** What the new rooms of this user start with. */
export async function getRoomDefaults(userId: string): Promise<RoomDefaults> {
  const [user] = await db.select({ defaults: users.roomDefaults }).from(users).where(eq(users.id, userId));
  return user?.defaults ?? {};
}

export async function saveRoomDefaults(userId: string, settings: RoomDefaults): Promise<void> {
  const roomDefaults = { features: featuresOf(settings), pulseKinds: pulseKindsOf(settings) };
  await db.update(users).set({ roomDefaults }).where(eq(users.id, userId));
}
