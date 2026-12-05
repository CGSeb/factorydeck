ALTER TABLE "job_run" ADD COLUMN "queued_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "job_run" ADD COLUMN "session_id" text;--> statement-breakpoint
ALTER TABLE "job_run" ADD COLUMN "failure" text;--> statement-breakpoint
ALTER TABLE "job_run" ADD CONSTRAINT "job_run_session_id_check" CHECK (char_length("session_id") between 1 and 200);--> statement-breakpoint
ALTER TABLE "job_run" ADD CONSTRAINT "job_run_failure_check" CHECK (char_length("failure") <= 500);