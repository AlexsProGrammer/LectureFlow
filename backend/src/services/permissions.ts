/** The only place that decides what a role or an owner may do. */
import { config, type Config } from "../config.js";
export const ROLES = ["superadmin", "admin", "user"] as const;
export type Role = (typeof ROLES)[number];

export interface User {
  id: string;
  username: string;
  role: Role;
}

export type Action =
  | "room.join"
  | "room.create"
  | "room.host"
  | "room.present"
  | "quiz.create"
  | "quiz.edit"
  | "results.view"
  | "user.manage";

export type Access = Pick<Config, "ROOM_CREATION" | "ROOM_JOIN">;

export interface Resource {
  /** Empty for a room of a guest. */
  ownerId?: string;
  /** The visitor showed the host key of this room. */
  hasHostKey?: boolean;
}

/** `user` is null for visitors. Inactive accounts never become a `User`. */
export function can(user: User | null, action: Action, resource?: Resource, access: Access = config): boolean {
  const owns = !!user && resource?.ownerId === user.id;
  // Who may create rooms may also prepare what happens in them.
  const creates = !!user && (user.role !== "user" || access.ROOM_CREATION !== "admin");
  switch (action) {
    case "room.join":
      return !!user || access.ROOM_JOIN === "guests";
    case "room.create":
      return user ? creates : access.ROOM_CREATION === "guests";
    // The projector shows what only a host may steer, and needs the same proof.
    case "room.present":
    case "room.host":
      // The key of a guest room counts only while the server allows guest hosts.
      if (resource?.hasHostKey && access.ROOM_CREATION === "guests") return true;
      return owns || user?.role === "superadmin";
    case "quiz.create":
      return creates;
    case "quiz.edit":
      return owns || user?.role === "superadmin";
    case "results.view":
      // Not even a super admin reads the results of others.
      return owns;
    case "user.manage":
      return user?.role === "superadmin";
  }
}
