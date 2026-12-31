ALTER TABLE "media" DROP CONSTRAINT "media_question_id_questions_id_fk";
--> statement-breakpoint
ALTER TABLE "questions" ALTER COLUMN "type" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "questions" ALTER COLUMN "type" SET DATA TYPE varchar(20);--> statement-breakpoint
UPDATE "quizzes" SET "title" = left("title", 200);--> statement-breakpoint
ALTER TABLE "quizzes" ALTER COLUMN "title" SET DATA TYPE varchar(200);--> statement-breakpoint
ALTER TABLE "quizzes" ALTER COLUMN "created_at" SET DATA TYPE timestamp (3) with time zone;--> statement-breakpoint
ALTER TABLE "quizzes" ALTER COLUMN "created_at" SET DEFAULT now();--> statement-breakpoint
-- Old uploads were never checked or re-encoded: they are not carried over.
DELETE FROM "media";--> statement-breakpoint
ALTER TABLE "media" ADD COLUMN "owner_id" uuid NOT NULL;--> statement-breakpoint
ALTER TABLE "media" ADD COLUMN "filename" varchar(100) NOT NULL;--> statement-breakpoint
ALTER TABLE "media" ADD COLUMN "size_bytes" integer NOT NULL;--> statement-breakpoint
ALTER TABLE "media" ADD COLUMN "width" integer NOT NULL;--> statement-breakpoint
ALTER TABLE "media" ADD COLUMN "height" integer NOT NULL;--> statement-breakpoint
ALTER TABLE "media" ADD COLUMN "created_at" timestamp (3) with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "questions" ADD COLUMN "position" integer;--> statement-breakpoint
ALTER TABLE "questions" ADD COLUMN "correct_option_ids" jsonb;--> statement-breakpoint
ALTER TABLE "questions" ADD COLUMN "explanation" text;--> statement-breakpoint
ALTER TABLE "questions" ADD COLUMN "time_limit_seconds" integer;--> statement-breakpoint
ALTER TABLE "questions" ADD COLUMN "media_id" uuid;--> statement-breakpoint
ALTER TABLE "quizzes" ADD COLUMN "updated_at" timestamp (3) with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
-- Existing questions: the old order is kept (numbered first, later updates move rows),
-- options get IDs and the correct answer refers to one of them.
UPDATE "questions" SET "position" = numbered.n FROM (
	SELECT "id", row_number() OVER (PARTITION BY "quiz_id" ORDER BY ctid) - 1 AS n FROM "questions"
) AS numbered WHERE numbered."id" = "questions"."id";--> statement-breakpoint
UPDATE "questions" SET "type" = 'single_choice' WHERE "type" = 'multiple_choice';--> statement-breakpoint
UPDATE "questions" SET "options" = COALESCE((
	SELECT jsonb_agg(jsonb_build_object('id', 'o' || n, 'text', value) ORDER BY n)
	FROM jsonb_array_elements_text(CASE WHEN jsonb_typeof("options") = 'array' THEN "options" ELSE '[]' END) WITH ORDINALITY AS t(value, n)
), '[]');--> statement-breakpoint
UPDATE "questions" SET "correct_option_ids" = COALESCE((
	SELECT jsonb_build_array(o->>'id') FROM jsonb_array_elements("options") AS o WHERE o->>'text' = "correct_answer" LIMIT 1
), '[]');--> statement-breakpoint
ALTER TABLE "questions" ALTER COLUMN "options" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "questions" ALTER COLUMN "correct_option_ids" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "questions" ALTER COLUMN "position" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "media" ADD CONSTRAINT "media_owner_id_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "questions" ADD CONSTRAINT "questions_media_id_media_id_fk" FOREIGN KEY ("media_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "questions_quiz_position_idx" ON "questions" USING btree ("quiz_id","position");--> statement-breakpoint
ALTER TABLE "media" DROP COLUMN "question_id";--> statement-breakpoint
ALTER TABLE "media" DROP COLUMN "file_path";--> statement-breakpoint
ALTER TABLE "media" DROP COLUMN "type";--> statement-breakpoint
ALTER TABLE "questions" DROP COLUMN "correct_answer";--> statement-breakpoint
DROP TYPE "public"."media_type";--> statement-breakpoint
DROP TYPE "public"."question_type";