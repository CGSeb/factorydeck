ALTER TABLE "git_host_issue" ADD COLUMN "working" jsonb DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE "git_host_issue" ADD COLUMN "review" jsonb DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE "git_host_issue" ADD COLUMN "blocked" jsonb DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE "git_host_project" ADD COLUMN "flow_history_read" boolean DEFAULT false NOT NULL;