DELETE FROM "project_rule"
WHERE "kind" = 'role'
	AND "agent_type" IS NULL
	AND ("name", "description") IN (
		VALUES
			('builder', '^(Build|Worker for) '),
			('reviewer', '^Review '),
			('shipper', '^(Ship|Merge|Push) '),
			('reworker', '^(Rework|Rebase|Update) '),
			('spec-checker', 'check-spec'),
			('debugger', '^Debug '),
			('bug-checker', 'check-bug')
	);
--> statement-breakpoint
DELETE FROM "project_rule"
WHERE "kind" = 'work_item'
	AND "source" = 'marker';
--> statement-breakpoint
DELETE FROM "project_rule"
WHERE "kind" = 'work_item'
	AND "source" IN ('description', 'title')
	AND (
		"pattern" = '#(\d+)'
		OR "pattern" = (
			SELECT '(?:#(?=\d)|\b(?=' || "key" || '-))(\d+|' || "key" || '-[1-9][0-9]{0,8}(?![0-9]))'
			FROM substring("pattern" FROM '^\(\?:#\(\?=\\d\)\|\\b\(\?=([^)]+)-\)\)') AS "key"
		)
	);
--> statement-breakpoint
UPDATE "project_rule" AS "r"
SET "position" = "n"."position" + 1000000
FROM (
	SELECT "id", row_number() OVER (PARTITION BY "project_id", "kind" ORDER BY "position") - 1 AS "position"
	FROM "project_rule"
) AS "n"
WHERE "r"."id" = "n"."id";
--> statement-breakpoint
UPDATE "project_rule" SET "position" = "position" - 1000000;
