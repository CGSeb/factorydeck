DROP VIEW "project_issue";--> statement-breakpoint
ALTER TABLE "job" DROP CONSTRAINT "job_issue_number_check";--> statement-breakpoint
ALTER TABLE "job" DROP COLUMN "issue_number";--> statement-breakpoint
ALTER TABLE "git_host_issue" DROP CONSTRAINT "git_host_issue_pkey";--> statement-breakpoint
ALTER TABLE "git_host_issue" ADD PRIMARY KEY ("remote","ref");--> statement-breakpoint
ALTER TABLE "git_host_issue" ALTER COLUMN "number" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "job" ALTER COLUMN "issue_ref" SET NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "job_open_issue_unique" ON "job" ("project_id","issue_ref") WHERE "state" in ('queued', 'running');--> statement-breakpoint
ALTER TABLE "git_host_issue" ADD CONSTRAINT "git_host_issue_ref_check" CHECK (case when "ref" ~ '^[1-9][0-9]{0,9}$' then "ref"::bigint <= 2147483647 else "ref" ~ '^[A-Z][A-Z0-9]{0,9}-[1-9][0-9]{0,8}$' end and "number" is not distinct from (case when "ref" ~ '^[0-9]+$' then "ref"::integer end));--> statement-breakpoint
ALTER TABLE "job" ADD CONSTRAINT "job_issue_ref_check" CHECK (case when "issue_ref" ~ '^[1-9][0-9]{0,9}$' then "issue_ref"::bigint <= 2147483647 else "issue_ref" ~ '^[A-Z][A-Z0-9]{0,9}-[1-9][0-9]{0,8}$' end);--> statement-breakpoint
CREATE VIEW "project_issue" AS (select p.slug as project, i.ref, i.number, i.title, i.state, i.labels, i.url, i.created_at, i.closed_at, i.updated_at, i.reopened, i.state_events, i.needs_spec from git_host_issue i join project p on p.remote = i.remote);