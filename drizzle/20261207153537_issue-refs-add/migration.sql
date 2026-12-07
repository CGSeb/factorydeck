ALTER TABLE "git_host_issue" ADD COLUMN "ref" text;--> statement-breakpoint
ALTER TABLE "job" ADD COLUMN "issue_ref" text;