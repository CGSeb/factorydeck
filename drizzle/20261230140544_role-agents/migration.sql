ALTER TABLE "git_host_project" ADD COLUMN "role_agents" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "job" ADD COLUMN "role_agents" text[] DEFAULT '{}'::text[] NOT NULL;