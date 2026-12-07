UPDATE "job" SET "issue_ref" = "issue_number"::text;--> statement-breakpoint
UPDATE "git_host_issue" SET
	"ref" = "number"::text,
	"blocked_by" = coalesce(
		(SELECT jsonb_agg(to_jsonb("item" #>> '{}') ORDER BY "position") FROM jsonb_array_elements("git_host_issue"."blocked_by") WITH ORDINALITY AS "list"("item", "position") WHERE CASE WHEN "item" #>> '{}' ~ '^[1-9][0-9]{0,9}$' THEN ("item" #>> '{}')::bigint <= 2147483647 ELSE false END),
		'[]'::jsonb
	);--> statement-breakpoint
UPDATE "git_host_request" SET
	"closes" = coalesce(
		(SELECT jsonb_agg(to_jsonb("item" #>> '{}') ORDER BY "position") FROM jsonb_array_elements("git_host_request"."closes") WITH ORDINALITY AS "list"("item", "position") WHERE CASE WHEN "item" #>> '{}' ~ '^[1-9][0-9]{0,9}$' THEN ("item" #>> '{}')::bigint <= 2147483647 ELSE false END),
		'[]'::jsonb
	);--> statement-breakpoint
UPDATE "friction_report" SET "filters" = jsonb_set("filters", '{issue}', to_jsonb("filters" ->> 'issue'))
WHERE jsonb_typeof("filters" -> 'issue') = 'number';
