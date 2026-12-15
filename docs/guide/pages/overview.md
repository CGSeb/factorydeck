# Overview

The home page: whether the factory is healthy and moving, which issues wait for a person now, and where every issue stands.

## What you see

- **Header.** The title sums up the period: `12 issues merged for 3.4M tokens`. When a project of the selection uses bug tickets, it names features and bugs apart (`9 features and 3 bugs merged for …`). The summary line adds tokens per merged issue, sessions and open bugs.
- **Board.** Inside the header card, a strip of five stage buttons, `Backlog`, `Ready`, `Working`, `In review` and `Merged`, each with its number of issues. Under it, the first five issues of the chosen stage (`Ready` by default), latest activity first. Each row shows the issue, its sessions and last activity, badges (`Bug`, stage, serenity score, `Waiting on #<n>` when an open issue blocks it, `Failed jobs <n>`), its assignees, and a `Build` or `Fix` button or its running job's badge.
- **Your move.** The issues where the factory waits for a person now as cards. Each card says why and for how long: `Spec question`, `Below threshold (48)`, `Gates failed` or `Blocked`, then the wait (`Spec question · 2 d`).
- **Health.** Two meters, `Merged without a person` and `Right the first time`, with their change against the previous period, then a bar chart of the issues merged per day (or hour, week, month).

## What you can do

- **Choose a stage** in the strip to list its issues. The choice stays when you change the period, project or filters.
- **Filter by kind** with `All`, `Features` and `Bugs`, and **by milestone** with the milestone select. Both narrow the board only; the header, `Your move` and `Health` stay whole.
- **Open all issues of a stage** with the `All <n> …` link under the five rows: it opens the [Features](features.md) list on that stage.
- **Build or fix an issue**: press `Build` on a ready feature, or `Fix` on a ready bug, to queue a [job](jobs.md). Any team member, dev or manager, can do it, even with no runner online. A waiting issue can be queued too: its job is held until its blockers are merged or closed, so dependent issues build in order. The button then becomes the job's badge (`Queued`, `Building`, `Fixing`…).
- **See what blocks an issue**: press its `Waiting on #<n>` badge to list its open blockers, each with its own button or job badge.
- **Act on a waiting issue** from `Your move`: `Answer` opens the issue page on its spec questions; `Review` opens it on its pull request, where you can merge or ask for changes. A `Blocked` issue resumes when you remove its blocked label on the git host.
- **See where the tokens went**: press the token amount in the title for the period's tokens split by role and per day.
- The `Failed jobs <n>` badge opens the [Jobs](jobs.md) page; `Stats` in the Health panel opens [Stats](stats.md).

## How to read the figures

| Figure                      | What it means                                                                                                                     |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| Issues merged               | Issues whose merge happened in the period, whether or not an agent worked on them in it.                                          |
| Tokens                      | All tokens used in the period, on every issue and outside any issue.                                                              |
| Tokens per merged issue     | The median tokens a merged issue used over its whole life. Left out below 5 merged issues with agent work.                        |
| Open bugs                   | Bugs open now, whatever the period, as the [Bugs](bugs.md) page counts them.                                                      |
| Stage counts                | Issues in each stage: every issue open now, plus the issues merged or worked on in the period. `Ready` matches the sidebar badge. |
| `Your move · <n>`           | Every issue waiting for a person now, not only the cards shown.                                                                   |
| Wait on a card              | Time since the oldest stop of the issue that is still open.                                                                       |
| `Merged without a person`   | Share of the merged issues the factory merged on its own.                                                                         |
| `Right the first time`      | Share of the merged issues whose first review already allowed the merge.                                                          |
| `Merged per <unit>`         | Issues merged in each day (or hour, week, month) of the period.                                                                   |
| `serenity <score>` on a row | Review score of the issue's pull request; `below threshold` when too low to merge on its own.                                     |

## See also

- [Concepts](../concepts.md): stages, stops, the period and the project select.
- [Features](features.md) and [Bugs](bugs.md): the full lists and the issue page.
- [Stats](stats.md): every figure, with its trend.
- [Jobs](jobs.md): what happens after `Build` or `Fix`.
- [Notifications](../admin/notifications.md): post waiting issues to your team's channel.
