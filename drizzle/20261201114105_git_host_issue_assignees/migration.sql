ALTER TABLE "git_host_issue" ADD COLUMN "assignees" jsonb DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE "git_host_project" ADD COLUMN "assignees_read" boolean DEFAULT false NOT NULL;