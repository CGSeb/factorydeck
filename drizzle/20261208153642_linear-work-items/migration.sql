UPDATE "project_rule" AS "r"
SET "pattern" = '(?:#(?=\d)|\b(?=' || "t"."team" || '-))(\d+|' || "t"."team" || '-[1-9][0-9]{0,8}(?![0-9]))'
FROM (
	SELECT "p"."id", coalesce("p"."tracker_team", "c"."default_scope") AS "team"
	FROM "project" AS "p"
	INNER JOIN "tracker_connection" AS "c" ON "c"."id" = "p"."tracker_connection_id"
) AS "t"
WHERE "r"."project_id" = "t"."id"
	AND "r"."kind" = 'work_item'
	AND "r"."source" IN ('description', 'title')
	AND "r"."pattern" = '#(\d+)';
