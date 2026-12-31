import { describe, expect, it } from "vitest";
import { ROOM_CREATION_MODES, ROOM_JOIN_MODES, type RoomCreation, type RoomJoin } from "@lectureflow/shared/access";
import { can, ROLES, type Action, type Role, type User } from "../src/services/permissions.js";

type Who = Role | "guest";
type Answer = (creation: RoomCreation, join: RoomJoin) => boolean;

const yes: Answer = () => true;
const no: Answer = () => false;
const unlessUsersMayNot: Answer = (creation) => creation !== "admin";

/** action, resource, then who may: guest, user, admin, superadmin. */
type Row = [Action, "own" | "foreign" | "hostKey" | "none", Answer, Answer, Answer, Answer];

const table: Row[] = [
  ["room.join", "none", (_, join) => join === "guests", yes, yes, yes],
  ["room.create", "none", (creation) => creation === "guests", unlessUsersMayNot, yes, yes],
  ["room.host", "own", no, yes, yes, yes],
  ["room.host", "foreign", no, no, no, yes],
  ["room.host", "hostKey", ...(Array(4).fill((c: RoomCreation) => c === "guests") as [Answer, Answer, Answer, Answer])],
  ["room.present", "own", no, yes, yes, yes],
  ["room.present", "foreign", no, no, no, yes],
  ["room.present", "hostKey", ...(Array(4).fill((c: RoomCreation) => c === "guests") as [Answer, Answer, Answer, Answer])],
  ["quiz.create", "none", no, unlessUsersMayNot, yes, yes],
  ["quiz.edit", "own", no, yes, yes, yes],
  ["quiz.edit", "foreign", no, no, no, yes],
  ["results.view", "own", no, yes, yes, yes],
  ["results.view", "foreign", no, no, no, no],
  ["user.manage", "none", no, no, no, yes],
];

const WHO: Who[] = ["guest", "user", "admin", "superadmin"];
const userOf = (who: Who): User | null => (who === "guest" ? null : { id: "me", username: "me", role: who });

const resources = {
  own: { ownerId: "me" },
  foreign: { ownerId: "someone else" },
  // A foreign room, but with its key. For a superadmin that changes nothing.
  hostKey: { ownerId: "", hasHostKey: true },
  none: undefined,
};

describe("can", () => {
  it("covers every role", () => {
    expect(new Set(WHO)).toEqual(new Set(["guest", ...ROLES]));
  });

  const cells = ROOM_CREATION_MODES.flatMap((ROOM_CREATION) =>
    ROOM_JOIN_MODES.flatMap((ROOM_JOIN) =>
      table.flatMap(([action, resource, ...answers]) =>
        WHO.map((who, i) => {
          // A superadmin hosts every room, key or not.
          const allowed = (who === "superadmin" && (action === "room.host" || action === "room.present")) || answers[i](ROOM_CREATION, ROOM_JOIN);
          return [ROOM_CREATION, ROOM_JOIN, who, action, resource, allowed] as const;
        }),
      ),
    ),
  );

  it.each(cells)("creation=%s join=%s: %s %s (%s) is %s", (ROOM_CREATION, ROOM_JOIN, who, action, resource, allowed) => {
    expect(can(userOf(who), action, resources[resource], { ROOM_CREATION, ROOM_JOIN })).toBe(allowed);
  });
});
