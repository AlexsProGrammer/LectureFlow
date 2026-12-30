import { pgTable, uuid, varchar, boolean, char, text, jsonb, timestamp, pgEnum } from "drizzle-orm/pg-core";

export const questionTypeEnum = pgEnum("question_type", ["multiple_choice", "open_text"]);
export const mediaTypeEnum = pgEnum("media_type", ["image", "document"]);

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

export const quizzes = pgTable("quizzes", {
  id: uuid("id").primaryKey().defaultRandom(),
  ownerId: uuid("owner_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  title: varchar("title", { length: 255 }).notNull(),
  created_at: timestamp("created_at").notNull().defaultNow(),
});

export const questions = pgTable("questions", {
  id: uuid("id").primaryKey().defaultRandom(),
  quiz_id: uuid("quiz_id")
    .notNull()
    .references(() => quizzes.id, { onDelete: "cascade" }),
  type: questionTypeEnum("type").notNull().default("multiple_choice"),
  content: text("content").notNull(),
  options: jsonb("options"),
  correct_answer: varchar("correct_answer", { length: 500 }),
});

export const media = pgTable("media", {
  id: uuid("id").primaryKey().defaultRandom(),
  question_id: uuid("question_id")
    .notNull()
    .references(() => questions.id, { onDelete: "cascade" }),
  file_path: varchar("file_path", { length: 500 }).notNull(),
  type: mediaTypeEnum("type").notNull().default("image"),
});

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