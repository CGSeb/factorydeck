# Roles and work items

Every thread (a session's main thread, each sub-agent) gets a **role** and a **work item** (the issue it works on). Every API call then belongs to exactly one role and to at most one issue, so the totals of every page add up and nothing is dropped.

There are two kinds of rules. The **built-in rules** recognise what factorydeck-skills writes (the descriptions `build-feature` and `fix-bug` give their agents, its `Work item:` line, `#<n>` and the tracker team's keys); they live in the code only and apply to every project, whatever it stores, and to a session of no project. The **added rules** are the rules a project adds for its own agents and conventions; they live in the database ([role rules](#role-rules), [work item rules](#work-item-rules)). For roles and for work items, a project's added rules are tried first, in their order, then the built-in rules; the first match wins. A project with no added rule gets the built-in rules alone. A built-in rule cannot be turned off, renamed or reordered; an added rule placed first can take precedence over it.

The same rules also name the [steps](runners.md#steps) of a job's log: each subagent a job's agent starts is labelled with the role its description gets (rules with an agent type pattern left out, since the log has no type) and with the work item of the `description` rules, the project's added rules first. A rule saved on the settings page renames those steps the next time a job page loads them; lines already shown keep their label until then.

Managers edit the added rules on each project's [settings page](projects.md#project-settings), in the [Role rules](#role-rules-section) and [Work item rules](#work-item-rules-section) sections. They live only in the database: no configuration file holds them.

## Roles

- A session's main thread has the role `main`, except for calls a [marker](#work-item-marker) gives a role.
- A sub-agent takes the name of the first role rule matching its type and description, the project's added rules tried before the built-in ones. With no match, its role is its type (`Explore`, `general-purpose`); with an empty type, `unassigned`. For example, a sub-agent described `Update the docs` of type `docs-writer` is a `reworker` by the built-in rules, and a `docs-writer` in a project that adds a rule `docs-writer` on that agent type.
- Several rules may share a name, and a rule named like a lower-case sub-agent type (such as `general-purpose`) shares that type's row.

### Role rules

Each project holds its own ordered list of added role rules, in the table `project_rule` (`kind` `role`, by `position` from 0, with `name`, `description` and `agent_type`; the table also holds the added [work item rules](#work-item-rules)). A rule has a name and one or two patterns: `description`, matched against the description the sub-agent was started with, and `agent_type`, matched against its type. Patterns are JavaScript regular expressions, case-insensitive, matched anywhere unless anchored; with both, both must match. The added rules are tried first, in their order, then the [built-in role rules](#built-in-role-rules); the first matching rule wins.

- A project added stores no rule: it gets the built-in rules alone.
- An added rule may use a built-in name (another way to recognise a `builder`), and may even be identical to a built-in rule: it is stored as it is, with no warning.
- The rules are read from the database at each request, for the project each session belongs to ([data](data.md)): a saved change applies at once to every page and to every stored thread, without re-ingesting. When two managers save at once, the last save wins.
- Patterns are stored exactly as typed, without slashes or flags; an empty pattern is stored as absent.
- Up to version 3.0, each project stored the default role rules, now built in. A database migration removed from every project each role rule identical to a built-in one (same name and description pattern, no agent type pattern), and kept every other rule, in its relative order, with positions renumbered from 0. A kept rule that came after a default now comes before the built-in rules, so it wins over them, for past sessions too: a rule `fixer` on `^Review the fix` that a `reviewer` default used to hide now names the sub-agents described `Review the fix…`.

`GET /api/admin/projects/<id>/rules/role` answers `200` with `{ "status": "ok", "refreshSeconds": <n>, "rules": [{ "name", "description", "agentType" }], "builtIn": [{ "name", "description", "agentType" }] }`, `rules` being the project's added rules and `builtIn` the built-in rules, both in order, an absent pattern as `null`; `503` with `{ "status": "unreachable", "refreshSeconds": <n> }` while the database is unreachable.

`PUT /api/admin/projects/<id>/rules/role` with `{ "rules": [{ "name", "description", "agentType" }] }` replaces the project's added role rules (at most 50) and answers `200` with `{ "rules": [...] }` in the same shape. A missing, `null` or empty pattern is absent. Names are trimmed and keep their letter case. Lengths count UTF-16 code units.

Both routes check, in order, the checks shared by every route under `/api/admin/` ([projects](projects.md#admin-routes)), then `404` with `{ "error": "Not found" }` when `<id>` is not a positive integer or no project has it (also one removed meanwhile), then the body. A refused body saves nothing and answers `400` with `{ "error", "rule", "field" }`: `rule` counts from 0, and the first failing rule in list order wins, then its fields in the order `name`, `description`, `agentType`.

| `field`                      | `error`                                                                                                                                                                                                          |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `rules` (no `rule`)          | `Give a list of rules` when `rules` is missing or not a list (also a body that is not a JSON object); `At most 50 rules`.                                                                                        |
| `name`                       | `Name is required` (missing, not text or blank), `At most 40 characters`, `main and unassigned are reserved`, then `Use lower-case letters, digits and -, starting with a letter` (outside `^[a-z][a-z0-9-]*$`). |
| `description` or `agentType` | `At most 500 characters`, then `Not a valid regular expression: <reason>` (also a pattern that is not text).                                                                                                     |
| `description`                | `Give a description or an agent type pattern`: the rule has neither pattern.                                                                                                                                     |

#### Role rules section

A manager edits a project's added role rules in the `Role rules` section of its [settings page](projects.md#project-settings), after `General`. It reads and saves through the routes above. Its editable rows are the added rules only, under the sentence `Tried before the built-in rules, which follow factorydeck-skills.`; the built-in rules show apart, read-only, in the `Built-in rules` disclosure under `Save rules`.

- **Rows**: one row per rule, in order, with `Name`, `Description pattern` and `Agent type pattern` (the patterns in a monospace font; an absent pattern shows empty), then `Move up` (↑), `Move down` (↓) and `Delete`. Each control names its rule by its position for assistive technology: `Name of rule 2`, `Description pattern of rule 2`, `Agent type pattern of rule 2`, `Move rule 2 up`, `Move rule 2 down`, `Delete rule 2`. `Move up` is disabled on the first row and `Move down` on the last. A moved row keeps the focus on the same button, or on the other move button once it reaches an edge; `Delete` moves the focus to the next row's `Delete` (the previous row's for the last row, `Add rule` when no row is left).
- **No added rule**: `No added role rule.` in place of the rows.
- Under the rows, `Add rule` appends an empty row and focuses its `Name`. Nothing is saved before `Save rules`.
- **Save rules** sends the whole list, an empty pattern as absent and every value as typed. It is disabled while the rows equal the rules last read (an edit undone counts as no change). While the request runs it reads `Saving…` and is disabled; the fields stay enabled. Once saved, the section shows the rules the API answered (names trimmed) and `Saved` shows beside the button for 3 seconds, or until the next edit.
- **Refusals** keep the edits. A `400` shows its message under the field it names (`name`, `description` or `agentType`) of the rule at its `rule` index, and the focus moves to that field; a `400` on `rules` shows under the section. If the project was removed meanwhile, `<name> is no longer in FactoryDeck.` shows under the section; a `503` shows `Database unreachable. Try again in a moment.` there, and any other failure the API's message or `Could not reach the server`.
- **Built-in rules**: under `Save rules`, a `Built-in rules` button with a chevron (no count) opens and closes a read-only table of the `builtIn` rules of the last answer, in their order, with the columns `Name`, `Description pattern` and `Agent type pattern`. Its cells are plain text in the section's table style, with no actions column; an absent pattern is an empty cell, and the patterns show exactly as stored (trailing spaces kept), in a monospace font, a long one wrapping inside its cell. The button is reachable with the keyboard and tells assistive technology whether the table is open; it names the table, which has no caption. The disclosure is closed when the page opens. It opens and closes with the fold of the CLI guide's `Connect another machine` (at once under reduced motion); nothing above it moves. Opening it is not an unsaved change. It keeps its state across a refresh, a save, a tracker change, and a refresh that finds the database unreachable followed by one that recovers; another project's page starts closed. It shows only while the section shows its rules: not while loading, while the database is unreachable on the first load, or for a removed project.
- **Loading**: `Loading…` until the rules are read; `Database unreachable. Try again in a moment.` while the database is unreachable.
- **Refresh**: the section reloads the rules every `refreshSeconds`. Without unsaved changes it shows the new rules; with unsaved changes it keeps them. The built-in rules always follow the last answer.
- **Leaving with unsaved changes**: an in-app link to another page asks `Leave without saving the rules?` in a dialog, with `Stay` (focused; also `Escape` or a click outside) and `Leave`; its text reads `Your changes to the role rules are lost.` Closing or reloading the tab shows the browser's own prompt. The page asks this one question when the role rules, the [work item rules](#work-item-rules-section) or both have unsaved changes (then `Your changes to the role rules and the work item rules are lost.`). It also covers a token typed in the [Git host section](projects.md#the-git-host-section) of the same page; with only a token typed, the page asks `Leave without saving the token?`.

#### Built-in role rules

In this order, each on the sub-agent's description; they match the descriptions `build-feature` and `fix-bug` give their agents. Where roles follow the order of the rules (the order in which roles take their colours), the built-in roles come first, in this order, then the roles only added rules name, by project name and rule position.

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

For each thread, the rules are tried in order, the project's added rules first, then the [built-in work item rules](#built-in-work-item-rules); the first whose pattern matches its text and whose capture is an issue reference as it is gives the work item. A capture is compared exactly, letter case included: `012`, a number above 2147483647, or `eng-12` (captured by a rule, rules being case-insensitive) is not a reference, and that rule gives no work item. The rules are:

- `marker`: the closing lines of the main thread (below), for the built-in `marker` rule only;
- `description`: the sub-agent's description (skipped for a main thread);
- `branch`: the thread's own git branch;
- `title`: the session's title.

A sub-agent with no match takes the work item of its main thread at the time of its first record. A main thread with no match has none (`—`).

#### Built-in work item rules

In this order:

| `from`        | Pattern                                                                                                          |
| ------------- | ---------------------------------------------------------------------------------------------------------------- |
| `marker`      | `^Work item: (?:#(?=\d)\|(?=[A-Z]))(\d+\|[A-Z][A-Z0-9]{0,9}-[1-9][0-9]{0,8})(?: \((?<role>[a-z][a-z0-9-]*)\))?$` |
| `description` | `#(\d+)`                                                                                                         |
| `title`       | `#(\d+)`                                                                                                         |

The built-in marker reads a number after `#` (`Work item: #12`) or a key without it (`Work item: ENG-123 (builder)`; `Work item: UTF-8` too, a marker line being explicit), and nothing else (`Work item: 12`, `Work item: #ENG-1`, `Work item: eng-12`). On a project whose tracker is the git host, and for a session of no project, the built-in `description` and `title` rules read only `#<n>`: a key in a title or an agent description gives no work item, unless a manager adds a rule such as `(ENG-\d+)`.

**Built-in rules of a Linear or Jira project.** For a project with a [tracker connection](trackers.md) whose effective team is `<TEAM>` (the project's own team, else the connection's default team; for a Jira connection, the project's own Jira project key, else the connection's default Jira project), the built-in `description` and `title` rules are `(?:#(?=\d)|\b(?=<TEAM>-))(\d+|<TEAM>-[1-9][0-9]{0,8}(?![0-9]))`, `<TEAM>` coming from the project's tracker settings. For `ENG`, a sub-agent described `Worker for ENG-123` and a session titled `ENG-123 export` both give the work item `ENG-123`; `#12` still gives `12`; `OPS-4`, `eng-123` (captured, not a reference) and `ENG-0` give none. A Jira project whose key is `ABC` reads `Worker for ABC-45` and `ABC-45 export` as `ABC-45` the same way, and the key `AB2` reads `Worker for AB2-7` as `AB2-7`. The `marker` rule is the same for every project.

- When a project's effective team changes through `PUT /api/admin/projects/<id>/tracker` (from the git host to a Linear or Jira connection, between teams or Jira project keys, between a Linear team and a Jira project key, or back to the git host), no stored rule is rewritten: the built-in `description` and `title` rules follow the new team at the next request, and the added rules stay as they are.
- A branch rule such as `^[a-z]+/(\d+)-` (for `feat/52-export`), added by a manager, fits teams that name branches after issues.

The pages and the answers that feed them (features, bugs, overview, jobs, stats, frictions) count a thread whose work item is a key reference for that issue, never in `No work item`, and show the key as it is (`ENG-123`, see [Issue references](navigation.md#issue-references)). The [session](sessions.md#api) and [friction](frictions.md#api) answers carry it as `workItemReference`, with `workItem` `null`. A key reference whose issue was not collected has the issue status `not-collected`, even on a project whose git host collection ran: the collection never reads keys.

### Work item rules

Each project holds its own ordered list of added work item rules, in the table `project_rule` (`kind` `work_item`, by `position` from 0, with `source`, the rule's `from`, and `pattern`). Patterns are JavaScript regular expressions, case-insensitive, matched anywhere unless anchored. An added rule reads a `description`, a `branch` or a `title`, never the closing lines: only the built-in `marker` rule reads the `Work item:` line.

- A project added stores no rule: it gets the built-in rules alone, the `marker` rule included.
- An added rule identical to a built-in one is accepted and stored as it is, with no warning.
- The rules are read from the database at each request, for the project each session belongs to ([data](data.md)): a saved change applies at once to every page and to every stored thread, without re-ingesting. When two managers save at once, the last save wins.
- Patterns are stored exactly as typed, without slashes or flags.
- Up to version 3.0, each project stored the default work item rules, now built in. A database migration removed from every project every `marker` rule, and each `description` and `title` rule whose pattern is exactly `#(\d+)`, or exactly the Linear or Jira pattern above for the team key the pattern itself names (whether or not the instance still knows that key). Every other rule was kept, in its relative order, with positions renumbered from 0, and now comes before the built-in rules.

`GET /api/admin/projects/<id>/rules/work_item` answers `200` with `{ "status": "ok", "refreshSeconds": <n>, "rules": [{ "from", "pattern" }], "builtIn": [{ "from", "pattern" }] }`, `rules` being the project's added rules and `builtIn` the built-in rules for the project's current tracker (above), `marker` first, both in order. `503` with `{ "status": "unreachable", "refreshSeconds": <n> }` while the database is unreachable.

`PUT /api/admin/projects/<id>/rules/work_item` with `{ "rules": [{ "from", "pattern" }] }` replaces the project's added work item rules (at most 50) and answers `200` with `{ "rules": [...] }` in the same shape. Other fields of a rule are ignored. Lengths count UTF-16 code units.

Both routes check, in order, the checks shared by every route under `/api/admin/` ([projects](projects.md#admin-routes)), then `404` with `{ "error": "Not found" }` when `<id>` is not a positive integer or no project has it (also one removed meanwhile), then the body. A refused body saves nothing and answers `400` with `{ "error", "rule", "field" }`: `rule` counts from 0, and the first failing rule in list order wins, then its fields in the order `from`, `pattern`, and within a pattern the checks in the order of the table.

| `field`             | `error`                                                                                                                                                                                                                                                                                                                                                                                               |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `rules` (no `rule`) | `Give a list of rules` when `rules` is missing or not a list (also a body that is not a JSON object); `At most 50 rules`.                                                                                                                                                                                                                                                                             |
| `from`              | `Use description, branch or title`: `from` is missing, `marker` or another value.                                                                                                                                                                                                                                                                                                                     |
| `pattern`           | `Pattern is required` (missing, `null` or empty); `At most 500 characters`; `Not a valid regular expression: <reason>` (also a pattern that is not text); `Its capture groups could not be read`; `Needs exactly one capture group, found <n>`; then `The only named group allowed is "role"` for a named group of another name, and `Only a marker rule may have a "role" group` for a `role` group. |

#### Work item rules section

A manager edits a project's added work item rules in the `Work item rules` section of its [settings page](projects.md#project-settings), after `Role rules`. It reads and saves through the routes above, lists the added rules only, under the same sentence, and is built and behaves like the [Role rules section](#role-rules-section), with these differences:

- **Rows**: one row per rule, in order, with `From` (a select of `description`, `branch` and `title`, in that order) and `Pattern` (in a monospace font), then `Move up` (↑), `Move down` (↓) and `Delete`. Assistive technology reads `From of rule 2` and `Pattern of rule 2`.
- **No added rule**: `No added work item rule.` in place of the rows.
- `Add rule` appends a rule from `description` with an empty pattern and focuses its `From`.
- **Built-in rules**: its own `Built-in rules` disclosure, opening and closing apart from the role rules' one, shows the columns `From` and `Pattern`: the `marker` rule, then `description` and `title` with `#(\d+)`, or with the current team pattern for a Linear or Jira project. A default team changed on the [Trackers page](trackers.md) shows at the section's next refresh.
- **Save rules** sends the whole list, every pattern as typed (an empty pattern is sent empty, and refused with `Pattern is required`).
- **Refusals**: a `400` shows its message under the `From` or `Pattern` of the rule at its `rule` index, and the focus moves there; a `400` on `rules` shows under the section.
- **Leaving with unsaved changes** asks `Leave without saving the rules?`, `Your changes to the work item rules are lost.`; the page asks once whichever rules sections have unsaved changes. Saving one rules section leaves the other's edits alone, and the refresh keeps a section with unsaved changes as it is.
- **After any successful tracker save** in the [Issue tracker section](projects.md#the-issue-tracker-section) of the same page (`Use the git host`, or a Linear or Jira save, the same team included), the section loads its rules again at once, so the built-in rules show the new team pattern; unsaved added rules are kept as typed, never rewritten, and no stored rule changes with the tracker.

### Work item marker

An agent ends its work with a closing line such as `Work item: #88 (spec-writer)` (or `Work item: ENG-88 (spec-writer)` for a tracker key), and its session's calls go to issue #88 under the role `spec-writer`, without renaming the session. The `write-spec` and `check-spec` skills of factorydeck-skills write it.

- A marker is a closing line (the last line of an assistant reply in the main thread) that the built-in `marker` rule matches. Its pattern has one unnamed capture group, the issue, and a named group `role`. A project cannot add a `marker` rule: the [routes](#work-item-rules) refuse one, and a `marker` rule left in the database is never read.
- When a session has markers, its main-thread calls are split at them, whatever the added rules: a call goes to the issue of the first marker at or after its time; calls after the last marker go to the last one. The other rules then give the main thread no work item. Two markers at the same time: the later one in the file wins.
- Calls split to a marker with a role take that role; without a role, or with `main` or `unassigned`, they stay `main`. A session then counts as one thread in each role its calls fall in.
- A sub-agent in a session with markers skips the `title` rule, and with no match of its own takes the issue in force at its first record.
- The session's `Work item` shown in lists is the last marker's issue.
- Every project, and every session of no project, reads markers.

## Orchestration share

In each session, the calls of a main thread with no work item are shared among the issues of its sub-agents, in proportion to their tokens on each issue in the same period (all four kinds). Tokens and cost are shared with the same weights. When the sub-agents have no issue in the period, those calls stay in `No work item`. A main thread with a work item keeps its calls (no share).

An issue's tokens and cost include its share; shared counts are summed before rounding and rounded to whole numbers for display only (the rounding difference goes to the largest of the four kinds). The share is not a thread: it shows as the `Orchestration` row or step. It carries no friction and no time of its own.
