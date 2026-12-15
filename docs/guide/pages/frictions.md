# Frictions

The Frictions page shows where the agents stumbled in the period: tool errors and checks that stopped an agent from finishing. Use it to find what to fix in your tools, permissions or agent instructions, and to hand a report to an agent for a retrospective.

## What you see

A **friction** is one of two things the CLI reads from the session logs:

- a **tool error**: a tool call whose result reports an error, such as a shell command that failed or an edit refused;
- a **stop blocked**: a hook that refused to let the agent end its turn.

Each friction belongs to the thread where it happened, so it takes that thread's role and work item.

From top to bottom:

- The header: `<n> frictions · <r> per 100 API calls`, or `No friction` with the number of API calls.
- The filters: `Kind` (`All`, `Tool errors`, `Stop blocked`) and `Role` (one pill per role, `unassigned` last).
- The report buttons, and `Last report <time>`.
- **Trend**: frictions per 100 API calls over the period.
- **By category**: tool errors by category (see below).
- **By tool**: tool errors by tool, with their main category.
- **Failed commands**: failed shell commands by program, with their exit codes.
- **Repeated failures**: each command that failed 3 times or more in one thread, with its role, issue and session.
- **Stop blocked**: each hook that blocked a stop.
- **By role**: frictions per thread for each role.
- **Issues with the most frictions**.
- **Context peaks**: how large the agents' context grew, and how many threads were compacted (with `All` only).

A tool error falls into the first category that applies: `Permission denied`, `Blocked by a hook`, `Tool misuse` (an edit before a read, a string to replace not found), `Command failed`, or `Other`. Nothing is dropped.

Tables show 10 rows, then `Show more`. A table with no row is left out.

## What you can do

- Choose the period and the project at the top, as on every page (see [Concepts](../concepts.md)).
- Filter by `Kind` and by `Role`. Filters combine.
- Open the frictions of one session or one issue: the `Frictions` link of a [session page](sessions.md) or of an issue page opens this page filtered on it, with a chip you can remove.
- Open a row of `By category`, `By tool`, `Failed commands`, `Repeated failures` or `Stop blocked` to see its 5 latest occurrences. Each shows its role, issue and session, then the command and the end of its output, the tool's input and result, or the hook's message. `Show full output` opens the whole text.
- `Copy friction report` copies a Markdown report of every friction of the selection, for one project. Paste it into an agent to review what went wrong.
- `Copy and mark as reported` copies the same report and records that you handed it over. The next reports of the project then tag each group of frictions `New`, or `Reported on <date> · <n> since`, and list the groups that stopped happening under `Reported before, not seen since`. That tells you whether a fix worked.

The details of a friction (the command, its output, the hook's message) come from the CLI that pushed it. Known secret formats are masked before they leave the developer's machine. A friction pushed without details shows `No details were sent for this friction.`

## How to read the figures

| Figure                         | What it means                                                                                               |
| ------------------------------ | ----------------------------------------------------------------------------------------------------------- |
| Frictions                      | Tool errors and stop blocks in the selection.                                                               |
| Per 100 API calls              | Frictions for every 100 API calls of the same selection. Compare periods with this, not with the raw count. |
| Share (By category)            | The category's part of all tool errors in the table.                                                        |
| Threads                        | Distinct agent threads (a main session or a sub-agent) that hit the friction.                               |
| Exit codes                     | The distinct exit codes of the failed commands, lowest first.                                               |
| Distinct commands              | How many different command texts failed for that program.                                                   |
| Repeated failures              | Commands that failed 3 times or more in the same thread: an agent retrying the same thing.                  |
| Per thread (By role)           | The role's frictions divided by its threads.                                                                |
| Median context peak            | The middle value, over threads, of the largest context one call of the thread sent. Lower is better.        |
| `<k> of <n> threads compacted` | Threads whose conversation was compacted in the period.                                                     |

## See also

- [Sessions](sessions.md): the session page links to its frictions.
- [Features](features.md): the issue page links to its frictions.
- [Stats](stats.md)
- [Concepts](../concepts.md): roles, threads and work items.
