ALTER TABLE "git_host_issue" ADD COLUMN "ready" jsonb DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE "git_host_project" ADD COLUMN "parallel_workers" integer;--> statement-breakpoint
ALTER TABLE "git_host_project" ADD COLUMN "merge_method" text;--> statement-breakpoint
ALTER TABLE "git_host_project" ADD COLUMN "ready_read" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "job" ADD COLUMN "kind" text DEFAULT 'build' NOT NULL;--> statement-breakpoint
ALTER TABLE "job" ADD COLUMN "comment_url" text;--> statement-breakpoint
ALTER TABLE "job" ADD COLUMN "pull_request" integer;--> statement-breakpoint
ALTER TABLE "job" ADD COLUMN "runs_on" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "job" ADD COLUMN "auto" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "project" ADD COLUMN "auto_build" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "project" ADD COLUMN "auto_fix" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "project" ADD COLUMN "auto_milestone" text;--> statement-breakpoint
ALTER TABLE "project" ADD COLUMN "max_running" integer;--> statement-breakpoint
ALTER TABLE "project" ADD COLUMN "runner_labels" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "git_host_project" ADD CONSTRAINT "git_host_project_parallel_workers_check" CHECK ("parallel_workers" between 1 and 32);--> statement-breakpoint
ALTER TABLE "git_host_project" ADD CONSTRAINT "git_host_project_merge_method_check" CHECK ("merge_method" in ('squash', 'merge', 'rebase'));--> statement-breakpoint
ALTER TABLE "job" ADD CONSTRAINT "job_kind_check" CHECK ("kind" in ('build', 'fix', 'answer', 'changes'));--> statement-breakpoint
ALTER TABLE "job" ADD CONSTRAINT "job_comment_url_check" CHECK (char_length("comment_url") <= 500);--> statement-breakpoint
ALTER TABLE "job" ADD CONSTRAINT "job_comment_url_kind_check" CHECK (("comment_url" is not null) = ("kind" in ('answer', 'changes')));--> statement-breakpoint
ALTER TABLE "job" ADD CONSTRAINT "job_pull_request_check" CHECK ("pull_request" > 0);--> statement-breakpoint
ALTER TABLE "job" ADD CONSTRAINT "job_pull_request_kind_check" CHECK (("pull_request" is not null) = ("kind" = 'changes'));--> statement-breakpoint
ALTER TABLE "job" ADD CONSTRAINT "job_runs_on_check" CHECK (coalesce(array_length("runs_on", 1), 0) <= 20);--> statement-breakpoint
ALTER TABLE "project" ADD CONSTRAINT "project_auto_milestone_check" CHECK (char_length("auto_milestone") between 1 and 200);--> statement-breakpoint
ALTER TABLE "project" ADD CONSTRAINT "project_max_running_check" CHECK ("max_running" between 1 and 32);--> statement-breakpoint
ALTER TABLE "project" ADD CONSTRAINT "project_runner_labels_check" CHECK (coalesce(array_length("runner_labels", 1), 0) <= 20);