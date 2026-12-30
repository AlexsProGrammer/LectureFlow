/** The only place that decides what a role or an owner may do. */
export const ROLES = ["superadmin", "admin", "user"] as const;
export type Role = (typeof ROLES)[number];

export interface User {
  id: string;
  username: string;
  role: Role;
}

export type Action =
  | "room.create" | "room.host" | "quiz.create" | "quiz.edit" | "results.view" | "user.manage";

/** `user` is null for visitors. Inactive accounts never become a `User`. */
export function can(user: User | null, action: Action, resource?: { ownerId: string }): boolean {
  if (!user) return false;
  if (user.role === "superadmin") return true;
  switch (action) {
    case "room.create":
    case "quiz.create":
      return true;
    case "room.host":
    case "quiz.edit":
    case "results.view":
      return resource?.ownerId === user.id;
    case "user.manage":
      return false;
  }
}
