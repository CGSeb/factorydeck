# Stats

The Stats page tells whether the factory delivers on its own, delivers good work the first time, how fast and how cheaply, and whether that improves.

## What you see

- **Header.** `<n> issues merged · <m> without a person`, then a bar `How the <n> merges happened` split into `Without a person`, `After a person` and `By a person`.
- **Views.** A switch between `Delivery` (this page), `Skills` (see [Skills](skills.md)) and `Jobs`.
- **Delivery view.** Four panels: `Autonomy`, `Quality`, `Flow and cost`, and `Bugs` when a project of the selection uses bug tickets. Each figure shows its value, `n = <count>` (the sample it is computed on), and a change line against the previous period (`▲ 6 pts vs previous 7 days`), coloured by whether it goes the better way. Below 5 items a figure says `Not enough data`. Each panel has a trend chart, cut by hour, day, week, month or year depending on the period; pale bars mark buckets with fewer than 5 items.
- **Jobs view.** Six figures on job runs, a `Runs by <unit>` chart, `Why runs fail`, a `By kind` table and a `Runners` table.

## What you can do

- **Filter by kind** with `All`, `Features` and `Bugs` (Delivery view only, when a project uses bug tickets). Every figure then counts only that kind, except `Bugs in delivered work`.
- **Read a definition**: each figure has an `About <label>` button with its one-line definition.
- **Open an issue** from a dot of the `Lead time`, `Tokens per merged issue` or `Time to fix` strips.

## How to read the figures

A **merged issue** counts in the period when its merge happened in it. See [Concepts](../concepts.md) for stages, serenity reports and stops.

### Autonomy

| Figure                    | What it means                                                                                                                                                           |
| ------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Merged without a person` | Share of merged issues the factory merged on its own: no spec question, no refused review, no person merging. Higher is better.                                         |
| `Spec questions`          | Share of merged issues whose agents stopped to ask a spec question. Lower is better.                                                                                    |
| `Waiting for a person`    | Median time the factory waited after a refused review or a spec question, until the next review, the merge or the close. `still waiting` counts the issues waiting now. |
| `Why a person stepped in` | Each issue merged after or by a person, under its first reason: points below threshold, gates failed, spec question, or auto-merge off.                                 |

### Quality

| Figure                 | What it means                                                                                                  |
| ---------------------- | -------------------------------------------------------------------------------------------------------------- |
| `Right the first time` | Share of merged issues whose first serenity report already allowed the merge. Higher is better.                |
| `Review rounds`        | Mean review rounds in the report that decided each merge. Lower is better.                                     |
| `Score gain`           | Mean change of the serenity score between an issue's first and last report before the merge. Higher is better. |
| `First serenity score` | How first scores spread, in bins of 5, marking those below their threshold.                                    |

### Flow and cost

| Figure                    | What it means                                                                                              |
| ------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `Merged per <unit>`       | Issues merged in each bucket of the period.                                                                |
| `Lead time`               | Median time from an issue's creation to its merge, including the time before any agent started.            |
| `Cycle time`              | Median time from the first agent call on an issue to its merge.                                            |
| `Tokens per merged issue` | Median tokens a merged issue used over its whole life, its orchestration share included.                   |
| `Tokens on dropped work`  | Share of the period's tokens spent on issues closed without a merge.                                       |
| `No work item`            | Share of the period's tokens spent outside any issue.                                                      |
| `Tokens on rework`        | Share of the period's tokens spent on an issue after its first refused review: the cost of work sent back. |

For all of these, lower is better. The `Lead time` and `Tokens per merged issue` strips show one dot per merged issue, with the median and the p90 (the value 90 % of issues stay under) marked.

### Bugs

| Figure                    | What it means                                                                                              |
| ------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `Time to fix`             | Median time from a bug's creation to its merge: the lead time of bugs.                                     |
| `Bugs in delivered work`  | Share of merged issues that are bugs. It ignores the kind filter.                                          |
| `Reopened bugs`           | Share of merged bugs that were reopened at least once.                                                     |
| `Bugs reported`           | Times a bug was opened in the period: each creation and each reopening counts. Always shown, even below 5. |
| `Bugs reported and fixed` | Per bucket, the bugs opened next to the bugs merged.                                                       |

For all of these, lower is better.

### Jobs

A **run** is one attempt of a [job](jobs.md) by a runner. It counts in the period it ended in. A run is **failed** when it failed, produced no output (idle) or lost its runner.

| Figure            | What it means                                                                                                                                         |
| ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Finished runs`   | Share of runs, cancelled ones left out, whose agent finished its work. Higher is better.                                                              |
| `Run duration`    | Median time from a run's start to its end, with the p90.                                                                                              |
| `Time in queue`   | Median time a run waited from being queued to a runner starting it, held time included, with the p90.                                                 |
| `Tokens per run`  | Median tokens of a run's agent session, sub-agents included, with the period's total.                                                                 |
| `Delivered jobs`  | Share of ended build and fix jobs whose issue was merged after they started. Higher is better.                                                        |
| `Done in one run` | Share of finished jobs that needed a single run. Higher is better.                                                                                    |
| `Runs by <unit>`  | Runs finished, failed and cancelled in each bucket.                                                                                                   |
| `Why runs fail`   | Failed runs by cause: `Repository`, `Test stack`, `Agent`, `Runner version`, `No output`, `Runner stopped`, `Runner lost`, `Not recorded` or `Other`. |
| `By kind`         | Runs, finished share, median duration, wait and tokens for each job kind: build, fix, answer, changes.                                                |
| `Runners`         | For each runner name: runs, busy time, share of failed runs, and the most runs it had under way at once.                                              |

## See also

- [Overview](overview.md): the Health panel repeats two of these figures.
- [Skills](skills.md): the `Skills` view.
- [Jobs](jobs.md) and [Runners](runners.md): the jobs and runners behind the Jobs view.
- [Frictions](frictions.md): what slowed the agents down.
