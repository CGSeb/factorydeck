CREATE TABLE "git_host_milestone" (
	"remote" text,
	"id" integer,
	"title" text NOT NULL,
	"state" text NOT NULL,
	"due_on" date,
	CONSTRAINT "git_host_milestone_pkey" PRIMARY KEY("remote","id")
);
--> statement-breakpoint
ALTER TABLE "git_host_issue" ADD COLUMN "milestone" integer;--> statement-breakpoint
ALTER TABLE "git_host_project" ADD COLUMN "milestones_read" boolean DEFAULT false NOT NULL;