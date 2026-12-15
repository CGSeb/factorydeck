# Features

The Features page lists the factory's issues, with what each cost and where it stands. Each issue has a page that tells how it got there, where you answer the agent's questions or merge its pull request. Bugs have their own [Bugs](bugs.md) page.

## What you see

### The list

- **Header.** `<n> issues · <m> merged, <k> without a person · <t> tokens per merged issue`.
- **Stage strip.** The five stages, each with its issues and tokens.
- **Issues table**, grouped by stage: `In review`, `Working`, `Ready`, `Backlog`, `Merged`, then `Closed` (closed without merge) and `Unknown` (not found on the git host, or not collected yet). Each group band shows its tokens.
- **Columns.** `Issue` (with the `Waiting on #<n>` and `Failed jobs` badges, assignees, and `No session yet`), `Split by role`, `Rounds`, `Serenity`, `Last activity` and `Job`.
- **Total.** `No work item` and `Total` lines.

The list holds every issue open now, plus the issues merged, closed or worked on in the period.

### The issue page

- **Header.** The title, linked to the git host; the stage; a `Build` button or the running job's link; activity dates and sessions in the period.
- **Stage strip.** The five stages, with the dates the issue spent in each (`4 – 5 Dec`, `since 5 Dec`).
- **Questions**, when the issue is at stage `Needs spec`: the agent's questions and a box to answer.
- **Pull request**, when an open pull or merge request closes the issue: its title, its checks as they are now, any conflict, and the `Merge` and `Ask for changes` buttons.
- **Timeline**, titled `Where it stands` or `How it got merged`: the agents' steps in order (builder, reviewer, builder…), each with its threads linked to their [sessions](sessions.md) and its tokens; between them, the serenity reports (`Serenity 82/100 (threshold 70) · merge allowed`) and spec questions.
- **Summary.** Three tiles, `Tokens`, `Serenity` and `Rounds`; the tokens split by role; then assignees, pull request, checks, labels, `Blocked by`, `Jobs`, reworked and `Frictions`.

## What you can do

- **Filter by stage** with the strip, and **by milestone** with the `Milestone` select. Your browser remembers the milestone.
- **Sort** with `Sort by`: `Last activity` (default), `Tokens`, `Sessions`, `Review rounds`, `Serenity` or `Issue number`.
- **Fold or open a group** by pressing its header. `Merged` and `Closed` start folded.
- **Build an issue**: press `Build` on a ready issue, in the list or on its page, to queue a [job](jobs.md). A waiting issue's job starts once its blockers are merged or closed.
- **Answer spec questions**: write your answer and press `Answer and build`. FactoryDeck posts it on the issue, signed with your name, moves the issue back to ready and queues a job that writes the answer into the spec and builds it. On a [Linear or Jira](../admin/trackers.md) project, this happens on the ticket.
- **Merge a pull request**: press `Merge`, then confirm. The project's merge method is used and the branch deleted. It is disabled while checks fail or run, on a draft or conflict, or while a job works on the issue.
- **Ask for changes**: write what should change and press `Send`. FactoryDeck posts it on the pull request and queues a job that addresses it, then merges or hands it back as a build does.
- **Read a review**: `Details` on a serenity report shows the reviewer's whole comment.
- Follow a blocker, job or [friction](frictions.md) from the summary.

Any team member, dev or manager, can do all of this. The stage changes on screen at the next collection.

## How to read the figures

| Figure                   | What it means                                                                                             |
| ------------------------ | --------------------------------------------------------------------------------------------------------- |
| Merged                   | Issues merged in the period that agents worked on in the period.                                          |
| Without a person         | Of those, how many the factory merged on its own.                                                         |
| Tokens per merged issue  | The tokens of those merged issues, orchestration included, divided by their number.                       |
| Tokens (strip and bands) | Tokens spent on the group's issues in the period, orchestration share included.                           |
| `Split by role`          | The issue's tokens in the period, by agent role, orchestration last.                                      |
| `Serenity`               | Score of the report that counts; `below threshold` when it is under the score needed to merge on its own. |
| `Last activity`          | Time of the issue's latest agent call, whatever the period.                                               |
| `No work item`           | Tokens and sessions of the period that belong to no issue.                                                |
| `Total`                  | The listed issues plus `No work item`.                                                                    |
| `Reworked`               | `Yes` when more than one pull request closes the issue, or it was reopened.                               |

[Concepts](../concepts.md) explains stages, serenity reports, roles and orchestration.

## See also

- [Overview](overview.md): the board and `Your move`.
- [Bugs](bugs.md): the same list and page for bugs.
- [Jobs](jobs.md): the jobs these actions queue.
- [Sessions](sessions.md) and [Frictions](frictions.md).
