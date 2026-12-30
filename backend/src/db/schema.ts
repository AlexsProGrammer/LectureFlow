import { pgTable, uuid, varchar, boolean, char, text, jsonb, timestamp, integer, index } from "drizzle-orm/pg-core";
import type { QuestionType, QuizOption } from "@lectureflow/shared";

export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  /** Always lowercase, see `usernameSchema`. */
  username: varchar("username", { length: 100 }).notNull().unique(),
  email: varchar("email", { length: 255 }).unique(),
  password_hash: varchar("password_hash", { length: 255 }).notNull(),
  /** One of `ROLES`, checked in the application. */
  role: varchar("role", { length: 20 }).notNull().default("user"),
  isActive: boolean("is_active").notNull().default(true),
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

/** Millisecond precision, so that a value survives the round trip through JSON. */
const moment = (name: string) => timestamp(name, { withTimezone: true, precision: 3 }).notNull().defaultNow();

export const quizzes = pgTable("quizzes", {
  id: uuid("id").primaryKey().defaultRandom(),
  ownerId: uuid("owner_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  title: varchar("title", { length: 200 }).notNull(),
  createdAt: moment("created_at"),
  updatedAt: moment("updated_at"),
});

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
  },
  (table) => [index("questions_quiz_position_idx").on(table.quizId, table.position)],
);

export const quizResults = pgTable("quiz_results", {
  id: uuid("id").primaryKey().defaultRandom(),
  quiz_id: uuid("quiz_id")
    .notNull()
    .references(() => quizzes.id, { onDelete: "cascade" }),
  room_code: varchar("room_code", { length: 10 }).notNull(),
  question_id: uuid("question_id")
    .notNull()
    .references(() => questions.id, { onDelete: "cascade" }),
  aggregated_results: jsonb("aggregated_results").notNull(),
  completed_at: timestamp("completed_at").notNull().defaultNow(),
});