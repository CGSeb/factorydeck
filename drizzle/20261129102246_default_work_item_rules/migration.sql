INSERT INTO "project_rule" ("project_id", "kind", "position", "source", "pattern")
SELECT p."id", 'work_item', d."position", d."source", d."pattern"
FROM "project" p
CROSS JOIN (VALUES
	(0, 'marker', '^Work item: #(\d+)(?: \((?<role>[a-z][a-z0-9-]*)\))?$'),
	(1, 'description', '#(\d+)'),
	(2, 'title', '#(\d+)')
) AS d("position", "source", "pattern");
