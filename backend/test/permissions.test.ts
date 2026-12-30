import { describe, expect, it } from "vitest";
import { can, ROLES, type Action, type Role } from "../src/services/permissions.js";

// role, action, allowed on an own resource, allowed on a foreign one
const table: [Role, Action, boolean, boolean][] = [
  ["superadmin", "room.create", true, true],
  ["superadmin", "room.host", true, true],
  ["superadmin", "quiz.create", true, true],
  ["superadmin", "quiz.edit", true, true],
  ["superadmin", "user.manage", true, true],
  ["admin", "room.create", true, true],
  ["admin", "room.host", true, false],
  ["admin", "quiz.create", true, true],
  ["admin", "quiz.edit", true, false],
  ["admin", "user.manage", false, false],
  ["user", "room.create", true, true],
  ["user", "room.host", true, false],
  ["user", "quiz.create", true, true],
  ["user", "quiz.edit", true, false],
  ["user", "user.manage", false, false],
];

describe("can", () => {
  it("covers every role", () => {
    expect(new Set(table.map(([role]) => role))).toEqual(new Set(ROLES));
  });

  it.each(table)("%s %s: own %s, foreign %s", (role, action, own, foreign) => {
    const user = { id: "me", username: "me", role };
    expect(can(user, action, { ownerId: "me" })).toBe(own);
    expect(can(user, action, { ownerId: "someone else" })).toBe(foreign);
  });

  it("allows visitors nothing", () => {
    for (const [, action] of table) expect(can(null, action, { ownerId: "me" })).toBe(false);
  });
});
