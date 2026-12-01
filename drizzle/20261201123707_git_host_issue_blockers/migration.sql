ALTER TABLE "git_host_issue" ADD COLUMN "blocked_by" jsonb DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE "git_host_project" ADD COLUMN "blockers_read" boolean DEFAULT false NOT NULL;