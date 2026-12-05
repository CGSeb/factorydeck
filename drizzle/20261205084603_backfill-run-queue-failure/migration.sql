UPDATE "job_run" SET "queued_at" = "job"."queued_at"
FROM "job"
WHERE "job"."id" = "job_run"."job_id"
	AND "job_run"."started_at" >= "job"."queued_at"
	AND "job_run"."attempt" = (SELECT max("latest"."attempt") FROM "job_run" "latest" WHERE "latest"."job_id" = "job_run"."job_id");--> statement-breakpoint
UPDATE "job_run" SET "failure" = "job"."failure"
FROM "job"
WHERE "job"."id" = "job_run"."job_id"
	AND "job"."state" = 'failed'
	AND "job_run"."attempt" = (SELECT max("latest"."attempt") FROM "job_run" "latest" WHERE "latest"."job_id" = "job_run"."job_id");
