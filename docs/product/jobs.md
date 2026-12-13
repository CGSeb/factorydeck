# The Jobs page

What is queued, what each runner is building right now and how the last jobs ended. A **job** is an issue handed to the runners to build; its states, its runs and its routes are described in [Runners and jobs](runners.md#jobs). A job that fails posts a message to the project's webhooks subscribed to `job-failed` (see [Notifications](notifications.md#job-failed)).

## Where jobs come from

A job is queued by pressing `Build` on a buildable issue, or `Fix` on a ready bug, even one [waiting](overview.md#waiting-on-an-issue) on other issues, whose job then waits in the queue, [held](runners.md#claiming-a-job), until none of them is open or unknown any more: on its [issue page](features.md#build-from-the-issue-page) (a bug's at its latest version), on its row in the `Ready` group of the [overview board](overview.md#build-from-the-board), or in the `Job` column of its row of [`/features`](features.md#issues-table) or [`/bugs`](bugs.md#columns). A bug's job is a `fix`, any other a `build`. An issue with a queued or running job shows, on its page, its row of the overview and its rows of `/features` and `/bugs`, a link to its job: `Queued`, `Cancelling…`, `Paused` while its run is [paused on a usage limit](#paused-jobs), or while it runs, by the job's `kind`, `Building` (`build`), `Fixing` (`fix`), `Answering` (`answer`) or `Revising` (`changes`). The board, `/features` and the issue page read it from the `job` field of [the features API](features.md#api), `/bugs` from that of [the bugs API](bugs.md#api); once the job ends, they show no badge of it and the issue can be built or fixed again.

A project whose [automation](projects.md#the-automation-section) is on also gets jobs queued on its own, by the [automatic dispatch](#the-automatic-dispatch).

## The automatic dispatch

The server queues ready features and ready bugs on its own for every project with `Build ready features automatically` (`auto_build`) or `Fix ready bugs automatically` (`auto_fix`) on. It dispatches right after each git host collection run, whether it succeeded or failed, and every 60 seconds from the server's start. It reads only what the last collection stored and calls no git host.

- **Projects it skips**: a project whose last collection failed (its line in the [warning banner](navigation.md#banners)), one never collected successfully (a new remote not read yet), and one without a git host token, even when issues of an earlier collection are stored (the no-token banner says why). Its dispatch resumes after its next successful collection, with a token.
- **Candidates**: the project's issues that are open, collected, at stage `Ready`, waiting on no open or unknown blocker and without a queued or running job (the [Build and Fix buttons](features.md#build-from-the-issue-page) also show on a waiting issue; the dispatch does not queue one ahead of time): its features when `auto_build` is on, its bugs when `auto_fix` is on, whatever their milestone, the tickets of a [Linear or Jira tracker](trackers.md#a-projects-issue-tracker) included.
- **Milestone**: with a milestone set, a feature is a candidate only when the title of its stored milestone equals it exactly (letter case and spaces kept), whether that milestone is open or closed; several milestones with that title all match. A feature with no milestone, or whose milestone was not collected, is not a candidate then. A milestone no longer collected gives no feature; bugs are still dispatched.
- **Not again**: an issue is skipped when one of its jobs (of any kind, queued automatically or by a person) ended strictly after the issue last entered `Ready` (the last time its ready label was added, or its creation when no addition is stored); a job that ended at that exact time does not skip it. A job cancelled by the system, such as one cancelled because `The project's remote changed`, does not count. So an issue whose job ended without moving it is not queued again in a loop: it comes back once its ready label is added again after that job ended. Label times come from the git host's clock, end times from the server's.
- **Limit**: the project's automatic jobs that are queued or running stay at most `Jobs at once` (`max_running`), or the factory's `parallel_workers` when it is empty, else 3. Jobs a person queued never count, held or not. An automatic job that becomes [held](runners.md#claiming-a-job) (a blocker link collected after it was queued) keeps counting until it is released or cancelled. When the automatic jobs already reach the limit (it was lowered, or an automatic job was run again), nothing is queued and nothing is cancelled.
- **Order**: features and bugs form one list, sorted by priority, then by title in plain character-code order (`Beta` before `alpha`), then by [reference](data.md#what-is-stored) (numbers first, then keys such as `ENG-9` before `ENG-12`); the first ones are taken up to the limit and queued one after the other, so that the higher priority gets the lower job id and is claimed first. An issue's priority is the position, in the project's [`Priority labels`](projects.md#the-automation-section) (`priority_labels`), of the first of them its labels hold as the last collection stored them, compared without letter case (`toLowerCase()` on both sides, no Unicode normalisation); an issue with none of them comes after every issue with one, and with an empty list the order is by title alone. A label renamed or deleted on the git host simply stops matching, with no warning. Jobs already queued keep their place: an issue with a higher priority that becomes ready while the limit is reached is queued at the next dispatch that has room, before any lower one. The priority orders the automatic dispatch only: a person's `Build`, `Fix` or `Run again`, and the order runners claim queued jobs in, are unchanged.

Each one becomes a job like a person's `Build` or `Fix` (`build` for a feature, `fix` for a bug, on the project's agent, runner labels, model and effort), marked automatic and with no creator. It is queued even when no online runner can take it: it then waits in the queue and counts in the limit. A person can cancel it or run it again; run again, it stays automatic. A person's `Build` or `Fix` still works on an automated project.

Each project's dispatch runs in one transaction that first locks the project, so two dispatches never go over the limit together, and only one dispatch runs at a time in the server: a minute that comes while one runs is skipped, and the end of a collection run that comes while one runs starts one more dispatch right after it. A dispatch that fails, for example while the database is unreachable, writes nothing and is tried again a minute later. An issue is never queued twice: an issue a person queued meanwhile is skipped. A project removed during its dispatch gets no job.

## Where it is

`Jobs`, a play-in-a-circle icon, sits in the sidebar after `Sessions` and before `Runners` for every account, dev or manager (see [Sidebar](navigation.md#sidebar)). It opens `/jobs`, carrying only `project` like the other sidebar links, and a badge with the number of running jobs (see [Sidebar](navigation.md#sidebar)). Like the [Runners page](runners.md#the-runners-page), it shows its content under the [welcome screen](navigation.md#welcome-screen) too.

## Header

The header reads `Jobs` with the summary `<q> queued · <r> running`, where `<q>` and `<r>` count every queued and running job of the selected projects. The page has no period pills: it shows every job, whatever its age. The header is one card holding the title, the summary, the [state strip](#state-strip) and the [queue line](#queue-line), in that order. It follows the [project select](navigation.md#project-select): `All projects` lists the jobs of every project, one project its own, and an unknown project none.

## State strip

Inside the header card, under the summary, the [group strip](navigation.md#grouped-lists) shows `Queued`, `Running` and `Ended`, in three equal columns at every width, each filled with the colour of its [group](#the-groups)'s marker and with how many jobs of the selected projects are in that state (`Ended` counts the finished, failed and cancelled ones). It has no token line. The counts are every job, beyond the 200 ended ones the table lists, and do not depend on the selected state. Beside the `Ended` count, a line in the cell's text colour reads `<a> finished · <b> failed · <c> cancelled` (`3 finished · 0 failed · 1 cancelled`), from `counts.succeeded`, `counts.failed` and `counts.cancelled` of [`GET /api/jobs`](runners.md#get-apijobs): all three parts always show, `0` included. It follows the project select like the other counts, and does not change with the selected state. The strip shows from the first paint, with a placeholder shape in place of each count and the breakdown hidden until the first answer (and while the database does not answer at first), and with zeros when there is no job yet.

- Selecting a state shows only its group, open, and sets the `state` URL parameter: `queued`, `running` or `ended`. Selecting it again removes it, and every group shows again. A link or a reload keeps it, and choosing a project keeps it too.
- The [`Failed jobs` badge](overview.md#failed-jobs) of an issue on the overview, `/features` and `/bugs` links to `/jobs?project=<slug>&state=ended`: the jobs of the issue's project, on the `Ended` group.
- An empty `state`, an unknown value or another letter case (`?state=Running`) selects none: the page lists every group, and the address is left as it is. When `state` is repeated, its first value counts.

## Queue line

Inside the header card, under the strip, while at least one job of the selected projects is queued, a line reads `<q> queued · oldest waiting <duration>` (`3 queued · oldest waiting 12 min`) after an amber dot: how long the oldest queued job has waited, whatever the selected state, a [held](runners.md#claiming-a-job) job included, since it was queued. Beside it, in a muted style and always shown, the hint `Click a state to see only its jobs.` The line keeps its height when nothing is queued, so nothing below it moves when the queue line appears or goes.

## The groups

One card lists every queued and running job of the selected projects and the 200 most recently ended ones, in groups in this order. Each group starts with a heading that is its fold button: a chevron, its marker (a dot), its name and its count; a group with no job is left out. `Running` shows its jobs as cards, above the tables; `Queued` and `Ended` each show as a table of their own, named `Queued` and `Ended`, with their own row of column headings and the same column widths:

- `Running` (the blue marker of the `Working` stage): the running jobs, `Cancelling…` and `Paused` ones included, as cards, by the start of their latest run, latest first.
- `Queued` (the amber marker of the `In review` stage): the queued jobs, by queue time, oldest first.
- `Ended` (a muted dot): the finished, failed and cancelled jobs, by end time, latest first.

Ties go to the highest job id. Each header's count is every job of the selected projects in that state, as on the strip: the `Ended` header counts every ended job, beyond the 200 listed.

On the right of the `Ended` heading, after its fold button, the heading repeats the muted breakdown of the [strip](#state-strip) (`31 finished · 4 failed · 2 cancelled`).

The groups fold and open under the [shared rule](navigation.md#grouped-lists): `Ended` starts folded, even when it is the only group, and `Running` and `Queued` start open. Pressing a heading folds or opens its group (cards or table, header row included), and the choice is remembered in the browser under `factorydeck.jobs.groups`. With a state selected, only its group shows, open, with a plain heading.

### Running cards

Each running job is a card, in a grid that fits as many cards of at least 340 px as the width allows. A card shows:

- the job's title as one link to `/jobs/<id>` (see `Issue` below), with the state badge on its right (`Running` (info), `Cancelling…` (danger) or `Paused` (warning), without a dot);
- when its agent reported an action, a blue line `Last action <action>` (cut to one line, the whole text in a tooltip) with a dot that pulses slowly (`fd-pulse`, every 2 s; still under reduced motion) while the job runs, and does not pulse while it is `Cancelling…` or `Paused`. A paused job adds `Resumes <d Mon, HH:MM>` at the right of that line, a running job with no action yet has no such line;
- a footer line: with `All projects` only, the project tag, then `<agent> · <runner> · <started by>` (the runner left out while it is unknown), and `running for <duration>` in bold at the right, with the same tooltip as the `When` column.

### Queued and Ended tables

Its columns:

- `Issue`: what the job does, then `<title> (#<n>)` as on the features list, or `#<n>` when the issue's title was not collected: `Build <title> (#<n>)` for a `build` job, `Fix <title> (#<n>)` for `fix`, `Answer and fix <title> (#<n>)` for `answer` when the job's [`issueKind`](runners.md#the-routes) is `bug` and `Answer and build <title> (#<n>)` otherwise, `Changes on #<p> for <title> (#<n>)` for `changes`, where `<p>` is the job's `pullRequest` (`Build #<n>`, `Changes on #<p> for #<n>`… without a title). The whole text is one link to `/jobs/<id>`, [the job's page](#the-job-page), and wraps when long. Under it, in a muted style cut to one line with an ellipsis (the whole text in a tooltip):
  - for a failed or cancelled job, why it failed or who cancelled it;
  - for a queued or finished job, nothing.

  With `All projects` only, the job's project then shows on its own line, as a small plain tag (no colour square).

- `State`: a badge.
  - `Queued` (warning). When no online runner can take the job, a line shows under it from its [`waitingFor`](runners.md#a-job): `Waiting for a runner with <agent>` when no online runner reports the job's agent (`Waiting for a runner with claude-code`), else `Waiting for a runner with the labels <a>, <b>`, the labels the closest runner lacks joined by `, ` (`Waiting for a runner with the labels gpu, linux`). When `waitingFor.project` is true (no online runner that reports the agent is [allowed](runners.md#allowed-projects) the job's project), the line reads `Waiting for a runner that takes <project name>`, chosen before the labels sentence. When `waitingFor.tracker` is `"linear"` (the job's project has a Linear [tracker connection](trackers.md) and no online runner that reports the agent and is allowed the project has a Linear API key), the line reads `Waiting for a runner with a Linear API key`, in place of the labels sentence; when it is `"jira"` (a Jira connection, and no such runner has both `JIRA_EMAIL` and `JIRA_API_TOKEN`), it reads `Waiting for a runner with a Jira API token`. When the job is [held](runners.md#claiming-a-job) (a non-empty `waitingOnReferences`), the line reads `Waiting on #<n>`, or `Waiting on #<n> +<k>` (a key reference as it is, `Waiting on ENG-123`), with the same issues as the board's `Waiting on` badge, not a link, and assistive technology reads it like the badge (`Waiting on issue 12 and 1 more`); it takes the place of the runner line, which shows again once the job is no longer held.
  - A running job is a [card](#running-cards), not a row: `Running` (info), `Cancelling…` (danger) while a cancel waits for its runner to stop it, or `Paused` (warning) while its run is [paused on a usage limit](#paused-jobs), with the line `Resumes <d Mon, HH:MM>` on its card (`Resumes 9 Dec, 21:10`).
  - `Finished` (success): the agent exited with code 0. It does not mean the issue was built: the job's result and the issue's [stage](outcomes.md#stages) say what happened. No screen reads `Succeeded`.
  - `Failed` (danger), `Cancelled` (danger).
- `Agent`: the coding agent the job runs, as plain text (`Claude Code`, `Codex`).
- `Runner`: the name of the runner of its latest run; `—` while it is queued, even when it is queued again after a run, and for a job that never ran. A job run again and then cancelled while still queued shows the runner of its previous run: its latest run is still that one.
- `Started by`: the account that created the job, `—` once that account is deleted. It stays the creator after Run again: who pressed Run again is not recorded. A job the [automatic dispatch](#the-automatic-dispatch) queued reads `Automatic`, as plain text, run again or not.
- `When`:
  - a queued job: `queued <relative time>` (`queued 12 min ago`);
  - an ended job: `<relative time> · <duration>`, when it ended and how long its last run lasted (`1 h ago · 1 h 20 min`); a job that ended with no run since it was last queued (cancelled while queued) shows `<relative time>` alone.
  - The tooltip lists the exact times that exist, one per line: `Queued <date, time>`, `Started <date, time>`, `Ended <date, time>` (`Queued 22 Nov, 17:33`).

`running for <duration>`, since its run started, is what a running job's card shows in place of this column.

The job link of a running job on the features list, the bugs list, the board and the issue page (`Building`, `Fixing`, `Answering`, `Revising`) has the same pulsing dot; `Queued`, `Cancelling…` and `Paused` have none.

Durations read `12 s`, `4 min`, `1 h 20 min` (`1 h 05 min`), `2 d 3 h`; relative times `just now`, `12 min ago`, `3 h ago`, `2 d ago`.

When the `Ended` group holds 200 jobs and is open, a muted line under the groups reads `Showing the 200 most recently ended jobs.`

## Empty, loading and errors

The texts below show inside the `Jobs` card.

- With no job in the selected projects (an unknown project included): `No job yet.` and `Open an issue and choose Build, or press Build on a Ready row of the overview.`
- With jobs, but none in the chosen state: `No job in this state.`
- Before the first answer: placeholder shapes, with a shape in the header's summary line, the strip without counts (the queue line row shows its hint), and, in the groups card, a heading with two cards and a heading with two rows. `Database unreachable. Try again in a moment.` when the database does not answer at first (see [Loading, empty and errors](navigation.md#loading-empty-and-errors)).

## Refresh

The list reloads every 5 seconds while a job of the selected projects is queued or running, whatever state is selected, else every `refreshSeconds` (see [Refresh](navigation.md#refresh)). While it reloads, after a state or a project change too, the groups, their rows and the strip's counts stay on screen until the new answer arrives; folding a group moves nothing above it. A failed reload, or a database that stops answering once rows are shown, keeps the last rows on screen.

## The job page

`/jobs/<id>` follows one job live: what its agent does, how it ended, and the buttons to cancel it or run it again. It reads only what the [job routes](runners.md#the-routes) give, and never shows anything of a run another job owns.

### Header

The header card holds the title, the line under it, the buttons, the [paused](#paused-jobs) or waiting line, `Life of the job` and the [figures](#details); the `Output` block is a card of its own under it, and the back link sits above both. The header card scrolls with the page: it does not stay in view like the header of a list page.

- The back link `← Jobs` opens `/jobs` with the [project select](navigation.md#project-select). Choosing a project on the job page opens `/jobs` with that project.
- The title reads what the job does, as in the `Issue` column of the [groups](#the-groups): `Build <title> (#<n>)`, `Fix <title> (#<n>)`, `Answer and fix <title> (#<n>)` or `Answer and build <title> (#<n>)`, `Changes on #<p> for <title> (#<n>)`, with `#<n>` in place of `<title> (#<n>)` when the issue's title was not collected. Only `<title>` (or `#<n>` when the title was not collected) links, to the issue's page, `/features/<n>?project=<slug>` (a bug's page opens from there); the words before it, `#<p>` included, and the muted `(#<n>)` after it are plain text. The title is 30 px, in bold. `issueKind` is read at each request, so a relabel on the git host changes the `answer` wording at the next collection.
- Under it: the state badge, as on the [groups](#the-groups) (`Queued`, `Running`, `Paused`, `Cancelling…`, `Finished`, `Failed`, `Cancelled`), then `<agent> · <model> · <effort> · <project name> · started by <name> · <time>` (`Claude Code · opus · medium · Demo · started by Ana · 12 min ago`). `<agent>` reads like the agent tags (`Claude Code`, `Codex`); `<model>` and `<effort>` are the job's [`model` and `effort`](runners.md#jobs), what the job asked for even when an older runner ran it with the agent's default, and an empty one is left out of the line (`Claude Code · Demo · …` with neither); `started by` names the account that created the job, `started by —` once that account is deleted, and stays the creator after Run again. A job the [automatic dispatch](#the-automatic-dispatch) queued reads `<agent> · <model> · <effort> · <project name> · started automatically · <time>`. `<time>` is when the job was created, as relative activity (`just now`, `12 min ago`, `Today, 14:05`, then a date), with the exact date and time in a tooltip. The line is 14 px and muted, the badge apart.
- `Finished` means the agent exited with code 0, not that the issue was built: the job's result and the issue's [stage](outcomes.md#stages) say what happened.

### Paused jobs

A running job is paused when its runner [paused its latest run](runners.md#pausing-a-run) on a usage limit of its agent: its state is `running`, no cancel was asked and its [`pausedUntil`](runners.md#a-job) is set. FactoryDeck reads it from the job APIs and from the `job` field of the features and bugs APIs; it stores nothing more.

- Its badge reads `Paused` (warning) in place of `Running` on the [groups](#the-groups) and the job page, with when it resumes, in the browser's time zone: `Resumes 9 Dec, 21:10` under the badge on the table, `Paused on a usage limit. Resumes 9 Dec, 21:10.` inside the header card, above `Life of the job` and the [figures](#details), on its page. Its muted line in the `Issue` column keeps its last action.
- It stays a running job: in the `Running` group at the same place, in the `Running` count of the strip, the header summary and the [sidebar badge](navigation.md#sidebar).
- On its issue page, its row of the overview and its rows of `/features` and `/bugs`, the job link reads `Paused` (warning) in place of `Building`, `Fixing`, `Answering` or `Revising`, and still opens the job; in the `Jobs` list of its [issue page](features.md#issue-page), its line reads `Paused` (warning) in place of `Running`.
- A job with a cancel asked reads `Cancelling…` everywhere, paused or not, with no resume time.
- A resume time that has passed while `pausedUntil` is still set shows as it is: the badge stays `Paused` until the server clears it. Once the run resumes or ends, the next refresh shows the usual state.

### Cancel and Run again

Beside the title, on the right of the header card, for every account:

- `Cancel` (outlined in red), for a queued or running job whose cancel was not asked yet. It asks, in a red card inside the header card under the title (not a window over the page, so the rest of the page stays usable), `Cancel this job?`, `A running agent is stopped. Its branch and pull request stay as they are.`, with `Keep it` and `Cancel job`; the card is an alert dialog, `Cancel` is hidden while it shows, the focus moves to `Keep it`, `Esc` or `Keep it` closes it and puts the focus back on `Cancel`. While the request runs, `Cancel job` reads `Cancelling…` and is disabled. A running job then shows `Cancelling…` until its runner stops it; a queued one is `Cancelled` at once. A [paused](#paused-jobs) job is cancelled the same way, with the same card.
- `Run again`, for an ended job. While the request runs it reads `Queuing…` and is disabled.

The card closes on any answer, and stays open if the job ends meanwhile (confirming then reads `This job has already ended`). On success the page shows the job of the answer at once, and reloads it 5 seconds later. A refusal shows the server's message under the buttons, with `Open its job` to the other job when Run again finds the issue already has one; `Database unreachable. Try again in a moment.` when the database does not answer, `Could not reach the server` when the server does not; the page then reloads the job at once. A message stays until the next action.

### Life of the job

Above the figures, `Life of the job` shows three solid segments side by side (one under the other under 480 px wide), for the run of the selected [tab](#output). A segment that has happened is coloured, the one that has not is grey with muted text, and the last one that happened has a light bar along its bottom edge and is the current step.

- `Queued` (amber): when the job was last queued for the latest run (or a job with no run), when that run was queued for an earlier run, then `waited <d>` once a run started, read like `Waited` below (`12 Mar, 14:05 · waited 2 min`).
- `Running` (blue): `run <n> · since <d Mon, HH:MM> · <duration>`, the time that run lasted (it grows live while the run goes on). Its title reads `Running · here` while the run is going on, and `not yet` is its line while no run started.
- `Ended`: when the run ended, in green when the agent exited with code 0, in red otherwise; for a job that ended with no run (cancelled while queued), when the job ended. Before that it reads `not yet`, followed by ` · run <n> failed at <d Mon, HH:MM>` (`ended at` for a run that exited with code 0) when the run before ended.
- While a cancel waits for its runner, `Running` turns red and reads `Cancelling… · here` with `waiting for <runner> to stop the agent`, and `Ended` reads `once the runner stops`.

The `Queued` step of an earlier run recorded without a queue time reads `—`. A [paused](#paused-jobs) run changes nothing: `Running` keeps its title and time and `Ended` reads `not yet`. The steps use only the times the page already loads; times read `12 Mar, 14:05`.

### Details

- A [paused](#paused-jobs) job shows, above `Life of the job`, `Paused on a usage limit. Resumes <d Mon, HH:MM>.` (`Paused on a usage limit. Resumes 9 Dec, 21:10.`).
- A row of figures, each in its own tile (a tile is 130 px wide at least, the figure in bold 18 px): `Runner`, `Started`, `Ended`, `Duration`, `Waited` and `Tokens`, those of the job's latest run, `—` when there is none, then `Exit code` and `Reason` when they show (`Reason` on a full line of its own). The duration of a running run grows live, every second.
- `Waited`: how long the job's latest run waited from its job being queued to a runner starting it, the time it was [held](runners.md#claiming-a-job) included (`2 min`; a negative time reads `0 s`), `—` while the job is queued, for a run from before the wait was recorded and when there is no run.
- `Tokens`: the tokens of the agent session of the latest run, sub-agents included and counted as on the [sessions pages](sessions.md) (`1.5M`), a link to that session's page `/sessions/<id>`; `—` while queued, without a run, for a run with no session and when its session is not stored in FactoryDeck. A stored session with no tokens reads `0`. Both sit after `Duration`.
- `Exit code`: the agent's exit code, when its latest run has one.
- `Reason`: for a failed or cancelled job, why it failed or who cancelled it (`Cancelled by Grace`), `—` when nothing says why.
- While the job is queued, Run again included, `Runner`, `Started`, `Ended`, `Duration`, `Waited` and `Tokens` read `—` and `Exit code` and `Reason` are hidden: nothing of an earlier run shows. A queued job that no online runner can take reads `Waiting for a runner with <agent>.`, `Waiting for a runner with the labels <a>, <b>.`, `Waiting for a runner that takes <project name>.`, `Waiting for a runner with a Linear API key.` or `Waiting for a runner with a Jira API token.`, above them, as on the Jobs page. A held job reads `Waiting on #<n>.` (or `Waiting on #<n> +<k>.`) there in its place.
- Times read `12 Mar, 14:05`.

`Result`, at the bottom of the `Output` card under the log, after a rule, shows the agent's last message of an ended job whose message is not empty once trimmed (a message of only spaces and line breaks shows no block), while the tab of the job's latest run is shown (no `Result` under an earlier run's tab). It is rendered as Markdown with the rules of the [questions block](features.md#answer-spec-questions) of the issue page: GitHub-flavoured Markdown, single line breaks kept, raw HTML shown as text (`feat/<NNN>-name` reads as typed), only absolute `http:`, `https:` and `mailto:` links kept (opening in a new tab), images as links, task-list items as `☐` and `☑`, each table in a focusable region named `Table` that scrolls sideways while the page does not. The message's highest heading level becomes an `h4`, under the block's `h3` title `Result`, each lower level one step further with no gap, up to `h6`. Long lines and long unbroken strings wrap, in paragraphs, table cells and code blocks; code blocks never scroll sideways. A message cut mid-table or mid-fence renders what parses. The block has no height limit of its own. The `Output` block stays plain text.

### Output

The `Output` card shows the events of the latest run, in order, one per line with its runner's time (`14:05:09`; the day, time and seconds in a tooltip). Text is shown as text, never as HTML, with its line breaks; long lines wrap, long unbroken strings included.

- `text` lines read plainly, `action` lines muted after a `›` mark, `failure` lines in the danger colour, `notice` lines in the warning colour, `summary` lines in bold.
- The log is a dark block with its own scroll, 440 px high (60 % of the window's height under 640 px wide). When the reader is at the bottom, new lines keep it there; when they scrolled up, the block does not move and `New output ↓` brings them back to the bottom.
- It shows the last 5,000 lines of a run; above them, a muted line reads `<n> earlier lines not shown.` at its top
- With no line yet: `No output yet.` while the job is queued or running, `No output.` once the job or the shown run has ended (a job cancelled before any run included).
- Screen readers find it as a log named `Output`, reachable with the keyboard, that does not announce each new line.

**Steps.** An event that starts a [step](runners.md#steps) (the agent starting, the test stack, each subagent, a pause, a resume, the end) shows as a banner in place of its plain line: full width, its time in the left column like every line, then the step's label in bold (with its work item, `reviewer · #12`), then the event's message muted when it differs from the label. A coloured marker on the banner's left edge says whose step it is, the text staying in the log's ink: a subagent with a role takes the role's colour (the roles coloured in the order they first appear among the steps shown, so a role keeps one colour in the banners and the menu), a subagent with no role the unassigned grey, the runner's own steps a neutral colour, and `Ended` green for a summary starting `Finished`, red for one starting `Stopped`, neutral otherwise. The label always says the step: colour never carries it alone. Screen readers read a banner in order with the other lines as `Step: reviewer · #12, Start a subagent: Review #12, 14:05:09`. The steps say where an agent starts, not which lines are its own: subagents run in parallel, so the log is never filtered nor grouped by step. A role or work item rule saved on the settings page renames the steps the next time the page loads or a run tab is chosen again; lines already shown keep their label until then, so a running run may show both.

- **The `Steps` menu.** Above 640 px wide, a `Steps` menu 200 px wide sits on the left of the log, as high as it (440 px) with its own scroll, whenever a run's output is shown (its lines, `No output yet.` or `No output.`); the log takes the rest of the width, and the page's loading placeholder keeps the same 200 px. It lists the steps of the lines shown, in log order: each as a solid tile filled with its banner's colour, like the [status counts](features.md) of the features page: the label in bold, the work item after `·`, and the time (`14:05`) at the right. A label repeated with the same work item is numbered from its second one: `reviewer · #12`, `reviewer · #12 (2)`, `reviewer · #12 (3)`. With no step it reads `No steps yet.` while the run goes on and `No steps.` once it has ended. When earlier lines are not shown, its first row reads `Earlier steps not shown.`, muted and not clickable. New steps of a running run are added at its end without moving the rows above, and choosing another run tab shows that run's steps, the menu scrolled to its top.
- **Jumping.** Clicking a row scrolls the log, never the page, at once, so that its banner is at the top of the log (or as far as the log goes when the banner is near its end), highlights the banner for 1.5 s (a 2 px outline with no animation when the system asks for reduced motion) and moves the focus to it. When the log is not at its bottom after the jump, it stops following new lines, as when the reader scrolls up, and `New output ↓` shows when new lines come; at the bottom it keeps following them.
- **The current step.** While the reader scrolls the log, the menu marks as current, with a dark ring around its tile while the other tiles fade, the last step whose banner is at or above the top of the log (none when no banner is above it, every tile then in its full colour), and scrolls that row into view inside the menu. After a jump, the step chosen stays current until the reader scrolls again.
- Under 640 px wide the menu is a select `Jump to step` above the log, full width, whose first option `Jump to step…` stays shown after each jump, so the same step can be chosen twice; `Earlier steps not shown.`, `No steps yet.` and `No steps.` are options that cannot be chosen.
- Screen readers find the menu as a navigation named `Steps`, a list of buttons reachable with Tab; Enter or Space does what a click does. The current row is marked as the current step.

When the job has more than one run, tabs `Run 1`, `Run 2`… beside the `Output` heading show each run's lines, and choose the run `Life of the job` shows; a queued job that already ran adds the tab of its next run, with `No output yet.` Each tab has a dot for where its run is: amber (next run, queued), blue (running), green (exited with code 0), red (otherwise). At the right of the heading row a muted note reads `Live · new lines every 2 s` for a run that goes on (the real interval of the page), and `Waited <duration> · Tokens <n> · exit code <c>` for a run that ended, each `—` when the run lacks it, `<n>` linking to the session's page like `Tokens` above, and the exit code left out when the run has none. A session shared by several runs shows its tokens on each of them here, whereas [the stats](stats.md#jobs) count it once. The tabs are a [sliding switch](interface.md#components): the arrow keys move between them, and when they do not fit (many runs, a narrow screen) they scroll sideways inside their own box, the chosen run scrolled into view. The latest tab is shown, and the page moves to a new run when a runner takes the job again. `?run=<n>` shows run `<n>` and stays on it; a value that is not a whole number or names no run of the job is removed from the address.

### Refresh

The job reloads every 5 seconds while it is queued or running, then every `refreshSeconds`. The lines of a running run come every 2 seconds, after the last one shown; a run's lines stop loading once it has ended. Nothing moves while the page reloads, and a failed reload keeps what is shown.

Before the first answer the page shows placeholder shapes where the title, its line, `Life of the job`, the six figures, the run tabs and the output will be, under `← Jobs`, and `Database unreachable. Try again in a moment.` when the database does not answer. An unknown job, or an address whose id is not a positive whole number, reads `Job not found.` Each shows `← Jobs`.
