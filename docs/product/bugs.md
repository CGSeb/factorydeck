# Bugs

The list of bugs, `/bugs`: the bugs still open and for how long, those being fixed, and those fixed in the period, with whether each fix's test failed on the main branch before the fix. A bug is an issue of kind `bug` ([Kinds](outcomes.md#kinds)), by its current labels. Everything here comes from the [git host collection](data.md#git-host) and the session logs, and refreshes with them.

The page has the `Bugs` link of the [sidebar](navigation.md#sidebar), right after `Features`, when at least one project of the selection has a bug label. `/features` keeps listing bugs with its kind filter ([Features](features.md)): `/bugs` adds a view.

## Header

`Bugs`, then `<o> open · <f> fixed`, where `<o>` counts the bugs of `Open` and `Fixing` and `<f>` the merged bugs of `Fixed`, then ` · <c> closed without a fix` when `<c>`, the bugs `Closed without merge` of `Fixed`, is not 0. The period pills sit on the right; the project comes from the project select. While the page loads, and when no project of the selection uses bug tickets, the summary line stays empty, so the header keeps its place.

## Groups

The bugs of the selection in three groups, in this order, each under a header row with its count; an empty group is left out.

- `Open`: every open bug at stage `Open`, `Ready`, `Needs spec` or `Blocked`, whatever the period, longest open first, from the start of its current [version](#versions).
- `Fixing`: every open bug at stage `Working` or `In review`, whatever the period, by latest activity in the period first (as the `Last activity` sort of the features list); bugs without activity in the period come last.
- `Fixed`: the bugs at a merged [stage](outcomes.md#stages) whose [merge time](outcomes.md#help-from-a-person) falls in the period, and the bugs `Closed without merge` whose close time falls in it, latest merge or close first.

Ties go to the highest number. Each open group shows 20 rows, then `Show more` adds 20 more. A group keeps the rows `Show more` revealed when it is folded and opened again, and when a stage is selected and cleared; after a change of the period or of the project, each group shows its first 20 rows again once the new list arrives; until then the list on screen keeps its rows.

Groups fold as every [grouped list](navigation.md#grouped-lists) does. `Fixed` starts folded: its header row shows with its full count, without its rows; `Open` and `Fixing` start open. Pressing a group's header row (a button with a chevron) opens or folds it, and the browser remembers that choice for this page under `factorydeck.bugs.groups`, through a reload and a change of period or project. The group of the selected stage always shows its rows, and its header row is a plain label while it is selected; its remembered choice comes back when the stage is cleared.

### Stage filter

Above the table, a strip of the three groups, `Open`, `Fixing` and `Fixed`, each with the marker of its header row (`Open` as `Ready`, `Fixing` as `Working`, `Fixed` as `Merged` on the [features list](features.md#stage-filter)), its number of bugs and its tokens: the sum of the `Tokens` of its bugs, with their cost, unknown only when every bug of the group has an unknown cost. The counts and tokens are those of the groups for the period and the project, whatever stage is selected, and a group with no bug shows `0`. Selecting a group shows only that group, open, and sets `stage` to `open`, `fixing` or `fixed`; selecting it again removes it. Values match exactly: another spelling, an empty or unknown value means none; repeated, the first counts. Choosing a stage filters the list already loaded: nothing reloads.

The stage is kept when the period or the project changes; the sidebar links, the row links and the back link of the page of a bug do not carry it. The strip shows with the table and with the empty states below, except the one about bug tickets. While the list reloads, the strip keeps its last counts and the groups their rows.

Open bugs show whatever the period, because the question is how long they have been waiting; fixed and closed bugs show by the time they ended, in the period.

## Versions

A bug has one [version](outcomes.md#versions-of-a-bug) per opening: each reopening starts a new attempt. The list places, counts and shows each bug by its **current version** only, the latest: its stage, its group, its `Age`, its `Reproduced`, its `Serenity` and its `Tokens` all come from that version, and a bug shows once, never twice. A bug fixed in version 1 inside the period and reopened since leaves `Fixed` and shows by its version 2 in `Open` or `Fixing`, by the stage of its labels (`Open` with none). A bug reopened with no new request yet shows `—` in `Reproduced` and `Serenity`, and `0` tokens until a call falls in the version: nothing of the fix that did not hold shows.

A bug in version 2 or more shows a muted `v<k>` tag right after `<title> (#<n>)`, whose accessible name is `Version <k>`; a bug in version 1 shows none.

## Columns

- `Bug`: `<title> (#<n>)` as on the features list, then the `v<k>` tag from version 2, linked to the [page of the bug](#page-of-a-bug) with the period. A bug with a [failed job](overview.md#failed-jobs) and no queued or running job then shows the [`Failed jobs` badge](overview.md#failed-jobs) after them, outside the link, in every group and at every stage.
- `Project`, only with `All projects`.
- `Stage`: its stage badge.
- `Age`, from the start of the current version (the creation for version 1, the reopening after): in `Open` and `Fixing`, `Open for <duration>`, from that start to now; in `Fixed`, `Fixed in <duration>`, from that start to its merge, or `Closed after <duration>`, from that start to its close, for `Closed without merge`. Durations as in the [conventions](navigation.md#figures-and-formats).
- `Reproduced`, from the [fix](outcomes.md#fix-of-a-bug): `Failed on main` in the success tone; `Passed on main`, `Did not run on main` or `No test` in the warning tone; `—` with no fix or no value. `Failed on main` is the only success value, because only a test that failed on main proves the bug was reproduced.
- `Serenity`: the score of the report that counts, as on the features list.
- `Tokens`: the bug's tokens, orchestration share included as on the features list, of the calls that fall both in the period and in its current version (from its start to now, after its close too, as on `/features`); `0` with no such call. The orchestration share is split among the issues of the calls inside that same time span.
- `Job`: as on the [features list](features.md#issues-table): a `Fix` button on a bug at stage `Ready` with no queued or running job (assistive technology reads `Fix bug #<n>`), or, for a bug with a queued or running job, the job's link to `/jobs/<id>` (`Queued`, `Fixing`, `Cancelling…`…), read `<link> job of issue #<n>`; nothing otherwise, and no button for a person who may not queue jobs. Pressing `Fix` queues the job as on the [board](overview.md#build-from-the-board) and reloads the list once.

## Empty states

- With no stage selected and no bug in any group: `No open bug, and no bug fixed in this period.`, under the strip, which shows `0` for each group.
- With a stage selected and no bug in it: `No bug in this stage.`, under the strip.
- With no project of the selection using bug tickets: `No project here uses bug tickets. Run /setup-factory in a project to add them.`, and no strip or table.

## Page of a bug

`/bugs/<n>?project=<slug>` is the [issue page](features.md#issue-page) of a bug: the same layout, header, [stage strip](features.md#stage-strip), blocks, timeline and summary, with the same rules, the period pills and the `period` parameter, except that everything on it follows one [version](#versions-of-the-page) of the bug, never the period. The `Bugs` link of the sidebar is highlighted on it.

- The back link is `← <project name> bugs`, to `/bugs` with the bug's project and the period (`← Bugs` on first load, until the data arrives).
- In the header card, the version bar comes first, then the stage strip: the strip follows the version shown, its current group that version's stage and its dates that version's stage periods. The summary shows the Fix block and the version block first, above the tiles.
- Choosing another project opens `/bugs` with that project and the period.
- A ready bug that would be buildable but for its kind shows a `Fix` button after its stage badge, even when it is [waiting](overview.md#waiting-on-an-issue) on an issue (then with the `Starts once #<n> is merged or closed` tooltip, and its job [held](runners.md#claiming-a-job) until its blockers are merged or closed), and a bug with a queued or running job shows its job's link there, as described in [Build from the issue page](features.md#build-from-the-issue-page). Both act on the issue now, so they show only on the latest version (no `version` parameter); a page of an older version shows neither.
- A bug at stage `Needs spec` shows the [Questions block](features.md#answer-spec-questions), with `Answer and fix` and `… and fix the bug.`, only on its latest version; a page of an older version shows no block, even when that version's stage was `Needs spec`.
- An open bug whose collected data shows an open closing pull or merge request shows the [Pull request block](features.md#merge-or-ask-for-changes), with `Merge` and `Ask for changes`, only on its latest version; a page of an older version shows no block.

Every link to a bug's issue page goes to `/bugs/<n>`, at its latest version (no `version` parameter): the rows of `/bugs`, the cards of the overview board, the rows of `/features`, the `Needs a person` rows, and the work item links of the session list and of the session page (the session's and each sub-agent's). Any other link to an issue page opens `/features/<n>`, which moves a bug to its page.

### Versions of the page

The page shows one [version](outcomes.md#versions-of-a-bug) of the bug at a time, the latest when it opens.

- A bug with 2 or more versions has a version bar in the header card, under the title row and above the stage strip: `‹`, `Version <k> of <n>`, `›`. `‹` (`Previous version`) goes to the older version and `›` (`Next version`) to the newer one; `‹` is disabled at version 1 and `›` at the latest. Both are buttons that work with the keyboard, and keep the focus when they become disabled. A bug with one version has no bar.
- The address keeps the version as `version=<k>`, replaced without a history entry on each step: the browser's back button leaves the page. The latest version leaves the parameter out. A `version` that is not a whole number from 1 to `<n>` shows the latest version and removes the parameter. The project, the period and the back link stay as they are when the version changes, and a period change keeps the version.
- Everything under the bar follows the version shown: the [Fix block](#fix-block), from the report that counts in that version; the summary (its tokens, split by role and orchestration share, serenity, review rounds, pull request, checks, reworked and `Frictions`), from the version's own requests and from the calls and frictions from its start up to the next reopen, excluded, or up to now for the latest version; and the timeline, with the threads and needs-spec episodes of that same span and the reports of the version's own requests (a request merged after the close that ended the version keeps its report there). `Reworked` is `Yes` only when the version has more than one request of its own: the reopen that starts a version is not rework. The header's stage and `<first> → <last> · <s> sessions` follow it too; a version with no call, when the bug has sessions in another version, shows `No activity in this version · <k> sessions, last on <date>` in their place, `<k>` and the date taken from the bug's whole history. `No session yet` looks at that whole history too: a bug that never had a session shows it on every version, and its timeline shows `No session yet.` then the version's milestones (`Reopened`, reports, needs-spec episodes). Nothing of another version is summed in. The `Labels` line shows the bug's labels today, whatever the version: the collection keeps no past labels. The `Ignored labels` line of a [Linear ticket](features.md#issue-page), likewise, shows the labels ignored today on every version. The `Assignees` line, likewise, shows the bug's assignees today on every version, and the `Blocked by` line the bug's own blockers as last collected, whatever the version. The `Jobs` line lists only the [jobs](jobs.md) queued during the version shown (a job belongs to the version during which it was last queued, from its start, included, up to the next reopen, excluded), and shows `None` for a version with none; the page still reloads every 5 s while the bug has a queued or running job, whatever version is shown. The `/bugs` rows and `Needs a person` show no assignees.
- A call, a friction or a needs-spec episode between a version's close and the next reopen counts in the version that close ended, and one after the close of a closed bug in its latest version, as on `/bugs`: no call, friction or needs-spec episode of the bug from its creation on is left out of every version. Three differences with the bug at `All time` on `/features` remain: a call before the bug's creation falls in no version; the orchestration share is split inside each version's time span, so the versions' tokens with that share can differ from the whole history's; and a thread with calls on both sides of a reopen is listed in each of those versions, with the calls of each.
- The period does not cut a version: the page shows the whole version whatever the period, and the period only goes to the back link to `/bugs`. The `Frictions` link opens `/frictions` for the bug at `All time`, since that page has no versions: it lists the frictions of every version.
- A bug with 2 or more versions shows, under the `Fix` block, `Version <k>` with `Started` (`Opened <date and time>` for version 1, `Reopened <date and time>` after), `Ended` (`Reopened <date and time>` for an earlier version, the reopen that ended it; `Closed <date and time>` for a closed latest version; `Ongoing` otherwise) and `Duration`, from that start to that end, or to now while it is ongoing.
- The timeline of a version from 2 starts with a `Reopened` milestone, in the warning tone, with the time of its reopening. Each report line with a stored text has its `Details` button and dialog, as on a feature's page ([Serenity report details](features.md#serenity-report-details)). A version with no thread and no milestone shows `No activity in this version.` The timeline's milestones (reports, needs-spec episodes, reopenings) are a different thing from the bug's [milestone on the git host](data.md#collection).
- While another version loads, the header and the bar stay in place and the bar already shows the version asked; the rest keeps the last version on screen until the next one arrives.

### Fix block

At the top of the summary, `Fix`, from the [fix](outcomes.md#fix-of-a-bug) of the report that counts in the version shown, as in the `Reproduced` column at the latest version:

- `Root cause`: its sentence, or `Not given` when the report has none;
- `Reproduced`: its value with its tone, as in the `Reproduced` column above, or `—`;
- `Pull request`: `#<n>` linked to the request of that report.

A version with no fix shows `No fix reviewed yet.` in place of the three lines. A report of another version, an earlier report of the same request, or a report of another request never shows here; they stay as milestones on the timeline.

### Redirects

The kind at the time the page loads picks the page:

- `/features/<n>?…` of a bug replaces its address with `/bugs/<n>?…`, and `/bugs/<n>?…` of a feature with `/features/<n>?…`, keeping every parameter, except that a feature's page then removes `version`, which it ignores. Replacing adds no history entry: the browser's back button skips it.
- An issue of no kind (not found, or its project not collected) stays on the address asked. On `/bugs/<n>` it shows `Issue not found.` with `← Bugs` to `/bugs` with the project; on `/features/<n>` it shows the issue page, or `Issue not found.` with `← Features` when FactoryDeck knows nothing of it.
- An issue relabelled on the git host moves to the other address at its next load after the collection.

## API

`GET /api/bugs?project=<slug>&period=<period>&tz=<tz>` answers `bugTickets` (`true` when a project of the selection has a bug label), `groups` with `open`, `fixing` and `fixed`, and `counts` (`open`, `fixed`, `closed`, the figures of the header). Each bug has its `number`, `project`, `projectName`, `title`, `url`, `stage`, `createdAt` (the issue's creation), `version` (`{ "number": <k>, "count": <k>, "startedAt": <ISO time> }`: `number` is the current version, `count` the number of versions, equal here, and `startedAt` the start of the current version), `mergedAt` (merged bugs of `Fixed`) and `closedAt` (`Closed without merge`), otherwise `null`. `stage`, `mergedAt`, `closedAt`, `fix`, `score`, `threshold`, `lastAt` and the tokens follow the current version. `fix` (`{ "rootCause": <string|null>, "reproduced": "failed-on-main" | "passed-on-main" | "did-not-run-on-main" | "no-test" | null, "request": { "number": <n>, "url": <string> } }`, where `request` is the request of the report that counts, or `null` with no report); `score` and `threshold` (`null` with no report); `lastAt`, its latest call in the period and the current version; `tokens`, `tokenCounts` with the four kinds, and `costUsd`; and `job`, with the same shape and rules as on [`GET /api/features`](features.md#api): the bug's queued or running job at the time of the request with its `kind`, whatever the period and the group, or `null`; and `failedJobs`, with the same meaning as on [`GET /api/features`](features.md#api): the number of the bug's jobs whose stored state is `failed`, whatever the period, the group and its `job`. Invalid parameters answer `400`. There is no `GET /api/bugs/<n>`: a bug's page reads [`GET /api/features/<n>`](features.md#api).

`GET /api/features/<n>?project=<slug>&period=<period>&tz=<tz>&version=<k>` gives one version of a bug: its summary, timeline (`threads`, `sessions`, `roles`, `orchestration`, and `detail` with the version's `requests`, `outcome` and `milestones`, the timeline's), `fix` and `jobs` (the [jobs of the issue](features.md#api) queued during that version, `[]` with none), and the bug's current git host `milestone` whatever the version, with the same shape as above, from that version only, its `stagePeriods` (the [stage periods](outcomes.md#stage-periods) of that version: from its start, up to the start of the next version, excluded, compared with that version's stage), and `version` as in `/api/bugs` with `endedAt` (its close, or `null` while it is ongoing) and `reopenedAt` (the start of the next version, or `null` for the latest). Without `version`, the latest version. An issue FactoryDeck does not know answers `404` `not-found`, with or without `version`. A `version` that is not a whole number from 1 to the bug's count, or any `version` on a known issue that is not a bug, answers `400` with `{ "status": "invalid-version", "error": <string>, "refreshSeconds": <s> }`. A feature has `version: null`.
