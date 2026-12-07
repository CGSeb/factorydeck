ALTER TABLE "git_host_project" ADD COLUMN "tracker_kind" text;--> statement-breakpoint
ALTER TABLE "git_host_project" ADD COLUMN "tracker_team" text;--> statement-breakpoint
ALTER TABLE "git_host_project" ADD COLUMN "tracker_project" text;--> statement-breakpoint
ALTER TABLE "git_host_project" ADD COLUMN "tracker_label" text;--> statement-breakpoint
ALTER TABLE "git_host_project" ADD COLUMN "tracker_done" text;--> statement-breakpoint
ALTER TABLE "project" ADD COLUMN "tracker_connection_id" bigint;--> statement-breakpoint
ALTER TABLE "project" ADD COLUMN "tracker_team" text;--> statement-breakpoint
ALTER TABLE "project" ADD COLUMN "tracker_project_id" text;--> statement-breakpoint
ALTER TABLE "project" ADD COLUMN "tracker_project_name" text;--> statement-breakpoint
ALTER TABLE "project" ADD COLUMN "tracker_label" text;--> statement-breakpoint
ALTER TABLE "project" ADD COLUMN "tracker_token_ciphertext" text;--> statement-breakpoint
ALTER TABLE "project" ADD COLUMN "tracker_token_set_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "project" ADD COLUMN "tracker_token_set_by" bigint;--> statement-breakpoint
ALTER TABLE "project" ADD COLUMN "tracker_changes" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "project" ADD CONSTRAINT "project_tracker_connection_id_tracker_connection_id_fkey" FOREIGN KEY ("tracker_connection_id") REFERENCES "tracker_connection"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "project" ADD CONSTRAINT "project_tracker_token_set_by_account_id_fkey" FOREIGN KEY ("tracker_token_set_by") REFERENCES "account"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "project" ADD CONSTRAINT "project_tracker_check" CHECK ("tracker_connection_id" is not null or ("tracker_team" is null and "tracker_project_id" is null and "tracker_project_name" is null and "tracker_label" is null and "tracker_token_ciphertext" is null and "tracker_token_set_at" is null and "tracker_token_set_by" is null));--> statement-breakpoint
ALTER TABLE "project" ADD CONSTRAINT "project_tracker_project_check" CHECK (("tracker_project_id" is null) = ("tracker_project_name" is null));--> statement-breakpoint
ALTER TABLE "project" ADD CONSTRAINT "project_tracker_label_check" CHECK (char_length("tracker_label") between 1 and 80);--> statement-breakpoint
ALTER TABLE "project" ADD CONSTRAINT "project_tracker_token_check" CHECK (("tracker_token_ciphertext" is null) = ("tracker_token_set_at" is null) and ("tracker_token_ciphertext" is not null or "tracker_token_set_by" is null));