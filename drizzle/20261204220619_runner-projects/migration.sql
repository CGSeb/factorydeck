CREATE TABLE "runner_project" (
	"runner_id" bigint,
	"project_id" bigint,
	CONSTRAINT "runner_project_pkey" PRIMARY KEY("runner_id","project_id")
);
--> statement-breakpoint
CREATE TABLE "runner_token_project" (
	"token_id" bigint,
	"project_id" bigint,
	CONSTRAINT "runner_token_project_pkey" PRIMARY KEY("token_id","project_id")
);
--> statement-breakpoint
ALTER TABLE "runner" ADD COLUMN "own_projects" text;--> statement-breakpoint
ALTER TABLE "runner_token" ADD COLUMN "all_projects" boolean DEFAULT true NOT NULL;--> statement-breakpoint
CREATE INDEX "runner_project_project_id_index" ON "runner_project" ("project_id");--> statement-breakpoint
CREATE INDEX "runner_token_project_project_id_index" ON "runner_token_project" ("project_id");--> statement-breakpoint
ALTER TABLE "runner_project" ADD CONSTRAINT "runner_project_runner_id_runner_id_fkey" FOREIGN KEY ("runner_id") REFERENCES "runner"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "runner_project" ADD CONSTRAINT "runner_project_project_id_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "project"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "runner_token_project" ADD CONSTRAINT "runner_token_project_token_id_runner_token_id_fkey" FOREIGN KEY ("token_id") REFERENCES "runner_token"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "runner_token_project" ADD CONSTRAINT "runner_token_project_project_id_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "project"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "runner" ADD CONSTRAINT "runner_own_projects_check" CHECK ("own_projects" in ('all', 'selection'));