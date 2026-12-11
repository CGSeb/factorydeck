# Stats

`/stats` tells whether the factory delivers on its own, delivers good work the first time, and how fast and cheaply it delivers, and whether that improves. Three panels, `Autonomy`, `Quality` and `Flow and cost`, and a fourth, `Bugs`, when the factory has bug tickets, each load and fail on their own. With `All projects`, every factory project counts together; `unassigned` work has no issue and does not count.

The header `Stats` says `<n> issues merged · <m> without a person` (`No issue merged` with none).

## Views

In the header card, a navigation named `Stats views` holds three options, a [sliding switch](interface.md#components): `Delivery`, this page at `/stats`, then `Skills`, the [skills list](skills.md#skills-view) at `/stats/skills`, then `Jobs`, the [job runs](#jobs) at `/stats/jobs`. The view on screen has the thumb of the switch and `aria-current="page"`. Each keeps the `period` and `project` of the URL, cleaned as session links clean them (an invalid period and an empty `project` are dropped, `period` first), and drops every other parameter, `kind` included. Changing view keeps the title, the summary line, the period switch and the views themselves in place, and the focus on the view just activated: until the new view has loaded, the summary line keeps the text of the previous one. Changing view is not a reload: the other view shows its own first load, and no [reload line](interface.md#reload-line-and-veil). The switch never wraps; when it does not fit it scrolls sideways inside its own box. In the sidebar, `Stats` is the current link on every view and on a skill page.

## Kind filter

When at least one factory project of the selection has a [bug label](outcomes.md#kinds), even with no bug in the period, the header shows the [kind filter of `/features`](features.md#kind-filter) under its title: `All` (the default), `Features <n>` and `Bugs <n>`, where `<n>` is the number of issues of that [kind](outcomes.md#kinds) merged in the period. The `kind` parameter and its matching rules are those of `/features`: another spelling, an empty or unknown value means `All`, and a `kind` in the URL while the filter is absent is ignored. The kind is kept when the period or the project changes. Until the page knows whether the selection has bug tickets, the header keeps the filter's row empty at its height, so the panels never move when the filter appears; the row closes when no project has a bug label. With a `kind` in the URL, the panels wait for that answer before they load.

With `Features` or `Bugs` selected, only the merged issues of that kind count: the header, and every figure, chart, list and strip of `Autonomy`, `Quality` and `Flow and cost`, their change lines included (against the previous period for the same kind). `Waiting for a person` counts the stops of issues of that kind, and its `<k> still waiting` too. In `Where the tokens went`, `Tokens on dropped work` and `Tokens on rework` become shares of the period's tokens spent on issues of that kind (n = their API calls). A shared orchestration call is split between its issues as on [`/features`](features.md), in tokens and in calls, so the tokens and calls of `Features` and `Bugs` plus `No work item` add up to those of `All`, but for issues of unknown kind. Each kind's `n` is a whole number of calls: the split call shares are rounded by largest remainder, so the whole calls still add up exactly, and `No work item` is left out, since those tokens have no issue and no kind. The tokens of an issue whose kind is unknown (not collected) count only under `All`. The trend charts keep the cut of `All`, so every chart of the page shares its buckets. While the figures reload, the filter stays with its last counts.

## Common rules

- **Merged issue** and **merge time**: as in [Outcomes](outcomes.md#help-from-a-person). An issue counts in a period, or a bucket, when its merge time falls inside it, in the browser's time zone.
- **Sample size**: each figure shows `n = <count> <noun>` under its value. Below 5 items (`MIN_SAMPLE`), a figure, histogram, list or strip never shows a value computed on that sample: it says `Not enough data`.
- **Change line**: against the [previous period](navigation.md#period) (`vs yesterday`, `vs previous 7 days`, `vs previous 30 days`; none for `All time`). A share changes in whole points (`▲ 12 pts`), an amount in whole percent of the previous value (`▼ 18%`), both computed on unrounded values; a change that rounds to 0 reads `No change`. It is in the success tone when it goes the better way, the danger tone otherwise; the text alone tells the direction. There is no change line when the previous value is missing, its sample is below 5, or, for an amount, it is 0.
- **Median**: the middle value, or the mean of the two middle ones. **p90**: nearest rank, the value at position `ceil(90 × n / 100)`.
- **Help**: each figure has an information button `About <label>` that shows its one-line definition (the texts below).

### Trend cut

Every trend chart of `/stats` and `/frictions` is cut by the period: `Today` by hour (00:00 to 23:00; 23 or 25 buckets on a daylight saving day), `Last 7 days` and `Last 30 days` by day, `All time` by week (Monday to Sunday) from the week of the earliest merged issue, or by month past 26 weeks, or by year past 36 months. The current bucket is last and labelled `this hour`, `today`, `this week`, `this month` or `this year`; others read `14:00`, `Nov 16` (a day, or a week's Monday), `Nov 2026` or `2026`. Titles name the unit (`by day`, `per week`). `All time` with no merged issue shows the 12 weeks ending this week.

A bucket with `n` from 1 to 4 draws its bar at 40% opacity and its tooltip adds `small sample`; a bucket with `n` = 0 draws a stub. Every chart has a hidden table of its buckets for screen readers.

## Autonomy

| Figure                    | Definition                                                                                                                                      | n              | Better |
| ------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- | -------------- | ------ |
| `Merged without a person` | Share of the issues merged in the period that the factory merged on its own: no spec question, no refused serenity report, no person merging.   | merged issues  | higher |
| `Spec questions`          | Share of the merged issues whose agents stopped to ask a spec question (the needs-spec label) before the merge.                                 | merged issues  | lower  |
| `Waiting for a person`    | Median time the factory waited once it stopped, on a refused serenity report or a spec question, until the next report, the merge or the close. | answered stops | lower  |

`Waiting for a person` counts the [stops](outcomes.md#stops) answered in the period (by their end), and adds `<k> still waiting` for the open issues with an open stop now.

- `Merged without a person, by <unit>`: the share per bucket, tooltip `75% · 3 of 4`.
- `Why a person stepped in`: each merged issue of the period at `Merged after a person` or `Merged by a person` in exactly one row, the first that applies: `1–5 pts`, `6–15 pts` or `16+ pts below threshold` (by its latest refusing report before the merge with a score below its threshold), `Gates failed` (a refusing report before the merge), `Spec question` (a needs-spec episode before the merge), else `Auto-merge off`. With none: `No person had to step in.` Under it, `<x> review rounds on average before a stop`: the mean rounds of those refusing reports that have rounds.

## Quality

| Figure                 | Definition                                                                                                                               | n                                     | Better |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------- | ------ |
| `Right the first time` | Share of the merged issues whose first serenity report already allowed the merge: score at or above the threshold and every gate passed. | merged issues with a report           | higher |
| `Review rounds`        | Mean number of review rounds in the serenity report that decided each merge (one decimal).                                               | merged issues whose report has rounds | lower  |
| `Score gain`           | Mean change of the serenity score between an issue's first report and its last one before the merge (`+12 pts`).                         | merged issues reviewed twice or more  | higher |

- The **first report** of an issue is its earliest report among every request that closes it, whatever the request's state (ties: the one stored first). `auto-merge off` does not make it fail.
- **Score gain** of an issue: among the reports at or before its merge time, the latest score minus the earliest; left out with fewer than two. Its change counts points.
- `Right the first time, by <unit>`: tooltip `60% · 3 of 5`.
- `First serenity score`: a histogram of the first report of each merged issue of the period, in bins of 5 (100 falls in `95–100`), marking those below their own threshold.

## Flow and cost

- `Merged per <unit>`: the number of issues merged per bucket (`4 issues`).

| Figure                    | Definition                                                                                                  | n                             | Better |
| ------------------------- | ----------------------------------------------------------------------------------------------------------- | ----------------------------- | ------ |
| `Lead time`               | Median time from an issue's creation to its merge, including the time it waited before any agent started.   | merged issues                 | lower  |
| `Cycle time`              | Median time from the first agent call on an issue to its merge: how long the agents took once they started. | merged issues with agent work | lower  |
| `Tokens per merged issue` | Median tokens a merged issue used over its whole life, its share of the orchestration included.             | merged issues with agent work | lower  |

- A negative time counts as 0. The first call is the earliest of any thread on the issue, whatever its period; an orchestration share does not start it. A merged issue's tokens are its `All time` tokens, counted once, in the period of its merge.
- Two strips, `Lead time` and `Tokens per merged issue`, show one dot per merged issue (`#<n> <title>`), with the median and p90 marked, each dot linking to its issue page with the period. Dots closer than one 28 px column stack in that column, 4 at most, then a `+<k>` pill.

**Where the tokens went**, over the period's calls by their own time, whatever their issue (n = API calls):

| Figure                   | Definition                                                                                                                            | Better |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| `Tokens on dropped work` | Share of the period's tokens spent on issues that were closed without a merge (current stage, orchestration included).                | lower  |
| `No work item`           | Share of the period's tokens spent in threads tied to no issue.                                                                       | lower  |
| `Tokens on rework`       | Share of the period's tokens spent on an issue after its first refused serenity report: the cost of fixing work the review sent back. | lower  |

Rework counts the calls at or after the issue's first refusing report, whatever its stage; orchestration shares are not rework. A call can count in both dropped work and rework.

## Bugs

Shown when at least one factory project of the selection has a bug label and the kind filter is `All` or `Bugs`. A **merged bug** is an issue of kind `bug` whose merge time falls in the period, as every merged issue of `/stats`.

| Figure                   | Definition                                                                                             | n             | Better |
| ------------------------ | ------------------------------------------------------------------------------------------------------ | ------------- | ------ |
| `Time to fix`            | Median time from a bug's creation to its merge, including the time it waited before any agent started. | merged bugs   | lower  |
| `Bugs in delivered work` | Share of the issues merged in the period that are bugs.                                                | merged issues | lower  |
| `Reopened bugs`          | Share of the bugs merged in the period that were reopened at least once.                               | merged bugs   | lower  |
| `Bugs reported`          | Number of times a bug was opened in the period: each creation and each reopening counts.               | (none)        | lower  |

- `Time to fix` is the `Lead time` of bugs: with `Bugs` selected, both show the same value. A negative time counts as 0.
- `Bugs in delivered work` counts every merged issue of the period, features and bugs, even with `Bugs` selected: it is the one figure the filter does not narrow.
- A bug counts as **reopened** when the collection recorded it as reopened (timeline events on GitHub, state events on GitLab), whenever that happened: before its merge, or after a merge then fixed again. A bug merged twice counts once, at its latest merge.
- A strip `Time to fix`, like the `Lead time` strip: one dot per merged bug (`#<n> <title>`), median and p90 marked, each dot linking to the bug's issue page with the period, with the same stacking rule.
- `Bugs in delivered work, by <unit>`: the share per bucket, cut as every trend of `/stats`, tooltip `25% · 1 of 4`.
- An **opening** is the start of a [version](outcomes.md#versions-of-a-bug) of a bug: its creation (version 1) or a reopening (each later version), at the time of that creation or reopening, in the browser's time zone. A bug created and reopened in the same period counts 2 openings. The event rules of versions apply: a reopen event while a version is ongoing counts nothing, and two events at the same second are read close first, then reopen, so that reopen counts. Every opening counts, whatever happened after it (open, fixed, closed without a fix, reopened again). Bugs are issues of kind `bug` by their current labels; an issue deleted on the git host, or no longer collected, counts none, and one whose state events were not collected counts only its creation.
- `Bugs reported` counts the openings of the period. It always shows its value, even below 5 and at 0 (a count, not a figure computed on a sample), and under it `<c> created · <r> reopened` in place of the `n = …` line. Its change line is that of an amount (`▲ 50%`), against the openings of the previous period; none for `All time`, and none when the previous period had 0 openings. With the kind filter at `All` or `Bugs`, it gives the same value.
- The four figures of the panel sit on one row when the panel is at least 960 px wide, two by two from 680 px to 960 px, and in one column below; the other panels keep their rows of three.
- `Bugs reported and fixed, by <unit>`: in each bucket, two bars side by side on one count scale shared by every bucket, `Reported` (the openings in the bucket) then `Fixed` (the bugs merged in the bucket, as the merged bugs above), under a legend naming both. Tooltip `3 reported · 2 fixed`; a series at 0 draws a stub, and there is no small-sample opacity. Its hidden table has one row per bucket: the label, `Reported`, `Fixed`. With `All time`, the openings before the first bucket count in that first bucket, so the `Reported` bars add up to the figure.

## Jobs

`/stats/jobs` tells whether the jobs run well: how their runs end, how long they take and wait, how many tokens they use, why they fail, whether they deliver their issues, how often they must be run again, what each runner does, and whether that improves. It has the header of `/stats` (the title, the `Stats views` pills with `Jobs` current and the period pills at the same place), follows the period and the project select, and has no kind filter: a `kind` in its URL is ignored. Only factory projects count, also under `All projects`. The header says `<n> runs ended · <f> failed` (`1 run ended`, `· 0 failed` with none failed, `No run ended` with no run), where `<f>` counts the failed, idle and lost runs.

A **run** is one attempt of a [job](jobs.md) by a runner. It counts in the period, or in a bucket, when it **ended** there, in the browser's time zone. Its outcome is `succeeded`, `failed`, `cancelled`, `idle` or `lost`; a `lost` run whose job had a cancel requested counts as `cancelled` everywhere on this page. A run still running has no end and counts in no figure or bucket by its end; it counts in `Time in queue`, which reads the start. Under `Finished`, a run is `succeeded`; it never reads `Succeeded`. A run is **failed** when its outcome is `failed`, `idle` or `lost`.

| Figure            | Definition                                                                                                      | n                                                 | Better |
| ----------------- | --------------------------------------------------------------------------------------------------------------- | ------------------------------------------------- | ------ |
| `Finished runs`   | Share of the runs ended in the period whose agent finished its work.                                            | runs that were not cancelled                      | higher |
| `Run duration`    | Median time from a run's start to its end, with the p90 (`p90 1 h 02 min`).                                     | runs that were not lost                           | lower  |
| `Time in queue`   | Median time a run waited from its job being queued to a runner starting it, with the p90 (`p90 9 min`).         | runs started in the period that have a queue time | lower  |
| `Tokens per run`  | Median tokens of a run's agent session, sub-agents included, with the period's total (`26.4M tokens in total`). | runs ended in the period whose session is stored  | lower  |
| `Delivered jobs`  | Share of the build and fix jobs ended in the period whose issue was merged after they started.                  | build and fix jobs that ran                       | higher |
| `Done in one run` | Share of the finished jobs that needed a single run.                                                            | jobs whose latest run succeeded                   | higher |

- `Finished runs` is the share of `succeeded` runs among the runs that were not cancelled. `Run duration` counts every run that was not `lost`, cancelled ones included; a negative duration counts as 0. Both follow the [common rules](#common-rules): below 5 runs they say `Not enough data`, and their change line compares with the previous period.
- `Time in queue` counts a run in the period when it **started** there, running runs included, and reads the time between the moment its job was queued for that run and the moment a runner started it, the time its job was [held](runners.md#claiming-a-job) waiting on other issues included; a negative time counts as 0. A run with no recorded queue time (one from before it was recorded) is left out of `n`, never counted as 0. Its change line compares the medians. It follows the common rules: below 5 runs it says `Not enough data`.
- `Tokens per run` counts a run when it ended in the period and the session its runner reported is stored in FactoryDeck. Tokens are counted as everywhere else (input, cache writes, cache reads and output of the session and of its sub-agents, read when the page loads); a stored session with none counts as 0. A run with no session, or whose session is not stored, is left out of `n`. A session shared by several runs (a job run again that resumed it) counts once in the total, for the run that ended last (the highest id on a tie); the other runs count as without data, and when that run ended outside the period the session does not count in it. The total shows under the median as `<total> tokens in total` once the figure has 5 runs. Its change line compares the medians.
- A **job** counts once, in the period of its latest end (its `finishedAt`); the jobs the system cancelled count when they had a run, and a job with no run counts in neither figure. `Delivered jobs` counts the `build` and `fix` jobs ended in the period after at least one run; one is **delivered** when a pull request closing its issue was merged at or after the start of the job's first run, the issue being merged as on the [outcomes page](outcomes.md). A job whose issue is not collected counts as not delivered. `Done in one run` counts the jobs of every kind ended in the period whose latest run is `succeeded`, and the share with exactly one run. Both follow the [common rules](#common-rules) (sample size in jobs, `Not enough data` below 5, change line, help button) and the unit `n = 12 jobs`.
- `Runs by <unit>`: for each bucket of the [trend cut](#trend-cut), by the end of the runs, the runs `Finished`, `Failed` (idle and lost included) and `Cancelled`, stacked in that order from the bottom on one count scale shared by every bucket, under a legend naming the three. Tooltip `3 finished · 1 failed · 0 cancelled`; an empty bucket draws a stub, and there is no small-sample opacity. Its hidden table has one row per bucket: the label, then the three counts. With `All time`, the first bucket is the week of the earliest ended run of the selection.
- `Why runs fail`: the cause of each failed run of the period, with its count and its share of the failed runs, largest first; equal counts follow the order below; a cause with no run is not listed. Below 5 failed runs it reads `Not enough data`. The cause of a run is the first that applies:

| Cause            | A run is of this cause when                                                                                                        |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `Repository`     | its failure text starts with `Could not update`                                                                                    |
| `Test stack`     | its failure text starts with `Could not start the test stack` or `This runner has no Docker`                                       |
| `Agent`          | its failure text starts with `Could not start <name>: `, or with `<name> exited with code <n>` or `<name> was stopped by <signal>` |
| `Runner version` | its failure text starts with `This runner cannot run` or `No adapter for`                                                          |
| `No output`      | its outcome is `idle`                                                                                                              |
| `Runner stopped` | its failure text is exactly `The runner was stopped`                                                                               |
| `Runner lost`    | its outcome is `lost`                                                                                                              |
| `Not recorded`   | its failure has no text, or an empty one                                                                                           |
| `Other`          | none of the above                                                                                                                  |

The outcome decides first (`idle`, `lost`); a `failed` run is read from its own failure text, kept when its job is run again, in the order `Not recorded`, `Repository`, `Test stack`, `Runner stopped`, `Runner version`, `Agent`, `Other`. No agent is named in the code. Equal counts are listed in the order of the table above. A failure text of blanks only counts as empty.

- `By kind`: a table of the job kinds (`build`, `fix`, `answer`, `changes`, in that order) that have a run in the period, with the columns `Kind`, `Runs` (every run ended), `Finished` (as `Finished runs`), `Median duration` (as `Run duration`), `Median wait` (as `Time in queue`) and `Median tokens` (as `Tokens per run`). It covers the runs ended in the period, its wait column included. A row with fewer than 5 runs shows its count and `Not enough data` in its `Finished` and `Median duration` cells. `Median wait` and `Median tokens` each count the runs of the kind that carry their data: a cell with fewer than 5 of them reads `Not enough data`, and one with none reads `—`.
- `Runners`: under `By kind`, a table of every runner name with a run ended in the period, with the columns `Runner`, `Runs`, `Busy time`, `Failed` and `Peak at once`, most runs first, then by name without letter case. It lists every name and scrolls inside its panel on a narrow screen. Runners whose names differ only by letter case are one row, shown with the spelling of their most recent run; a removed runner keeps the name its runs recorded. `Runs` counts the runs ended in the period; `Busy time` adds their durations (as `Run duration`: a lost run adds nothing), written as the other durations (`5 h 10 min`); `Failed` is the whole-percent share of the failed, idle and lost runs (a lost run of a job with a cancel requested is not failed), and reads `Not enough data` below 5 runs; `Peak at once` is the most of those runs under way at the same moment, a run ending when another starts not overlapping it. `Runs`, `Busy time` and `Peak at once` always show. A note under the table says that runners sharing a name count together. Names are plain text.
- The help text of `Time in queue` reads « Median time a run waited from its job being queued to a runner starting it, with the p90. », that of `Tokens per run` « Median tokens of a run's agent session, sub-agents included, with the period's total. »
- With no run ended in the period, the page says `No run ended in this period.`
- Changing the period or the project keeps the last figures on screen until the new ones have loaded.

## API

`GET /api/stats/autonomy`, `/api/stats/quality` and `/api/stats/flow`, each with `period`, `tz` and `project`, return the counts behind each figure for the period and its previous one (none for `all`), and the trend as `unit` and `buckets`. A missing or unknown `period` or `tz` answers 400. With `kind=feature` or `kind=bug`, they count only the issues of that kind, as the kind filter does; another value answers 400, and without it their answers are unchanged.

`GET /api/stats/autonomy` also returns, in `current` and in `previous` when it is there, how the merged issues of the window got merged, next to `merged` and `mergedWithoutPerson`: `mergedAfterPerson` (stage `Merged after a person`) and `mergedByPerson` (stage `Merged by a person`), the stage being the one `/features` shows at the time of the request. Whole numbers, `0` when none. `mergedWithoutPerson` is the stage `Merged`, so `mergedWithoutPerson + mergedAfterPerson + mergedByPerson = merged`, and `mergedAfterPerson + mergedByPerson` equals `reasons.total`. With `kind`, the four counts cover only that kind, so the counts of `kind=feature` plus those of `kind=bug` equal those without `kind`. `buckets` keep `merged` and `mergedWithoutPerson` only.

`GET /api/stats/bugs`, with `period`, `tz` and `project`, returns the counts behind the four `Bugs` figures for the period and its previous one (none for `all`): `merged`, `bugs`, `reopened`, the sorted `fixMs` and `openings` (`{ "created": <n>, "reopened": <n> }`); the strip's bugs (`project`, `number`, `title`, `fixMs`); the trends as `unit` and `buckets` (`merged`, `bugs`, and `opened`, the openings in that bucket); `bugTickets`, `true` when a factory project of the selection has a bug label; and `kinds` (`{ "feature": <n>, "bug": <n> }`), the issues of each kind merged in the period, for the filter.

`GET /api/stats/jobs`, with `period`, `tz` and `project`, checked as the other routes (a missing or unknown `period` or `tz` answers 400), returns the runs ended in the period and in the previous one (none for `all`) as `current` and `previous`, each `{ succeeded, failed, cancelled, durationsMs }` (`failed` includes idle and lost runs; `durationsMs` is sorted and leaves out the lost runs); `causes`, each `{ cause, count }` of the failed runs of the period, largest first; `kinds`, each `{ kind, counts }` with `counts` shaped as `current`, for the kinds that have a run; `queueTime` `{ value, p90, n }`, the median and p90 in milliseconds of the wait of the runs started in the period (`null` with none) and their count, and `tokensPerRun` `{ value, total, n }`, the median and total tokens of the runs ended in the period and their count, each with a `previous` of the same shape (none for `all`); each `kinds` row also carries `medianWaitMs` and `medianTokens` (`null` with none) with `waitRuns` and `tokenRuns`, the runs of the kind that carry them; and the trend as `unit` and `buckets` (`finished`, `failed`, `cancelled`). It also returns, for the period and the previous one, `delivered` (`{ current, previous }`, each `{ jobs, merged }`) and `oneRun` (each `{ jobs, single }`), and, for the period only, `runners`, each `{ name, runs, busyMs, failed, peak }`, in the order of the table.

`GET /api/stats/waiting`, with an optional `project` and an optional `kind` (`feature` or `bug`, another value answers 400), returns the open issues waiting for a person now, whatever the period, as the [overview](overview.md#needs-a-person) lists them: each with its `kind` (`feature` or `bug`, see [Kinds](outcomes.md#kinds)), its reasons, the start of its oldest open stop and, only when its reasons hold `below-threshold`, the `score` (an integer) of the report that makes that reason.
