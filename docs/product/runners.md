# Runners and jobs

A **runner** is a machine whose CLI tells the instance it is alive and ready to run coding agents. A **job** is an issue of a project that the instance hands to a runner to build, with the **runs** that tried it and the **events** each run saw. This page describes how to start a runner, the stored data, the routes a runner calls (its [heartbeat](#the-heartbeat) and [the runner protocol](#the-runner-protocol) that takes jobs and reports them), the [Runners page](#the-runners-page) and the routes that queue, cancel and run jobs again. [The Jobs page](jobs.md) shows the jobs.

## Starting a runner

> A runner lets coding agents run every command without asking for permission. Run it only in a container or a virtual machine.

On a Linux or macOS machine (on Windows, inside WSL, a container or a virtual machine) where the CLI is logged in to the instance, run:

```
factorydeck runner start https://deck.example.test --slots 2 --label gpu
```

It finds the coding agents the machine can run (`claude` on the `PATH` is `claude-code`), sends its first heartbeat, prints `Runner <machine> connected to <origin>` with its agents, slots and labels, then waits for jobs in the foreground until Ctrl-C or `SIGTERM`, which stops it cleanly (`Runner stopped.`, exit 0); a second Ctrl-C or `SIGTERM` exits at once with code 130. Without a URL it uses the only instance the CLI is logged in to. Every option, message and exit code is in [`factorydeck runner start`](cli.md#factorydeck-runner-start-url).

## Runners

Each [CLI connection](cli.md#cli-connections) has at most one runner, created by its first [heartbeat](#the-heartbeat). It stores:

- `name`: the connection's machine name when the runner was created, never changed afterwards. Two runners may have the same name.
- `instance`: the id of the runner process that sent the heartbeats, as sent, compared with letter case.
- `version` (the CLI version, trimmed), `agents` (the coding agents the machine can run, such as `claude-code` or `codex`: `claude` on the `PATH` is `claude-code`, `codex` is `codex`), `labels` (names that later releases may use to pick a runner; stored only) and `slots` (how many jobs it runs at once, 1 to 16).
- `started_at`: when its current process started; `last_seen_at`: its last heartbeat.

A runner is **online** while its last heartbeat is less than 90 seconds old by the server's clock, and **not responding** from 90 seconds on.

A runner goes with its connection: a [logout](cli.md#factorydeck-logout-url), a disconnect from the [Team page](accounts.md#cli-connections-of-the-team) or the [CLI connections page](cli.md#the-cli-connections-page), a [deactivation](accounts.md#deactivating-an-account) of the account, or the expiry of the connection deletes it. A runner whose connection is past its 30 days without use counts as deleted from then on, even before the connection is seen and deleted. A runner that was deleted is created again, under the connection's current machine name, by its next heartbeat. The runs it made keep its name.

## The Runners page

`Runners`, in the sidebar after `Jobs` for every account (see [Sidebar](navigation.md#sidebar)), opens `/runners`. It shows its content under the [welcome screen](navigation.md#welcome-screen) too. The header reads `Runners` with the summary `<online> online · <total> runners` (`1 runner`; `0 online · 0 runners` with none). The page has no period pills, and the project select changes nothing on it.

A table lists every runner, with no limit; it scrolls inside its box on a narrow screen. Online runners come first, then by name without letter case, then by id. Its columns:

- `Runner`: its name. `Account`: the name of the account of its CLI connection.
- `State`: `Online` (success tone) or `Not responding` (neutral tone), with `Last seen <relative time>` under it (`just now`, `3 min ago`, `2 h ago`, `5 d ago`) and the exact time in a tooltip.
- `Agents`: one pill per agent it reports, read like the agent tags of the sessions pages (`Claude Code`, `Codex`, or any other name as stored); `None` when there is none.
- `Labels`: one pill per label; nothing when there is none.
- `Slots`: `<busy> / <slots>`, where `<busy>` is the number of its runs that have not ended, shown as it is even above `<slots>` (`2 / 1` just after a restart with fewer slots).
- `Version`: the CLI version it reports.
- For a manager, a last column: a not-responding runner with no run under way has a `Remove` button (accessible name `Remove <name>`); other runners have none.

With no runner, the page shows `No runner yet.`, the line `Start one in a container or a virtual machine with:`, then the commands `factorydeck login <address>` and `factorydeck runner start <address>`, each with a `Copy` button like the [install guide](cli.md#the-cli-connections-page)'s, where `<address>` is the address the page is open at.

The page reloads every `refreshSeconds` and keeps its rows while it reloads; it shows `Loading…` until the first answer, and `Database unreachable. Try again in a moment.` while the database does not answer (see [Loading, empty and errors](navigation.md#loading-empty-and-errors)).

### Removing a runner

`Remove` asks `Remove <name>?` with `It comes back if it asks for work again.` and the buttons `Cancel` and `Remove` (danger). Confirming sends `DELETE /api/runners/<id>`; while it runs, the button reads `Removing…` and the dialog cannot be closed. On `204`, or on `404` (the runner was already gone), the dialog closes, the row leaves the list at once, the summary follows and the page reloads; the focus moves to the `Remove` button of the row that took its place (the new last row when it was the last), or to the page when that row has no `Remove` button or no row is left. Any other answer keeps the dialog open with a message: the API's message on a `409`, `Database unreachable. Try again in a moment.` on a `503`, `Could not reach the server` without an answer.

Removing a runner deletes its row only, not its CLI connection: the machine stays logged in, and its next heartbeat creates it again, with a new id.

### The runners routes

`GET /api/runners`, for any signed-in account, answers `200` `{ "status": "ok", "refreshSeconds": <n>, "runners": [{ "id", "name", "account": { "id", "name" }, "online", "lastSeenAt", "agents", "labels", "slots", "busy", "version" }] }`, in the page's order, and `503` `{ "status": "unreachable", "refreshSeconds": <n> }` while the database is unreachable. `online` is computed by the server when it answers; a runner whose connection is past its 30 days is not listed.

`DELETE /api/runners/<id>` answers, checking in this order:

- `403` `{ "error": "Managers only" }` for a dev;
- `404` `{ "error": "Runner not found" }` for an id that is not a whole number, an unknown runner, or a runner whose connection is past its 30 days;
- `409` `{ "error": "<name> is online" }`, then `409` `{ "error": "<name> still holds a job" }` when one of its runs has not ended;
- `204` once deleted; `503` while the database is unreachable.

The removal is one conditional delete, taken after a lock on the runner's row: the row goes only if it is still not responding and has no run that has not ended. When nothing was deleted, the server reads the row again to choose between `404` and each `409`, so a heartbeat or a run started at the same time is never lost.

## The heartbeat

`POST /api/cli/runner/heartbeat`, with the token of a CLI connection, records the runner of that connection and answers `200` `{ "runnerId": <id>, "heartbeatSeconds": 30, "cancel": [<run id>, …], "drop": [<run id>, …] }`, where `heartbeatSeconds` is the number of seconds until the next heartbeat. It counts as a use of the connection.

The body is `{ "instance": "<id>", "start": true, "version": "<cli version>", "agents": ["claude-code", …], "labels": ["gpu", …], "slots": <n>, "runs": [<run id>, …] }`. A runner process sends `"start": true` on its heartbeats until the first one that answers `200`, and no `start` after that. `runs` lists the runs the runner is executing:

- each listed run that belongs to this runner and has not ended gets its [lease](#the-lease) renewed to now + 10 minutes;
- `cancel` lists, by id, every run of this runner that has not ended and whose job has a cancel requested, listed or not: the runner stops it and completes it as `cancelled`;
- `drop` lists, by id, the listed runs that are not this runner's, have ended or no longer exist (removing a project deletes its runs): the runner stops them without reporting.

- **The first heartbeat** of a connection creates its runner, named after the connection's machine, with `started_at` and `last_seen_at` set to now, whatever its `start`.
- **A later heartbeat** with the stored `instance` updates `version`, `agents`, `labels`, `slots` and `last_seen_at`.
- **A restarted runner takes over**: a heartbeat with `"start": true` and another `instance` than the stored one is always accepted, however recently the runner was seen. It stores the new `instance`, sets `started_at` to now and updates the other fields. Every run of that runner that has not ended ends at once, with outcome `lost`, and its job ends: `failed` with `Runner <name> was restarted`, or `cancelled`, with its [cancel text](#jobs), when a cancel was requested on it.
- **The old process of a restarted runner**: a heartbeat without `"start": true` whose `instance` differs from the stored one answers `409` `{ "error": "This runner was restarted elsewhere" }` and changes nothing.
- The heartbeats of one connection are handled one at a time: of two first heartbeats sent together, the second is handled as a later heartbeat. A connection deleted while its heartbeat is handled answers `401` `{ "error": "Run factorydeck login" }` and stores nothing.

The body is checked in this order; the first failure answers `400` `{ "error": "<message>", "field": "<field>" }` and stores nothing:

| Field      | Accepted                                                                                                                                                                                      | Message                                                         |
| ---------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| `instance` | A string of 16 to 64 characters from `A-Z a-z 0-9 _ -`.                                                                                                                                       | `Instance must be 16 to 64 letters, digits, - or _`             |
| `start`    | `true` or `false`; missing means `false`.                                                                                                                                                     | `Start must be true or false`                                   |
| `version`  | A string of 1 to 40 characters once trimmed, without a NUL character.                                                                                                                         | `Version is required`                                           |
| `agents`   | A list, possibly empty, of at most 10 names of 1 to 40 characters from `a-z 0-9 -` once trimmed and lower-cased. Required. A name listed twice is kept once, at its first place.              | `Agents must be a list of agent names`                          |
| `labels`   | Missing means none; else a list of at most 20 names matching `[a-z0-9][a-z0-9._-]{0,39}` once trimmed and lower-cased. A name listed twice is kept once; they are stored sorted by code unit. | `Labels must be at most 20 names of letters, digits, ., _ or -` |
| `runs`     | Missing means none; else a list of at most 16 positive whole numbers. An id listed twice is kept once.                                                                                        | `Runs must be a list of run ids`                                |
| `slots`    | A whole number from 1 to 16.                                                                                                                                                                  | `Slots must be a whole number from 1 to 16`                     |

Unknown fields are ignored, so later CLI versions can add some. A body that is valid JSON but not an object, malformed JSON or an empty body counts as `{}` and fails on `instance`.

When several answers apply, the first wins, as on every route under `/api/cli/`: `413` for a body over 1 MB, `415` for a body sent with another `Content-Type` than `application/json`, `503` while the database is unreachable or `401` for a missing or refused token, then the `400` checks in their order, then the `409`. Nothing is stored unless the answer is `200`.

## Jobs

A job is one issue of a project handed to the runners. It stores:

- the project and the issue number;
- the `agent`: [the project's agent](data.md#factory-settings) when the job was last queued, or `claude-code` when the project's remote has not been collected;
- its `state`: `queued`, `running`, `succeeded`, `failed` or `cancelled`. A project has at most one `queued` or `running` job per issue;
- who created it and when, and when it was last queued;
- when a cancel was requested and by whom (the first cancel), or the reason of a cancel requested without an account (at most 500 characters);
- when it finished, the agent's last message (`result`, at most 4000 characters) and why it failed or was cancelled (`failure`, at most 500 characters).

The `failure` of a cancelled job, its **cancel text**, is the reason of its cancel when it has one; otherwise `Cancelled by <name of the account>`, or `Cancelled by a removed account` when that account is gone. A deleted account leaves the jobs it created or cancelled without one.

### Runs and events

Each attempt at a job is a **run**: its attempt number (from 1), the runner and the runner's name (kept when the runner goes), when it started, when its lease expires, when it ended with its outcome (`succeeded`, `failed`, `cancelled`, `idle` or `lost`; a run has an outcome exactly when it has ended), the agent's exit code, the bytes of output recorded and whether the recording stopped.

Each run keeps its **events** in order (sequence from 1): when the runner saw it, its kind (`text`, `action`, `failure`, `notice` or `summary`) and its message (at most 4000 characters).

[Removing a project](data.md#removing-a-project) deletes its jobs, their runs and their events.

### Lengths

Every length is counted in UTF-16 code units (the length of a JavaScript string); a text cut to its limit never splits a surrogate pair. The database checks the same limits in characters, which never count more than code units, as a safety net.

## The queue

A member of the team, dev or manager, asks the instance to build an issue by queuing a job for it. A queued job waits with no time limit, until a runner that reports its agent and has a free slot takes it, or someone cancels it. Runners take the oldest `queued_at` first; there are no priorities and the queue cannot be reordered. A job whose agent no online runner reports waits too, and says so in `waitingFor`. There is no cap on queued jobs: a project has at most one queued or running job per issue, and a job may have any number of runs (only Run again adds one).

### States

- `queued`: waiting for a runner.
- `running`: a runner took it and runs the agent.
- `succeeded`: the agent exited with code 0. It does not mean the issue was built: every screen shows it as `Finished`, the job's `result` says what happened, and the issue's stage on the board stays the truth.
- `failed`: the agent or its runner failed; `failure` says why.
- `cancelled`: someone cancelled it, or the project's remote changed; `failure` holds its [cancel text](#jobs).

`succeeded`, `failed` and `cancelled` are the **ended** states. The routes below move a job from `queued` to `cancelled` and from an ended state back to `queued`; a runner moves it to `running` and ends it.

The checks below read the stored [git host collection](data.md#git-host), which can lag behind the git host; nothing calls the git host. A project never collected (with no git host token, for example) refuses every issue with `Issue #<n> was not collected`. Any open collected issue can be queued, whatever its labels, stage or kind. An issue closed or relabelled after its job was queued changes nothing: the job stays queued.

### The routes

Every route below needs a signed-in account, dev or manager; a CLI token counts for nothing. Before the answers each route lists come the shared checks of every `/api/` route: `413` for a body over 1 MB, `415` for a body that is not JSON, then `401` `{ "error": "Not signed in" }` or `503` while the database is unreachable. Nothing is stored unless the answer is `200` or `201`. Times are ISO 8601 in UTC with milliseconds.

#### A job

Every route answers a job as:

```
{ "id", "project", "projectName", "issue": { "number", "title" }, "agent", "state",
  "createdBy": { "id", "name" } | null, "createdAt", "queuedAt", "startedAt", "finishedAt",
  "runner", "result", "failure", "cancelRequested", "waitingFor", "lastAction" }
```

- `project` is the project's slug and `projectName` its name, as in the features API; `issue.title` is the collected title, or `null`.
- `createdBy` is `null` once that account is deleted.
- `startedAt` and `runner` (the runner's name) come from the job's latest run while it is `running` or ended; they are `null` without a run, and while it is `queued`, even after a Run again. A Run again cancelled while still queued keeps showing the previous run: the job is `cancelled` with its [cancel text](#jobs) in `failure`, its `queuedAt` is later than that `startedAt`, and `lastAction` is `null`.
- `cancelRequested` is `true` while a cancel waits for the runner of a running job.
- `waitingFor` is `{ "agent": "<agent>" }` for a queued job when no [online](#runners) runner reports its agent, else `null`; it is `null` for a job that is not queued.
- `lastAction` is the message of the latest `action` event of a running job's latest run, else `null`.

#### `POST /api/jobs`

The body `{ "project": "<slug>", "issue": <n> }` queues a job for that issue and answers `201` with the job. The job takes the project's agent, `created_by` the signed-in account, and `created_at` and `queued_at` now. The first failing check answers:

1. `400` `{ "error": "Project is required", "field": "project" }` when `project` is not a non-empty string; `400` `{ "error": "Issue must be a positive whole number", "field": "issue" }` when `issue` is not a JSON number that is a whole number from 1 to 2147483647 (`"12"`, `12.5` and `0` are refused). A body that is not valid JSON or not an object reads as `{}`; unknown fields are ignored.
2. `404` `{ "error": "Project not found" }` for an unknown slug, matched exactly as the project select does (not trimmed, letter case kept), and for a project removed while the job is written.
3. `404` `{ "error": "Issue #<n> was not collected" }` when the collection stores no issue `<n>` for the project.
4. `409` `{ "error": "Issue #<n> is closed" }` when its stored state is not open.
5. `409` `{ "error": "Issue #<n> already has a job", "jobId": <id> }` when a job of that issue is queued or running. Of two requests at the same time for one issue (two creations, or a creation and a Run again), one wins and the other gets this answer with the winning job's id.

#### `GET /api/jobs`

Answers `{ "status": "ok", "refreshSeconds": <n>, "jobs": [...], "queue": { "queued": <n>, "oldestQueuedAt": <time or null> }, "counts": { "all", "queued", "running", "ended" } }`.

- `jobs`: the 200 most recently queued jobs that match `project` and `state`, by `queued_at` then id, latest first.
- `project` follows the project select: missing or empty means every project; an unknown slug lists none, with every count at 0.
- `state` is `queued`, `running` or `ended`, in lower case; missing or empty means all; another value answers `400` `{ "error": "Unknown state" }`. When it is repeated, its first value counts.
- `queue` counts the queued jobs of the selected projects and gives the oldest `queued_at`, whatever `state`. `counts` counts every job of the selected projects by state, whatever `state` and beyond the 200 listed.

#### `GET /api/jobs/<id>`

Answers `{ "status": "ok", "refreshSeconds": <n>, "job": <job>, "runs": [...] }`, with every run of the job by attempt, latest last: `{ "id", "attempt", "runner", "startedAt", "endedAt", "outcome", "exitCode", "recordingStopped" }`, where `runner` is the run's runner name. It ignores the project select. An unknown job, or an `<id>` that is not a positive whole number, answers `404` `{ "error": "Job not found" }`.

#### `POST /api/jobs/<id>/cancel`

Any signed-in account cancels a job, decided on its state at that moment, and gets `200` with the job:

- a **queued** job is `cancelled` at once: `finished_at` and the cancel time are now, the cancel is by the account, and `failure` is `Cancelled by <name>`;
- a **running** job, one a runner took meanwhile included, records the cancel time and account and stays `running` until its runner ends the run, as `cancelled` with its [cancel text](#jobs). A second cancel keeps the first time and account.

An ended job answers `409` `{ "error": "This job has already ended" }`, an unknown one `404` `{ "error": "Job not found" }`, and one whose project is removed while it is cancelled `404` `{ "error": "Project not found" }`. A body is ignored.

#### `POST /api/jobs/<id>/rerun`

**Run again** queues an ended job again. The first failing check answers: `404` `{ "error": "Job not found" }`; `409` `{ "error": "This job has not ended" }` for a queued or running job; then the issue checks of `POST /api/jobs` (`Issue #<n> was not collected`, `Issue #<n> is closed`, `Issue #<n> already has a job` with the other job's id). On success the job is `queued` again with `queued_at` now and the project's agent read again; its cancel, `finished_at`, `result` and `failure` are emptied; its creator and creation time stay (Run again does not record who pressed it), and so do its runs. It answers `200` with the job, or `404` `{ "error": "Project not found" }` when its project is removed while it is queued again. A body is ignored.

### What a change of remote does

When a manager [changes a project's remote](projects.md#what-changing-the-remote-does), in the same transaction, its queued jobs become `cancelled` with `finished_at` now and `failure` `The project's remote changed`, and its running jobs get a cancel with no account and the reason `The project's remote changed`, which becomes their `failure` when their run ends. A person's cancel has no reason.

Deactivating an account changes none of its jobs. [Removing a project](data.md#removing-a-project) deletes its jobs, which then answer `Job not found`.

## The runner protocol

A runner takes the next job of the queue, reports what its agent does and says how it ended. It never receives a command or a prompt from the instance: only the project, the issue number and the agent; it builds the command itself. The instance checks that a run belongs to the runner through the CLI connection of the token.

Every route below takes the token of a CLI connection and starts with the shared answers of every `/api/cli/` route: `413` `{ "error": "Body too large" }` for a body over 1 MB, `415` for a body that is not JSON, `503` `{ "status": "unreachable", "refreshSeconds": <n> }` while the database is unreachable, `401` `{ "error": "Run factorydeck login" }` for a missing or refused token. Unknown fields are ignored. A run id in a path that is not a positive whole number counts as an unknown run.

### Claiming a job

`POST /api/cli/runner/claim` with `{ "instance": "<id>", "exclude": ["<project slug>", …] }`. After the shared answers, the first failing check answers:

1. `400` `{ "error": "Instance must be 16 to 64 letters, digits, - or _", "field": "instance" }`, the heartbeat's rule; then `400` `{ "error": "Exclude must be a list of project slugs", "field": "exclude" }` when `exclude` is given and is not a list of at most 16 strings. A missing `exclude` means none; slugs match exactly, and unknown ones are ignored.
2. `409` `{ "error": "Send a heartbeat first" }` when the connection has no runner.
3. `409` `{ "error": "This runner was restarted elsewhere" }` when `instance` is not the runner's stored instance.

Then, when the runner has fewer runs that have not ended than its `slots`, it takes the queued job with the oldest `queued_at` (then the lowest id) whose agent is among the `agents` of its last heartbeat and whose project is not excluded, whatever its issue's state now. The job becomes `running`, gets its next run (attempt = the previous attempt + 1, the runner and its name, `started_at` now, a lease until now + 10 minutes), and the route answers `200`:

```
{ "run": { "id", "jobId", "attempt", "project": { "slug", "remote" }, "issue": <n>, "agent" } }
```

where `remote` is the project's normalised remote (`github.com/owner/repo`). Otherwise it answers `204` with no body. The claim locks the runner's row, and a job is taken by one claim only: two runners claiming together never get the same job, and claims sent together by one runner never exceed its slots. A claim is not a sign of life: a not-responding runner whose instance matches may claim, and only the heartbeat sets `last_seen_at`.

### Reporting events

`POST /api/cli/runner/runs/<id>/events` with `{ "events": [{ "sequence", "time", "kind", "message" }, …] }` stores the events of a run in order and answers `200` `{ "cursor": <n> }`, the highest stored sequence. After the shared answers, the first failing check answers:

1. `404` `{ "error": "Run not found" }` for a run that is not this runner's; `409` `{ "error": "This run has ended" }` for an ended run.
2. `413` `{ "error": "Batch too large", "limit": "events" }` for more than 128 events, then `413` `{ "error": "Batch too large", "limit": "bytes" }` for a request body over 400 KB (409,600 bytes).
3. `400` `{ "error": "Invalid event" }` when `events` is missing or not a list, an event's `kind` is not `text`, `action`, `failure`, `notice` or `summary`, its `message` is not a string, is over 4000 characters or holds the NUL character, its `sequence` is not a whole number from 1 to 2,147,483,647, the sequences of the batch are not strictly increasing, or its `time` is not an ISO 8601 time with seconds and `Z` or an offset (`2026-12-01T10:00:00Z`; `2026-12-01T10:00Z`, without seconds, is refused).
4. `409` `{ "error": "Event <n> differs from the stored one" }` when an event whose sequence is already stored has another kind or message (one with the same kind and message is accepted again); `409` `{ "error": "Events after <cursor> are missing" }` when a sequence leaves a gap after the stored ones.

A batch is stored whole or not at all. An empty `events` answers `200` with the current cursor. Messages are stored as received: the runner masks secrets and removes NUL characters before sending. A message holding a lone UTF-16 surrogate (a JSON `\ud800` escape) is stored with U+FFFD in its place, so sending that same batch again answers `409` `Event <n> differs from the stored one`.

**Recording cap.** A run records at most 5 MB (5,242,880 UTF-8 bytes) of messages. An event is stored while the run's recorded bytes plus the bytes of its message stay within that; the first event that would go over is stored instead, at its sequence and time, as a `notice` event `Recording stopped after 5 MB. The run goes on.` (whose bytes count too), and the run's recording stops. From then on, events are accepted without being stored and without the repeat, conflict and gap checks, and the cursor answered is the highest of the stored sequences and the sequences of the batch.

### Completing a run

`POST /api/cli/runner/runs/<id>/complete` with `{ "outcome": "succeeded" | "failed" | "cancelled" | "idle", "exitCode": <n> | null, "result": <text> | null, "failure": <text> | null }`. A missing `exitCode`, `result` or `failure` means `null`. After the shared answers, the first failing check answers:

1. `404` `{ "error": "Run not found" }` for a run that is not this runner's.
2. `400` `{ "error": "Invalid completion" }` for an unknown outcome, an `exitCode` that is not a whole number from -2,147,483,647 to 2,147,483,647, or a `result` or `failure` that is not text or holds the NUL character.
3. For a run that has already ended: `200` changing nothing when its outcome and exit code are the ones sent, else `409` `{ "error": "This run has ended" }` (a run the lease ended as `lost` included).

Otherwise it ends the run (`ended_at` now, its outcome and exit code) and its job, with `finished_at` now, and answers `200` `{}`:

| Outcome     | Job state   | Job `failure`                                                                        |
| ----------- | ----------- | ------------------------------------------------------------------------------------ |
| `succeeded` | `succeeded` | none                                                                                 |
| `failed`    | `failed`    | the `failure` sent, cut to 500 characters                                            |
| `idle`      | `failed`    | `No output for 30 minutes`                                                           |
| `cancelled` | `cancelled` | its [cancel text](#jobs) when a cancel was requested, else `Cancelled on the runner` |

The job's `result` is the `result` sent, cut to 4000 characters, whatever the outcome. The runner's outcome wins over a cancel requested meanwhile: a run that succeeded makes its job `succeeded`.

### The lease

Every run has a lease, set to 10 minutes after the claim and renewed to now + 10 minutes by each heartbeat that lists it. Every minute, the instance ends each run that has not ended and whose lease has passed: outcome `lost`, and its job `failed` with `Runner <runner name> stopped responding`, or `cancelled` with its [cancel text](#jobs) when a cancel was requested on it (the run stays `lost`). No job is run again automatically. A run whose runner was deleted with its CLI connection ends this way too, under the name it kept; a claim whose answer was lost on the network leaves a run the runner never lists, which ends `lost` after 10 minutes.

While the database is unreachable the sweep skips that minute. At the start of the instance, and at the first sweep after the database answers again, every lease of a run that has not ended is pushed to at least now + 10 minutes before the sweep, so an outage of the instance does not end the runs of runners that kept working.

### Reading the events of a run

`GET /api/jobs/<id>/runs/<run id>/events?after=<n>`, for any signed-in account like the [job routes](#the-routes), answers `200` `{ "cursor": <n>, "events": [{ "sequence", "time", "kind", "message" }], "ended": <bool> }`: up to 500 events with a sequence above `after` (0 when missing), by sequence. `cursor` is the last sequence answered, or `after` when there is none; `ended` is `true` once the run has ended. The first failing check answers `400` `{ "error": "after must be a whole number" }` when `after` is not a whole number from 0 to 9,007,199,254,740,991 (the largest whole number JSON numbers hold exactly), then `404` `{ "error": "Job not found" }` for an unknown job, then `404` `{ "error": "Run not found" }` for an unknown run or a run of another job; `503` while the database is unreachable.
