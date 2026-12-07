UPDATE "project_rule"
SET "pattern" = '^Work item: (?:#(?=\d)|(?=[A-Z]))(\d+|[A-Z][A-Z0-9]{0,9}-[1-9][0-9]{0,8})(?: \((?<role>[a-z][a-z0-9-]*)\))?$'
WHERE "kind" = 'work_item'
	AND "source" = 'marker'
	AND "pattern" = '^Work item: #(\d+)(?: \((?<role>[a-z][a-z0-9-]*)\))?$';
