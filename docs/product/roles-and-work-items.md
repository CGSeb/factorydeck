# Roles and work items

Every thread (a session's main thread, each sub-agent) gets a **role** and a **work item** (the issue it works on). Every API call then belongs to exactly one role and to at most one issue, so the totals of every page add up and nothing is dropped.

Role rules and work item rules belong to each project and live in the database ([role rules](#role-rules), [work item rules](#work-item-rules)); a session of no project uses the default rules, which fit the `build-feature` and `fix-bug` workflows of factorydeck-skills.

Managers edit them on each project's [settings page](projects.md#project-settings), in the [Role rules](#role-rules-section) and [Work item rules](#work-item-rules-section) sections. They live only in the database: no configuration file holds them.

## Roles

- A session's main thread has the role `main`, except for calls a [marker](#work-item-marker) gives a role.
- A sub-agent takes the name of the first role rule matching its type and description. With no match, its role is its type (`Explore`, `general-purpose`); with an empty type, `unassigned`.
- Several rules may share a name, and a rule named like a lower-case sub-agent type (such as `general-purpose`) shares that type's row.

### Role rules

Each project holds its own ordered list of role rules, in the table `project_rule` (`kind` `role`, by `position` from 0, with `name`, `description` and `agent_type`; the table also holds the [work item rules](#work-item-rules)). A rule has a name and one or two patterns: `description`, matched against the description the sub-agent was started with, and `agent_type`, matched against its type. Patterns are JavaScript regular expressions, case-insensitive, matched anywhere unless anchored; with both, both must match. The first matching rule wins.

- A project added gets the default role rules below, in their order; the projects that existed before role rules were stored got them too. A project with no role rule has none: its sub-agents take their type as role, never the defaults.
- The rules are read from the database at each request, for the project each session belongs to ([data](data.md)): a saved change applies at once to every page and to every stored thread, without re-ingesting. When two managers save at once, the last save wins.
- Patterns are stored exactly as typed (the defaults end with a space), without slashes or flags; an empty pattern is stored as absent.

`GET /api/admin/projects/<id>/rules/role` answers `200` with `{ "status": "ok", "refreshSeconds": <n>, "rules": [{ "name", "description", "agentType" }] }` in order, an absent pattern as `null`; `503` with `{ "status": "unreachable", "refreshSeconds": <n> }` while the database is unreachable.

`PUT /api/admin/projects/<id>/rules/role` with `{ "rules": [{ "name", "description", "agentType" }] }` replaces the project's role rules and answers `200` with `{ "rules": [...] }` in the same shape. A missing, `null` or empty pattern is absent. Names are trimmed and keep their letter case. Lengths count UTF-16 code units.

Both routes check, in order, the checks shared by every route under `/api/admin/` ([projects](projects.md#admin-routes)), then `404` with `{ "error": "Not found" }` when `<id>` is not a positive integer or no project has it (also one removed meanwhile), then the body. A refused body saves nothing and answers `400` with `{ "error", "rule", "field" }`: `rule` counts from 0, and the first failing rule in list order wins, then its fields in the order `name`, `description`, `agentType`.

| `field`                      | `error`                                                                                                                                                                                                          |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `rules` (no `rule`)          | `Give a list of rules` when `rules` is missing or not a list (also a body that is not a JSON object); `At most 50 rules`.                                                                                        |
| `name`                       | `Name is required` (missing, not text or blank), `At most 40 characters`, `main and unassigned are reserved`, then `Use lower-case letters, digits and -, starting with a letter` (outside `^[a-z][a-z0-9-]*$`). |
| `description` or `agentType` | `At most 500 characters`, then `Not a valid regular expression: <reason>` (also a pattern that is not text).                                                                                                     |
| `description`                | `Give a description or an agent type pattern`: the rule has neither pattern.                                                                                                                                     |

#### Role rules section

A manager edits a project's role rules in the `Role rules` section of its [settings page](projects.md#project-settings), after `General`. It reads and saves through the routes above.

- **Rows**: one row per rule, in order, with `Name`, `Description pattern` and `Agent type pattern` (the patterns in a monospace font; an absent pattern shows empty), then `Move up` (↑), `Move down` (↓) and `Delete`. Each control names its rule by its position for assistive technology: `Name of rule 2`, `Description pattern of rule 2`, `Agent type pattern of rule 2`, `Move rule 2 up`, `Move rule 2 down`, `Delete rule 2`. `Move up` is disabled on the first row and `Move down` on the last. A moved row keeps the focus on the same button, or on the other move button once it reaches an edge; `Delete` moves the focus to the next row's `Delete` (the previous row's for the last row, `Add rule` when no row is left).
- **No rule**: `No role rule: sub-agents take their type as role.` in place of the rows.
- Under the rows, `Add rule` appends an empty row and focuses its `Name`; `Reset to defaults` fills the section with the [default role rules](#role-rules), without confirmation. Nothing is saved before `Save rules`.
- **Save rules** sends the whole list, an empty pattern as absent and every value as typed. It is disabled while the rows equal the rules last read (an edit undone counts as no change). While the request runs it reads `Saving…` and is disabled; the fields stay enabled. Once saved, the section shows the rules the API answered (names trimmed) and `Saved` shows beside the button for 3 seconds, or until the next edit.
- **Refusals** keep the edits. A `400` shows its message under the field it names (`name`, `description` or `agentType`) of the rule at its `rule` index, and the focus moves to that field; a `400` on `rules` shows under the section. If the project was removed meanwhile, `<name> is no longer in FactoryDeck.` shows under the section; a `503` shows `Database unreachable. Try again in a moment.` there, and any other failure the API's message or `Could not reach the server`.
- **Loading**: `Loading…` until the rules are read; `Database unreachable. Try again in a moment.` while the database is unreachable.
- **Refresh**: the section reloads the rules every `refreshSeconds`. Without unsaved changes it shows the new rules; with unsaved changes it keeps them.
- **Leaving with unsaved changes**: an in-app link to another page asks `Leave without saving the rules?` in a dialog, with `Stay` (focused; also `Escape` or a click outside) and `Leave`; its text reads `Your changes to the role rules are lost.` Closing or reloading the tab shows the browser's own prompt. The page asks this one question when the role rules, the [work item rules](#work-item-rules-section) or both have unsaved changes (then `Your changes to the role rules and the work item rules are lost.`). It also covers a token typed in the [Git host section](projects.md#the-git-host-section) of the same page; with only a token typed, the page asks `Leave without saving the token?`.

**Default role rules**, each on the sub-agent's description; they match the descriptions `build-feature` and `fix-bug` give their agents:

| Role           | Pattern                      |
| -------------- | ---------------------------- |
| `builder`      | `^(Build\|Worker for) `      |
| `reviewer`     | `^Review `                   |
| `shipper`      | `^(Ship\|Merge\|Push) `      |
| `reworker`     | `^(Rework\|Rebase\|Update) ` |
| `spec-checker` | `check-spec`                 |
| `debugger`     | `^Debug `                    |
| `bug-checker`  | `check-bug`                  |

## Work items

A work item is an [issue reference](data.md#what-is-stored): a number reference (`12`, a git host issue, shown `#12`) or a key reference (`ENG-123`, a tracker key). It belongs to the session's project: the same reference in two projects is two issues.

For each thread, the rules are tried in order; the first whose pattern matches its text and whose capture is an issue reference as it is gives the work item. A capture is compared exactly, letter case included: `012`, a number above 2147483647, or `eng-12` (captured by a rule, rules being case-insensitive) is not a reference, and that rule gives no work item. The rules are:

- `marker`: the closing lines of the main thread (below);
- `description`: the sub-agent's description (skipped for a main thread);
- `branch`: the thread's own git branch;
- `title`: the session's title.

A sub-agent with no match takes the work item of its main thread at the time of its first record. A main thread with no match has none (`—`).

**Default work item rules**, in this order:

| `from`        | Pattern                                                                                                          |
| ------------- | ---------------------------------------------------------------------------------------------------------------- |
| `marker`      | `^Work item: (?:#(?=\d)\|(?=[A-Z]))(\d+\|[A-Z][A-Z0-9]{0,9}-[1-9][0-9]{0,8})(?: \((?<role>[a-z][a-z0-9-]*)\))?$` |
| `description` | `#(\d+)`                                                                                                         |
| `title`       | `#(\d+)`                                                                                                         |

The default marker reads a number after `#` (`Work item: #12`) or a key without it (`Work item: ENG-123 (builder)`; `Work item: UTF-8` too, a marker line being explicit), and nothing else (`Work item: 12`, `Work item: #ENG-1`, `Work item: eng-12`). On a project whose tracker is the git host, the default `description` and `title` rules read only `#<n>`: a key in a title or an agent description gives no work item, unless a manager adds a rule such as `(ENG-\d+)`.

**Defaults of a Linear or Jira project.** For a project with a [tracker connection](trackers.md) whose effective team is `<TEAM>` (the project's own team, else the connection's default team; for a Jira connection, the project's own Jira project key, else the connection's default Jira project), the default `description` and `title` rules are `(?:#(?=\d)|\b(?=<TEAM>-))(\d+|<TEAM>-[1-9][0-9]{0,8}(?![0-9]))`, `<TEAM>` coming from the project's tracker settings. For `ENG`, a sub-agent described `Worker for ENG-123` and a session titled `ENG-123 export` both give the work item `ENG-123`; `#12` still gives `12`; `OPS-4`, `eng-123` (captured, not a reference) and `ENG-0` give none. A Jira project whose key is `ABC` reads `Worker for ABC-45` and `ABC-45 export` as `ABC-45` the same way, and the key `AB2` reads `Worker for AB2-7` as `AB2-7`. The `marker` rule is the same for every project.

- When a project's effective team changes through `PUT /api/admin/projects/<id>/tracker` (from the git host to a Linear or Jira connection, between teams or Jira project keys, between a Linear team and a Jira project key, or back to the git host), each of its `description` or `title` rules whose pattern is exactly the default for the old team (`#(\d+)` for the git host) becomes the default for the new team, in the same transaction; any other rule is kept as it is. A change of connection that keeps the same team changes no rule.
- The database migration of this version did the same for each project that already had a tracker connection: its `description` and `title` rules that were exactly `#(\d+)` became the default of its team. A branch rule such as `^[a-z]+/(\d+)-` (for `feat/52-export`) fits teams that name branches after issues.

The pages and the answers that feed them (features, bugs, overview, jobs, stats, frictions) count a thread whose work item is a key reference for that issue, never in `No work item`, and show the key as it is (`ENG-123`, see [Issue references](navigation.md#issue-references)). The [session](sessions.md#api) and [friction](frictions.md#api) answers carry it as `workItemReference`, with `workItem` `null`. A key reference whose issue was not collected has the issue status `not-collected`, even on a project whose git host collection ran: the collection never reads keys.

### Work item rules

Each project holds its own ordered list of work item rules, in the table `project_rule` (`kind` `work_item`, by `position` from 0, with `source`, the rule's `from`, and `pattern`). Patterns are JavaScript regular expressions, case-insensitive, matched anywhere unless anchored.

- A project added gets the default work item rules above, in their order; the projects that existed before work item rules were stored got them too. A project whose `marker` rule was exactly the earlier default, `^Work item: #(\d+)(?: \((?<role>[a-z][a-z0-9-]*)\))?$`, got the default above in its place when the database was migrated; a rule a manager changed was kept as it is. A project with no work item rule has none (an empty list), never the defaults: its threads get no work item, and it reads no marker.
- The rules are read from the database at each request, for the project each session belongs to ([data](data.md)): a saved change applies at once to every page and to every stored thread, without re-ingesting. When two managers save at once, the last save wins.
- Patterns are stored exactly as typed, without slashes or flags.

`GET /api/admin/projects/<id>/rules/work_item` answers `200` with `{ "status": "ok", "refreshSeconds": <n>, "rules": [{ "from", "pattern" }], "defaults": [{ "from", "pattern" }] }`, both in order, `defaults` being the default rules for the project's current tracker (above); `503` with `{ "status": "unreachable", "refreshSeconds": <n> }` while the database is unreachable.

`PUT /api/admin/projects/<id>/rules/work_item` with `{ "rules": [{ "from", "pattern" }] }` replaces the project's work item rules and answers `200` with `{ "rules": [...] }` in the same shape. Other fields of a rule are ignored. Lengths count UTF-16 code units.

Both routes check, in order, the checks shared by every route under `/api/admin/` ([projects](projects.md#admin-routes)), then `404` with `{ "error": "Not found" }` when `<id>` is not a positive integer or no project has it (also one removed meanwhile), then the body. A refused body saves nothing and answers `400` with `{ "error", "rule", "field" }`: `rule` counts from 0, and the first failing rule in list order wins, then its fields in the order `from`, `pattern`, and within a pattern the checks in the order of the table.

| `field`             | `error`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `rules` (no `rule`) | `Give a list of rules` when `rules` is missing or not a list (also a body that is not a JSON object); `At most 50 rules`.                                                                                                                                                                                                                                                                                                                                                                          |
| `from`              | `Use marker, description, branch or title`: `from` is missing or another value.                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `pattern`           | `Pattern is required` (missing, `null` or empty); `At most 500 characters`; `Not a valid regular expression: <reason>` (also a pattern that is not text); `Its capture groups could not be read`; `Needs exactly one capture group, found <n>` (for `marker`: `Needs exactly one unnamed capture group, found <n>`); then `The only named group allowed is "role"` for a named group of another name, and `Only a marker rule may have a "role" group` for a `role` group outside a `marker` rule. |

#### Work item rules section

A manager edits a project's work item rules in the `Work item rules` section of its [settings page](projects.md#project-settings), after `Role rules`. It reads and saves through the routes above, and is built and behaves like the [Role rules section](#role-rules-section), with these differences:

- **Rows**: one row per rule, in order, with `From` (a select of `marker`, `description`, `branch` and `title`, in that order) and `Pattern` (in a monospace font), then `Move up` (↑), `Move down` (↓) and `Delete`. Assistive technology reads `From of rule 2` and `Pattern of rule 2`.
- **No rule**: `No work item rule: threads have no work item.` in place of the rows.
- `Add rule` appends a rule from `description` with an empty pattern and focuses its `From`; `Reset to defaults` fills the section with the [default work item rules](#work-items) of the project's current tracker, the `defaults` of the last answer, without confirmation.
- **Save rules** sends the whole list, every pattern as typed (an empty pattern is sent empty, and refused with `Pattern is required`).
- **Refusals**: a `400` shows its message under the `From` or `Pattern` of the rule at its `rule` index, and the focus moves there; a `400` on `rules` shows under the section.
- **Leaving with unsaved changes** asks `Leave without saving the rules?`, `Your changes to the work item rules are lost.`; the page asks once whichever rules sections have unsaved changes. Saving one rules section leaves the other's edits alone, and the refresh keeps a section with unsaved changes as it is.
- **After `Use the git host`** in the [Issue tracker section](projects.md#the-issue-tracker-section) of the same page, the section loads its rules and defaults again at once. In unsaved changes, a row that is exactly a default of the old tracker becomes the same default of the new tracker, as the saved rules do; every other row stays as typed.

### Work item marker

An agent ends its work with a closing line such as `Work item: #88 (spec-writer)` (or `Work item: ENG-88 (spec-writer)` for a tracker key), and its session's calls go to issue #88 under the role `spec-writer`, without renaming the session. The `write-spec` and `check-spec` skills of factorydeck-skills write it.

- A marker is a closing line (the last line of an assistant reply in the main thread) that a `marker` rule matches. Its pattern has one unnamed capture group, the issue, and may have a named group `role`; the [routes](#work-item-rules) refuse anything else. A list may hold two `marker` rules.
- When a session has markers, its main-thread calls are split at them, whatever the rule's position: a call goes to the issue of the first marker at or after its time; calls after the last marker go to the last one. The other rules then give the main thread no work item. Two markers at the same time: the later one in the file wins.
- Calls split to a marker with a role take that role; without a role, or with `main` or `unassigned`, they stay `main`. A session then counts as one thread in each role its calls fall in.
- A sub-agent in a session with markers skips the `title` rule, and with no match of its own takes the issue in force at its first record.
- The session's `Work item` shown in lists is the last marker's issue.
- A project whose work item rules leave the `marker` rule out reads no marker.

## Orchestration share

In each session, the calls of a main thread with no work item are shared among the issues of its sub-agents, in proportion to their tokens on each issue in the same period (all four kinds). Tokens and cost are shared with the same weights. When the sub-agents have no issue in the period, those calls stay in `No work item`. A main thread with a work item keeps its calls (no share).

An issue's tokens and cost include its share; shared counts are summed before rounding and rounded to whole numbers for display only (the rounding difference goes to the largest of the four kinds). The share is not a thread: it shows as the `Orchestration` row or step. It carries no friction and no time of its own.
