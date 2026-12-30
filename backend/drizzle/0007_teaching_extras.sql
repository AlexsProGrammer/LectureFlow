ALTER TABLE "questions" ADD COLUMN "settings" jsonb;--> statement-breakpoint
ALTER TABLE "quizzes" ADD COLUMN "tags" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "room_defaults" jsonb;