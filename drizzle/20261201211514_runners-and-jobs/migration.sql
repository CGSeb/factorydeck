CREATE TABLE "job" (
	"id" bigserial PRIMARY KEY,
	"project_id" bigint NOT NULL,
	"issue_number" integer NOT NULL,
	"agent" text NOT NULL,
	"state" text NOT NULL,
	"created_by" bigint,
	"created_at" timestamp with time zone NOT NULL,
	"queued_at" timestamp with time zone NOT NULL,
	"cancel_requested_at" timestamp with time zone,
	"cancel_requested_by" bigint,
	"cancel_reason" text,
	"finished_at" timestamp with time zone,
	"result" text,
	"failure" text,
	CONSTRAINT "job_issue_number_check" CHECK ("issue_number" > 0),
	CONSTRAINT "job_state_check" CHECK ("state" in ('queued', 'running', 'succeeded', 'failed', 'cancelled')),
	CONSTRAINT "job_cancel_reason_check" CHECK (char_length("cancel_reason") <= 500),
	CONSTRAINT "job_result_check" CHECK (char_length("result") <= 4000),
	CONSTRAINT "job_failure_check" CHECK (char_length("failure") <= 500)
);
--> statement-breakpoint
CREATE TABLE "job_event" (
	"run_id" bigint,
	"sequence" integer,
	"time" timestamp with time zone NOT NULL,
	"kind" text NOT NULL,
	"message" text NOT NULL,
	CONSTRAINT "job_event_pkey" PRIMARY KEY("run_id","sequence"),
	CONSTRAINT "job_event_sequence_check" CHECK ("sequence" >= 1),
	CONSTRAINT "job_event_kind_check" CHECK ("kind" in ('text', 'action', 'failure', 'notice', 'summary')),
	CONSTRAINT "job_event_message_check" CHECK (char_length("message") <= 4000)
);
--> statement-breakpoint
CREATE TABLE "job_run" (
	"id" bigserial PRIMARY KEY,
	"job_id" bigint NOT NULL,
	"attempt" integer NOT NULL,
	"runner_id" bigint,
	"runner_name" text NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"lease_expires_at" timestamp with time zone NOT NULL,
	"ended_at" timestamp with time zone,
	"outcome" text,
	"exit_code" integer,
	"recorded_bytes" integer DEFAULT 0 NOT NULL,
	"recording_stopped" boolean DEFAULT false NOT NULL,
	CONSTRAINT "job_run_job_attempt_unique" UNIQUE("job_id","attempt"),
	CONSTRAINT "job_run_attempt_check" CHECK ("attempt" >= 1),
	CONSTRAINT "job_run_outcome_check" CHECK ("outcome" in ('succeeded', 'failed', 'cancelled', 'idle', 'lost')),
	CONSTRAINT "job_run_ended_check" CHECK (("ended_at" is null) = ("outcome" is null))
);
--> statement-breakpoint
CREATE TABLE "runner" (
	"id" bigserial PRIMARY KEY,
	"connection_id" bigint NOT NULL UNIQUE,
	"name" text NOT NULL,
	"instance" text NOT NULL,
	"version" text NOT NULL,
	"agents" text[] NOT NULL,
	"labels" text[] NOT NULL,
	"slots" integer NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"last_seen_at" timestamp with time zone NOT NULL,
	CONSTRAINT "runner_slots_check" CHECK ("slots" between 1 and 16)
);
--> statement-breakpoint
ALTER TABLE "git_host_project" ADD COLUMN "agent" text;--> statement-breakpoint
CREATE UNIQUE INDEX "job_open_issue_unique" ON "job" ("project_id","issue_number") WHERE "state" in ('queued', 'running');--> statement-breakpoint
CREATE INDEX "job_state_queued_at_index" ON "job" ("state","queued_at");--> statement-breakpoint
CREATE INDEX "job_created_by_index" ON "job" ("created_by");--> statement-breakpoint
CREATE INDEX "job_cancel_requested_by_index" ON "job" ("cancel_requested_by");--> statement-breakpoint
CREATE INDEX "job_run_runner_id_index" ON "job_run" ("runner_id");--> statement-breakpoint
ALTER TABLE "job" ADD CONSTRAINT "job_project_id_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "project"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "job" ADD CONSTRAINT "job_created_by_account_id_fkey" FOREIGN KEY ("created_by") REFERENCES "account"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "job" ADD CONSTRAINT "job_cancel_requested_by_account_id_fkey" FOREIGN KEY ("cancel_requested_by") REFERENCES "account"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "job_event" ADD CONSTRAINT "job_event_run_id_job_run_id_fkey" FOREIGN KEY ("run_id") REFERENCES "job_run"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "job_run" ADD CONSTRAINT "job_run_job_id_job_id_fkey" FOREIGN KEY ("job_id") REFERENCES "job"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "job_run" ADD CONSTRAINT "job_run_runner_id_runner_id_fkey" FOREIGN KEY ("runner_id") REFERENCES "runner"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "runner" ADD CONSTRAINT "runner_connection_id_cli_connection_id_fkey" FOREIGN KEY ("connection_id") REFERENCES "cli_connection"("id") ON DELETE CASCADE;