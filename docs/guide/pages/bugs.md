# Bugs

The Bugs page lists the bugs still open and for how long, those being fixed, and those fixed in the period, with whether each fix was proved by a failing test. It shows in the sidebar, after `Features`, when at least one project of the selection uses bug tickets (a bug label set in its factory settings). An issue is a bug when it carries that label today.

## What you see

- **Header.** `<o> open · <f> fixed`, then `<c> closed without a fix` when there are any.
- **Stage strip.** Three groups, `Open`, `Fixing` and `Fixed`, each with its number of bugs and tokens.
- **The list**, in three groups:
  - `Open`: open bugs not being worked on (open, ready, waiting for a spec answer, or blocked), whatever the period, longest open first.
  - `Fixing`: open bugs an agent is working on or that are in review, whatever the period, latest activity first.
  - `Fixed`: bugs merged or closed without a fix in the period, latest first. This group starts folded.
- **Columns.** `Bug` (title and number, a `v2` tag on a reopened bug, a `Failed jobs` badge), `Stage`, `Age` (with a bar comparing it to the other bugs of the group), `Reproduced`, `Serenity` and `Job`.

Each group shows 20 bugs, then `Show more`. When no project of the selection uses bug tickets, the page says so: run `/setup-factory` in a project to add them.

### Reopened bugs

A bug has one **version** per opening: each reopening starts a new attempt. The list shows each bug once, by its latest version: its age, stage, score and tokens all come from that attempt, so a fix that did not hold does not show. See [Concepts](../concepts.md) for versions.

### The page of a bug

Opening a bug leads to its own page, laid out like a [feature's issue page](features.md): header, stage strip, Questions and Pull request blocks, timeline and summary. Two things differ:

- **Fix block**, at the top of the summary: the `Root cause` the fixing agent gave, whether its test was `Reproduced` on the main branch, and the pull request.
- **Versions.** A reopened bug has a bar `‹ Version 2 of 2 ›` to move between its attempts, and a version block with when it started, ended and lasted, its tokens and frictions. The whole page follows the version shown, not the period. The `Fix` button, the questions and the pull request block show only on the latest version.

## What you can do

- **Filter by group** with the strip.
- **Fold or open a group** by pressing its header; your browser remembers it.
- **Fix a bug**: press `Fix` on a ready bug, in the list or on its page, to queue a fix [job](jobs.md). Any team member can do it. Its badge then links to the job (`Queued`, `Fixing`…).
- **Answer, merge or ask for changes** on the bug's page, as on a [feature's page](features.md#what-you-can-do); the answer button reads `Answer and fix`.
- **Step between versions** of a reopened bug with `‹` and `›`.

## How to read the figures

| Figure                    | What it means                                                                                                                                                                                                  |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Open                      | Bugs in `Open` and `Fixing` now, whatever the period.                                                                                                                                                          |
| Fixed                     | Bugs merged in the period.                                                                                                                                                                                     |
| Closed without a fix      | Bugs closed in the period with no merged fix.                                                                                                                                                                  |
| Tokens (strip)            | Tokens spent on the group's bugs in the period, within each bug's latest version, orchestration share included.                                                                                                |
| `Open for <duration>`     | Time since the bug was opened, or reopened for a later version.                                                                                                                                                |
| `Fixed in <duration>`     | Time from that opening to the merge of its fix.                                                                                                                                                                |
| `Closed after <duration>` | Time from that opening to its close without a fix.                                                                                                                                                             |
| `Reproduced`              | `Failed on main`: the fix's test failed on the main branch before the fix, which proves the bug was reproduced. `Passed on main`, `Did not run on main` or `No test`: no such proof. `—`: no fix reviewed yet. |
| `Serenity`                | Review score of the bug's pull request, as on the [Features](features.md) list.                                                                                                                                |
| `v<k>`                    | The bug was reopened; this is its k-th attempt.                                                                                                                                                                |

## See also

- [Features](features.md): the issue page that a bug's page builds on.
- [Stats](stats.md): time to fix, reopened bugs and bugs reported.
- [Overview](overview.md): open bugs in the header and the board's `Bugs` filter.
- [Projects](../admin/projects.md): the projects FactoryDeck reads and their factory settings.
