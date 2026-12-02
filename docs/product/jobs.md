# The Jobs page

What is queued, what each runner is building right now and how the last jobs ended. A **job** is an issue handed to the runners to build; its states, its runs and its routes are described in [Runners and jobs](runners.md#jobs).

## Where it is

`Jobs`, a play-in-a-circle icon, sits in the sidebar after `Roles` and before `Runners` for every account, dev or manager (see [Sidebar](navigation.md#sidebar)). It opens `/jobs`, carrying only `project` like the other sidebar links. Like the [Runners page](runners.md#the-runners-page), it shows its content under the [welcome screen](navigation.md#welcome-screen) too.

## Header

The header reads `Jobs` with the summary `<q> queued · <r> running`, where `<q>` and `<r>` count every queued and running job of the selected projects. The page has no period pills: it shows every job, whatever its age. It follows the [project select](navigation.md#project-select): `All projects` lists the jobs of every project, one project its own, and an unknown project none.

## State pills

Under the header, the pills `All`, `Queued`, `Running` and `Ended` each show how many jobs of the selected projects are in that state (`Ended` counts the finished, failed and cancelled ones). They count every job, beyond the 200 the table lists, and do not depend on the chosen pill.

- The choice is the `state` URL parameter: `queued`, `running` or `ended`; `All` removes it. A link or a reload keeps it, and choosing a project keeps it too.
- An empty `state`, an unknown value or another letter case (`?state=Running`) reads as `All`: `All` is pressed and the page lists every job, and the address is left as it is.

## Queue line

Between the pills and the table, while at least one job of the selected projects is queued, a line reads `<q> queued · oldest waiting <duration>` (`3 queued · oldest waiting 12 min`): how long the oldest queued job has waited, whatever the chosen pill. The line keeps its height when nothing is queued, so the table never moves when it appears or goes.

## The table

The table lists the 200 most recently queued jobs of the selected projects and state, latest first; it scrolls inside its box on a narrow screen. Its columns:

- `Issue`: `<title> (#<n>)` as on the features list, or `#<n>` when the issue's title was not collected. It links to `/jobs/<id>`, the job's page. Under it, in a muted style cut to one line with an ellipsis (the whole text in a tooltip):
  - for a running job, the last action its agent reported, nothing before its first one;
  - for a failed or cancelled job, why it failed or who cancelled it;
  - for a queued or finished job, nothing.
- `Project`: with `All projects` only, the job's project as a project tag.
- `State`: a badge.
  - `Queued` (neutral). When no online runner reports the job's agent, `Waiting for a runner with <agent>` shows under it (`Waiting for a runner with claude-code`).
  - `Running` (info), or `Cancelling…` (warning) while a cancel waits for its runner to stop it.
  - `Finished` (neutral): the agent exited with code 0. It does not mean the issue was built: the job's result and the issue's [stage](outcomes.md#stages) say what happened. No screen reads `Succeeded`.
  - `Failed` (danger), `Cancelled` (neutral).
- `Agent`: the coding agent the job runs, read like the agent tags of the sessions pages (`Claude Code`, `Codex`).
- `Runner`: the name of the runner of its latest run; `—` while it is queued, even when it is queued again after a run, and for a job that never ran. A job run again and then cancelled while still queued shows the runner of its previous run: its latest run is still that one.
- `Started by`: the account that created the job, `—` once that account is deleted. It stays the creator after Run again: who pressed Run again is not recorded.
- `When`:
  - a queued job: `queued <relative time>` (`queued 12 min ago`);
  - a running job: `running for <duration>` since its run started;
  - an ended job: `<relative time> · <duration>`, when it ended and how long its last run lasted (`1 h ago · 1 h 20 min`); a job that ended with no run since it was last queued (cancelled while queued) shows `<relative time>` alone.
  - The tooltip lists the exact times that exist, one per line: `Queued <date, time>`, `Started <date, time>`, `Ended <date, time>` (`Queued 22 Nov, 17:33`).

Durations read `12 s`, `4 min`, `1 h 20 min` (`1 h 05 min`), `2 d 3 h`; relative times `just now`, `12 min ago`, `3 h ago`, `2 d ago`.

When the table holds 200 jobs, a muted line under it reads `Showing the 200 most recently queued jobs.`

## Empty, loading and errors

- With no job in the selected projects (an unknown project included): `No job yet.` and `Open an issue and choose Build, or press Build on a Ready card of the overview.`
- With jobs, but none in the chosen state: `No job in this state.`
- Before the first answer: `Loading…`, with the header's summary line kept at its height and the pills without counts. `Database unreachable. Try again in a moment.` when the database does not answer at first (see [Loading, empty and errors](navigation.md#loading-empty-and-errors)).

## Refresh

The list reloads every 5 seconds while a job of the selected projects is queued or running, whatever pill is chosen, else every `refreshSeconds` (see [Refresh](navigation.md#refresh)). While it reloads, after a pill or a project change too, the rows, the pills and their counts stay on screen until the new answer arrives. A failed reload, or a database that stops answering once rows are shown, keeps the last rows on screen.
