CREATE TABLE "quiz_run_questions" (
	"run_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"question" jsonb NOT NULL,
	"results" jsonb NOT NULL,
	CONSTRAINT "quiz_run_questions_run_id_position_pk" PRIMARY KEY("run_id","position")
);
--> statement-breakpoint
CREATE TABLE "quiz_runs" (
	"id" uuid PRIMARY KEY NOT NULL,
	"quiz_id" uuid,
	"owner_id" uuid NOT NULL,
	"room_name" varchar(80) NOT NULL,
	"title" varchar(200) NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"ended_at" timestamp with time zone NOT NULL,
	"participant_count" integer NOT NULL
);
--> statement-breakpoint
ALTER TABLE "quiz_run_questions" ADD CONSTRAINT "quiz_run_questions_run_id_quiz_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."quiz_runs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quiz_runs" ADD CONSTRAINT "quiz_runs_quiz_id_quizzes_id_fk" FOREIGN KEY ("quiz_id") REFERENCES "public"."quizzes"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quiz_runs" ADD CONSTRAINT "quiz_runs_owner_id_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "quiz_runs_owner_idx" ON "quiz_runs" USING btree ("owner_id");--> statement-breakpoint
CREATE INDEX "quiz_runs_ended_idx" ON "quiz_runs" USING btree ("ended_at");