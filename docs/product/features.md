# Features and issues

`/features` lists the issues of the factory for the period: every [collected](data.md#git-host) issue open now, whatever the period; every collected issue whose [merge time](outcomes.md#help-from-a-person) or, closed without merge, whose close time falls in the period; and every issue with a call in the period, not found and not collected ones included (below). `/features/<n>?project=<slug>` tells how one issue got where it is. An issue is identified by its project and number. A bug has its issue page at `/bugs/<n>` instead ([Page of a bug](bugs.md#page-of-a-bug)), and every link to a bug's issue page goes there.

## What an issue counts

- **Issues of the list**, for the period and the project selection:
  - every collected issue (stored by the git host collection under the project's current remote, whatever its labels) **open now**: its stored state is `open` and its stage is not one of the three merged stages. An open issue whose closing request merged into another branch than the default one is merged, not open now. An open-now issue shows on every period, `Today` included;
  - every collected issue whose merge time falls in the period;
  - every collected issue closed without merge whose close time falls in the period: its stored close time, or its update time when the git host gave none;
  - every issue with a call in the period, as before: an issue merged or closed before the period stays when it has a call in it.
  - A project before its first successful collection lists only the issues with a call in the period. A project whose last collection failed, or that has no token any more, lists its stored issues as last collected; an issue deleted or transferred on the git host stays. The list has no limit of rows.
- An issue of the list with no call in the period has 0 sessions, calls, tokens (each kind) and cost, no orchestration share, no role and no last activity. Its stage, kind, score, rounds and labels are those of any collected issue.
- **Calls of an issue**: the calls of every thread whose [work item](roles-and-work-items.md#work-items) is the issue, plus its [orchestration share](roles-and-work-items.md#orchestration-share).
- **Sessions of an issue**: the sessions with at least one call on it in the period, its share included.
- **Merged issues**, in the header and the `merged` figures: the issues of the list at a merged stage with at least one call in the period. A merged issue with no call in the period is on the list but in none of these figures.
- **Tokens per merged issue**: the tokens of those merged issues, orchestration included, divided by their number.
- **Merged without a person**: the share of those merged issues at stage `Merged`.
- **Sessions of all time**: the sessions with at least one call of a thread whose work item is the issue, whatever the period, with the project's current role and work item rules and over the whole issue (not per bug version). Orchestration shares are left out, so it can be lower than the period's sessions.
- Stage, score and rounds are the issue's current values, whatever the period ([Outcomes](outcomes.md)).
- The `No work item` row holds every call no issue receives. Every list's tokens, `No work item` included, equal the overview total for the same period and project.

## Features list

The header `Features` sums up the period: `<n> issues · <m> merged, <k> without a person · <t> tokens per merged issue` (the last two parts left out with no merged issue). `<n>` counts every issue of [the list](#what-an-issue-counts), those with no call in the period included; `<m>`, `<k>` and `<t>` count only the [merged issues](#what-an-issue-counts) with a call in the period.

`No activity in this period.` shows, in place of the filters and the table, only when the list has no issue and the period has no call, and no [milestone](#milestone-filter) is selected. Otherwise the filters and the table show, even when no issue has a call in the period: the groups, the `No work item` row when it has calls, and the `Total` row, with its zeros.

### Stage filter

A strip of the four [board groups](outcomes.md#stages), each with its number of issues (those with no call in the period included) and tokens. Selecting a group shows only that group and sets `stage` to `ready`, `working`, `in-review` or `merged`; selecting it again removes it. Values match exactly: another spelling, an empty or unknown value means none; repeated, the first counts. A group with no issue shows `No issue in this stage.`

### Kind filter

When at least one project of the selection has a [bug label](outcomes.md#kinds), even with no bug in the period, three pills sit beside the stage filter: `All` (the default), `Features <n>` and `Bugs <n>`, where `<n>` is the number of issues of that [kind](outcomes.md#kinds) in the list for the period and project, all stages together. An issue whose kind is unknown (not found, not collected) shows under `All` only. With no such project, the filter is absent and every issue shows.

Selecting `Features` or `Bugs` sets `kind` to `feature` or `bug`; `All` removes it. Values match exactly: another spelling, an empty or unknown value means `All`; repeated, the first counts. A `kind` in the URL while the filter is absent is ignored. The kind is kept when the period, the project, the stage or the sort changes.

With a kind selected, the header, the stage filter's counts and tokens and the table show only the issues of that kind, and the `No work item` and `Total` rows are left out. The kind and stage filters combine. A kind with no issue shows `No bug in this period.` or `No feature in this period.`; with a stage also selected and no issue in it, `No issue in this stage.` While the list reloads, the filter stays with its last counts.

### Milestone filter

In the filters row, after the kind pills (first when the kind filter is absent), a select labelled `Milestone` offers `All milestones` (the default), then each [git host milestone](data.md#collection) of the selection's projects in the order of the API's `milestones` (open ones first, by due date earliest first, then closed ones, by due date latest first) as `<title> (<issues>)`, a closed one as `<title> (<issues>) · closed`, then `No milestone`, with no count. `<issues>` counts the issues of the list with that milestone, for the period, the project and the selected kind, all stages together. A milestone titled `none` is not offered (`none` always means `No milestone`); the due date is not shown. The select shows when the selection's projects have at least one milestone, or when the URL names one, so an applied filter is never hidden; a milestone in the URL that no project has shows at the top of the options as `<title> (0)`.

Choosing a milestone sets `milestone=<title>`; `No milestone` sets `milestone=none`, and `All milestones` removes it. A milestone titled `all` is a milestone like any other. The parameter is trimmed; empty means `All milestones`; repeated, the first counts. The milestone is kept when the period, the project, the kind, the stage or the sort changes; the sidebar links do not carry it.

With a milestone selected, the header, the kind pills' counts, the stage filter's counts and tokens and the table show only the issues of that milestone (with `No milestone`, the issues without one; issues not found or not collected have no milestone to match), and the `No work item` and `Total` rows are left out. The milestone, kind and stage filters combine. When no issue of the list matches the milestone and the kind, `No issue in this milestone.` replaces the table, in place of the kind message and of `No activity in this period.`; when the milestone has issues but none in the selected stage, `No issue in this stage.` While the list reloads, the select stays with its last options.

### Issues table

Rows are grouped under header rows, in this order: `In review`, `Working`, `Ready`, `Merged`, then `Closed` (stage `Closed without merge`) and `Unknown` (not found or not collected); an empty group is left out. Columns:

- `Issue`: `<title> (#<n>)`, the title first and the number in parentheses in a muted style that never breaks across lines, linked to the issue page with the period; `#<n> (not found)` for a number the git host does not know, and `#<n>` alone when the title was not collected. A bug then shows a `Bug` badge in the danger tone, on the same line when it fits; a feature or an issue of unknown kind shows none. An issue with [assignees](data.md#collection) shows them on their own muted line under its title and badge, outside the link, as on a [board card](overview.md#board) (`@ada @bob +3`, read `Assigned to ada, bob and 3 more` by assistive technology); an issue without assignee shows no such line. An issue that never had a session (its [sessions of all time](#what-an-issue-counts) are 0) shows a muted `No session yet` on its own line under its title and badge, outside the link, in every group; an issue whose sessions all fall outside the period shows no such line;
- `Project`, only with `All projects`;
- `Split by role`: a thin bar of the issue's tokens by role, orchestration last; `—` when the issue has no role in the period;
- `Sessions`, `Rounds`;
- `Serenity`: the score of the report that counts, in the success tone at or above its threshold, in the warning tone with `below threshold` under it, `—` without a report;
- `Tokens`.

A sort select offers `Last activity` (the default, latest call of the issue in the period, orchestration left out), `Tokens`, `Sessions`, `Review rounds`, `Serenity` (lowest first), `Issue number`; every other option sorts the highest first. Rows sort inside their group; issues without a value come last (with `Last activity`, the issues with no call in the period, highest number first); ties go to the latest activity, then the highest number. The sort is kept in the URL; the default leaves no parameter.

An issue with no call in the period shows `0` in `Sessions` and `Tokens`, and `—` in `Rounds` and `Serenity` when it has no report.

After the groups: a `No work item` row, then a bold `Total` row with all sessions and the period's tokens. Both are left out while a stage, a kind or a milestone is selected.

## Issue page

The back link `← <project name> features` returns to `/features` with the issue's project and the period. The header is `<title> (#<n>)`, the title linked to the issue on the git host (with a small `↗`) and the muted `(#<n>)` outside the link (`#<n> (not found)` for a number the git host does not know, `#<n>` when the title was not collected), then the stage and `<first> → <last> · <s> sessions` (the dates of its first and last call in the period, one date when equal). In place of that activity:

- an issue that never had a session (its `allTime.sessions` is 0) shows `No session yet`, even when its orchestration share gives it tokens in the period;
- an issue with sessions but no call in the period (the orchestration share counts as a call) shows `No activity in this period · <k> sessions, last on <date>` (`1 session`), where `<k>` and the date are its [sessions of all time](#what-an-issue-counts) and the day of its latest call (`18 Nov`, in the browser's time zone, with the year only when it is not the current year: `18 Nov 2025`). This holds for a collected issue and for one not found or not collected that has calls at another time.

An unknown issue shows `Issue not found.` and `← Features`. A bug opened here moves to `/bugs/<n>` ([Redirects](bugs.md#redirects)).

### Timeline

Titled `How it got merged` for a merged stage, else `Where it stands`. It lists, in order:

- **Steps**: the issue's threads in the order they started; consecutive threads of the same role form one step (builder, reviewer, builder makes three steps). A step's title is its role, with ` ×<k>` for several threads (`reviewer ×2`); its detail is `<role> · <k> thread(s)` and the date and time or their range (`18 Nov, 09:00 → 11:30`, or across days `18 Nov, 09:00 → 19 Nov, 14:00`); its tokens are its threads' sum. Each thread row shows its description (or its session title for a main thread or a blank description), links to its session, and shows its start and tokens. The step marker has the role's colour.
- **Milestones**, between the steps, after the last step that started at or before them (or before the first step), in time order; a tie puts the milestone after the step:
  - a serenity report: `Serenity <score>/100 (threshold <threshold>)` then ` · merge refused: <reasons>` (warning tone) or ` · merge allowed` (success tone), with its date and time and `#<n>` linked to the request;
  - a needs-spec episode: `Needs spec`, with `waiting for a person` while the label is on, or `answered <date and time>`, in the warning tone.
    Milestones have a smaller marker, no role colour, no tokens. These timeline milestones are a different thing from the issue's milestone on the git host. Only those inside the period show; an episode that started before the period is not shown.
- **Orchestration**, last, when the issue has a share: `Share of the orchestrating sessions`, with its tokens and no thread.

Every step, thread and milestone of the period shows, with no limit. With no thread in the period: `No activity in this period.` An issue that never had a session shows `No session yet.` instead, then, under it, its milestones of the period and its `Orchestration` row when it has a share; the line alone when there is neither.

### Summary

Beside the timeline: the issue's tokens, its orchestration share, its split by role, its serenity score (with `from <first>` under it when the [score path](outcomes.md#serenity-reports) changed), review rounds, then its details: `Assignees` first, every [assignee](data.md#collection) of the issue as `<name> (@<login>)`, or `@<login>` when the name is empty or equals the login without letter case, separated by commas, or `None` for a collected issue with none (the line is left out for an issue not found or not collected); then pull request, checks, labels (each in its git host colour, text black or white for contrast), reworked, and `Frictions`: the issue's frictions in the period, linking to `/frictions?project=<slug>&issue=<n>&period=<period>`, or `None`.

The issue's tokens equal its row on `/features` for the same period and project. An issue with no call in the period shows `0` tokens and `—` in place of the split by role, with its stage, labels, pull request and checks as collected.

## API

- `GET /api/features`: with `kind=feature` or `kind=bug`, only the issues of that kind, with `merged` computed on them (another value answers `400`). With `milestone=<title>`, only the issues whose [git host milestone](data.md#collection) has that title, letter case included, after trimming the parameter; with `milestone=none`, only the collected issues without milestone, those whose milestone is no longer stored included (`none` always means this, even when a milestone is titled `none`). Issues not found or not collected show only without a milestone filter; a title no project has answers `200` with no row; an empty `milestone` means no filter, and a repeated one keeps the first. The `noWorkItem` row and the totals are not issue rows and stay as they are, as with a kind. Per issue its `kind` (`feature`, `bug`, or `null` for an issue not found or not collected, see [Kinds](outcomes.md#kinds)), its `milestone` (`{ "title", "state": "open" | "closed", "dueOn": <YYYY-MM-DD date or null> }`, the milestone on the git host of the issue's own project, or `null` for an issue without milestone, whose milestone is no longer stored, not found or not collected), its `assignees` (`[{ "login", "name" }]`, its [assignees on the git host](data.md#collection) as last collected, sorted by login lower-cased, compared by code unit, at most 20; `[]` for an issue with none, not found or not collected, and for every issue of a project not read since the assignees are collected), stage, score, rounds, sessions, tokens with their four kinds, cost, orchestration share, `roles` (by tokens, orchestration last) and `lastAt` (`null` with no call in the period), and `allTime` (`{ "sessions": <n>, "lastAt": <time or null> }`: the [sessions of all time](#what-an-issue-counts) and the time of the latest call of a thread whose work item is the issue, whatever the period; `{ "sessions": 0, "lastAt": null }` with none); the issues are those of [the list](#what-an-issue-counts), in no particular order; the `noWorkItem` row and the totals, which have no `kind`; `merged` (count, without a person, `tokensPerIssue`, cost per issue, on the merged issues of the list with a call in the period); `bugTickets`, `true` when a project of the selection has a bug label; `kinds` (`{ "feature": <n>, "bug": <n> }`), counted on every issue of the list after the milestone filter and before the kind filter (`merged` comes after both); and `milestones`, one entry per distinct title among the milestones of the selection's projects, `{ "title", "state", "dueOn", "issues": <n> }`, where `issues` counts the issues of the list with that milestone after the kind filter and before the milestone filter. A title shared by several projects is one entry: `open` if any of them is open, its due date the earliest among the open ones, or, when all are closed, the earliest of all. Open milestones come first, by due date earliest first (none last), then closed ones, by due date latest first (none last); ties by title, compared numerically and without letter case (`2.9` before `2.10`). Every milestone is listed, with no limit.
- `GET /api/features/<n>?project=<slug>`: the issue, its `kind` (same values), its `milestone` (same shape and values; on a bug's page of any `version`, the issue's current milestone), its `assignees` (same shape and values; on a bug's page of any `version`, the issue's current assignees), its `threads` (`sessionId`, `sessionTitle`, `threadId`, `role`, `description` or `null` for a main thread, `firstAt`, `lastAt`, tokens, cost), its `fix` (the [fix of a bug](bugs.md#fix-block), `null` for a feature, an issue of no kind or a bug with no fix), its `version` (`null` for a feature or an issue of no kind; see [the API of the bugs page](bugs.md#api)), its orchestration row, its milestones (the timeline's reports and needs-spec episodes, a different thing from the git host `milestone`), its friction count and its `allTime` (same shape and meaning as on the list: the whole issue whatever the period, and on a bug the whole history whatever the `version`). The threads plus the orchestration share add up to the issue's tokens on the list. With `version=<k>`, a bug's page of that [version](bugs.md#versions-of-the-page); a bug's page always follows one version, never the period.
