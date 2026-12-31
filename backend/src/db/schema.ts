import { pgTable, uuid, varchar, boolean, char, text, jsonb, timestamp, integer, index, primaryKey } from "drizzle-orm/pg-core";
import type {
  NumericSettings,
  QuestionResults,
  QuestionType,
  QuizOption,
  RunQuestion,
  ScaleSettings,
} from "@lectureflow/shared";
import type { RoomDefaults } from "../services/features.js";

export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  /** Always lowercase, see `usernameSchema`. */
  username: varchar("username", { length: 100 }).notNull().unique(),
  email: varchar("email", { length: 255 }).unique(),
  password_hash: varchar("password_hash", { length: 255 }).notNull(),
  /** One of `ROLES`, checked in the application. */
  role: varchar("role", { length: 20 }).notNull().default("user"),
  isActive: boolean("is_active").notNull().default(true),
  /** Registered, but the address is not confirmed yet. Such accounts are inactive. */
  pending: boolean("pending").notNull().default(false),
  /** The features this user chose last, for new rooms. */
  roomDefaults: jsonb("room_defaults").$type<RoomDefaults>(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const sessions = pgTable("sessions", {
  id: uuid("id").primaryKey().defaultRandom(),
  /** SHA-256 of the cookie value: a leaked database does not leak logins. */
  tokenHash: char("token_hash", { length: 64 }).notNull().unique(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull().defaultNow(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
});

/** Links sent by mail or handed over by a super admin. Deleted when used. */
export const userTokens = pgTable(
  "user_tokens",
  {
    tokenHash: char("token_hash", { length: 64 }).primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    purpose: varchar("purpose", { length: 10 }).$type<"verify" | "reset">().notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  },
  (table) => [index("user_tokens_user_idx").on(table.userId)],
);

export const invites = pgTable("invites", {
  id: uuid("id").primaryKey().defaultRandom(),
  tokenHash: char("token_hash", { length: 64 }).notNull().unique(),
  role: varchar("role", { length: 20 }).$type<"user" | "admin">().notNull(),
  createdBy: uuid("created_by")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  usedAt: timestamp("used_at", { withTimezone: true }),
});

/** Millisecond precision, so that a value survives the round trip through JSON. */
const moment = (name: string) => timestamp(name, { withTimezone: true, precision: 3 }).notNull().defaultNow();

export const quizzes = pgTable("quizzes", {
  id: uuid("id").primaryKey().defaultRandom(),
  ownerId: uuid("owner_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  title: varchar("title", { length: 200 }).notNull(),
  tags: jsonb("tags").$type<string[]>().notNull().default([]),
  createdAt: moment("created_at"),
  updatedAt: moment("updated_at"),
}, (table) => [index("quizzes_owner_idx").on(table.ownerId)]);

/** An uploaded image. It belongs to a user, so it can exist before its question is saved. */
export const media = pgTable("media", {
  id: uuid("id").primaryKey().defaultRandom(),
  ownerId: uuid("owner_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  filename: varchar("filename", { length: 100 }).notNull(),
  sizeBytes: integer("size_bytes").notNull(),
  width: integer("width").notNull(),
  height: integer("height").notNull(),
  createdAt: moment("created_at"),
});

export const questions = pgTable(
  "questions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    quizId: uuid("quiz_id")
      .notNull()
      .references(() => quizzes.id, { onDelete: "cascade" }),
    position: integer("position").notNull(),
    /** One of `QUESTION_TYPES`, checked in the application. */
    type: varchar("type", { length: 20 }).$type<QuestionType>().notNull(),
    /** Markdown, as are the options and the explanation. */
    content: text("content").notNull(),
    options: jsonb("options").$type<QuizOption[]>().notNull(),
    correctOptionIds: jsonb("correct_option_ids").$type<string[]>().notNull(),
    explanation: text("explanation"),
    timeLimitSeconds: integer("time_limit_seconds"),
    mediaId: uuid("media_id").references(() => media.id, { onDelete: "set null" }),
    imageAlt: varchar("image_alt", { length: 300 }),
    /** What only some question types need. */
    settings: jsonb("settings").$type<{ numeric?: NumericSettings; scale?: ScaleSettings }>(),
  },
  (table) => [index("questions_quiz_position_idx").on(table.quizId, table.position)],
);

/** One finished (or saved) run of a quiz. Its ID is the `runId` of the live quiz. */
export const quizRuns = pgTable(
  "quiz_runs",
  {
    id: uuid("id").primaryKey(),
    quizId: uuid("quiz_id").references(() => quizzes.id, { onDelete: "set null" }),
    ownerId: uuid("owner_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    roomName: varchar("room_name", { length: 80 }).notNull(),
    title: varchar("title", { length: 200 }).notNull(),
    startedAt: timestamp("started_at", { withTimezone: true }).notNull(),
    endedAt: timestamp("ended_at", { withTimezone: true }).notNull(),
    participantCount: integer("participant_count").notNull(),
  },
  (table) => [index("quiz_runs_owner_idx").on(table.ownerId), index("quiz_runs_ended_idx").on(table.endedAt)],
);

/** A copy of each asked question, so that later edits do not change old results. */
export const quizRunQuestions = pgTable(
  "quiz_run_questions",
  {
    runId: uuid("run_id")
      .notNull()
      .references(() => quizRuns.id, { onDelete: "cascade" }),
    position: integer("position").notNull(),
    question: jsonb("question").$type<RunQuestion>().notNull(),
    results: jsonb("results").$type<QuestionResults>().notNull(),
  },
  (table) => [primaryKey({ columns: [table.runId, table.position] })],
);
