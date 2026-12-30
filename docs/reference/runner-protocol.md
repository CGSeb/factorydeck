# Runner protocol

The contract between the `factorydeck` CLI, and the runner it starts, and the server. They are released separately: a newer side still works with an older one. A runner never receives a command or a prompt: it builds them from the job.

## Compatibility rules

- Both sides ignore unknown fields, so a newer side can add some.
- A field an older side does not send takes its "none" value: no `trackers` means none, no `kind` means `build`, no `model` or `effort` means `null`, no `roleAgents` in a run means `[]`, no `roleAgents` in a claim means `false`, no `sessionId` means `null`, no `reference` means the number in `issue`.
- A runner ignores a `404` to a pause; an older server ignores `skipAgents` and `roleAgents`.
- A runner refuses a job kind it does not know: the run fails with `This runner cannot run <kind> jobs: update the factorydeck CLI.`

## Authentication

Every route under `/api/cli/` takes `Authorization: Bearer <token>`, except the two login routes.

| Token          | Prefix | Obtained by                                  | Reaches                                                                                          |
| -------------- | ------ | -------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| CLI connection | `fdk_` | `factorydeck login`, approved in the browser | every `/api/cli/` route, as the account that approved it                                         |
| Runner token   | `fdr_` | a manager, on the Runners page               | `GET /api/cli/me`, `GET /api/cli/version`, the two ingest routes, every `/api/cli/runner/` route |

A runner token elsewhere answers `403` `Runner tokens only run runners`.

With a runner token, requests under `/api/cli/runner/` carry `X-FactoryDeck-Runner: <name>` (1 to 64 of `A-Z a-z 0-9 . _ -`), naming the runner among the token's; without it: `400` `Runner name is required`.

### Shared answers

Checked first, in this order, on every `/api/cli/` route:

| Answer | When                                                                       |
| ------ | -------------------------------------------------------------------------- |
| `413`  | body over 1 MB (`/api/cli/ingest` has its own limits)                      |
| `415`  | body not `application/json`                                                |
| `503`  | database unreachable: `{ "status": "unreachable", "refreshSeconds": <n> }` |
| `401`  | missing or refused token: `{ "error": "Run factorydeck login" }`           |

Errors are `{ "error", "field"? }`. Nothing is stored unless the answer is `2xx`.

## Routes

| Route                                     | Body                                      | Success                                                          |
| ----------------------------------------- | ----------------------------------------- | ---------------------------------------------------------------- |
| `POST /api/cli/login`                     | `{ machine }`                             | `{ deviceCode, userCode, verificationUrl, expiresIn, interval }` |
| `POST /api/cli/login/poll`                | `{ deviceCode }`                          | `202` pending, then `200` `{ token, account }` once              |
| `GET /api/cli/me`                         | none                                      | `{ account, machine, runnerToken }`                              |
| `POST /api/cli/logout`                    | none                                      | `204`                                                            |
| `GET /api/cli/version`                    | none                                      | `{ parserVersion }`                                              |
| `POST /api/cli/ingest/offsets`            | `{ fileKeys }`                            | `{ offsets }`, `null` for a key never sent                       |
| `POST /api/cli/ingest`                    | a batch of session figures, gzip allowed  | `{ sessions, threads, apiCalls }`                                |
| `POST /api/cli/runner/heartbeat`          | see [Heartbeat](#heartbeat)               | `{ runnerId, heartbeatSeconds, cancel, drop }`                   |
| `POST /api/cli/runner/claim`              | `{ instance, skipAgents, roleAgents }`    | `200` `{ run }`, or `204` with no job                            |
| `POST /api/cli/runner/runs/<id>/events`   | `{ events }`                              | `{ cursor }`                                                     |
| `POST /api/cli/runner/runs/<id>/pause`    | `{ until }`                               | `{}`                                                             |
| `POST /api/cli/runner/runs/<id>/complete` | see [Completing a run](#completing-a-run) | `{}`                                                             |

Another runner's run answers `404` `Run not found`.

## Sending sessions

- The CLI sends figures only, never the logs. It first reads `GET /api/cli/version`: a server whose `parserVersion` is below the CLI's, or that answers `404`, gets nothing until it is updated.
- It sends each log from the `readTo` the server holds (`ingest/offsets`). A log stored at an older parser version is sent again from `0`, which replaces its records.
- `409` `Offset mismatch`: ask the offsets again and resend once. `409` `Update the server` or `Parser too old, update the CLI`: stop sending to that server. `503` `Busy, try again`: retry later.
- A batch is stored whole or not at all: at most 5 MB compressed, 20 MB decompressed, 2000 threads, 20 000 records.

## Heartbeat

Sent at start, then every `heartbeatSeconds` (5 to 300, else 30); 15 seconds to answer.

| Field      | Value                                                                         |
| ---------- | ----------------------------------------------------------------------------- |
| `instance` | id of this runner process, 16 to 64 of `A-Z a-z 0-9 _ -`                      |
| `start`    | `true` until the first heartbeat answered `200`, then left out                |
| `version`  | the CLI version                                                               |
| `agents`   | the agents it offers: `claude-code`, `codex`, or `[]`                         |
| `labels`   | at most 20 labels, lower case                                                 |
| `trackers` | `jira` with `JIRA_EMAIL` and `JIRA_API_TOKEN`, `linear` with `LINEAR_API_KEY` |
| `slots`    | 1 to 16                                                                       |
| `runs`     | runs under way or not yet completed                                           |

The answer renews the lease of each listed run, lists in `cancel` the runs to stop and complete `cancelled`, and in `drop` the runs to stop without reporting.

`start: true` with a new `instance` takes over: the runner's unfinished runs end `lost`. Without `start`, another `instance` gets `409` `This runner was restarted elsewhere` and stops. A runner is online while its last heartbeat is under 90 seconds old.

## Claiming a job

A runner with an agent and a free slot claims every 5 seconds, and at once when a run ends. `skipAgents` lists agents on a usage limit until it resets. The server gives the oldest queued job whose project is allowed, agent offered and not skipped, labels all held, tracker reported, and that no open blocker holds. `roleAgents: true` says the runner can run a job whose roles need several agents; any value other than a boolean answers `400` `roleAgents must be a boolean`. A job queued for a project with `agents.by_role` goes only to such a runner, offering every agent of the job's `roleAgents`, none of them skipped; other jobs are left queued without a run. `run`:

| Field         | Value                                                   |
| ------------- | ------------------------------------------------------- |
| `id`          | the run id                                              |
| `jobId`       | the job id                                              |
| `attempt`     | from 1                                                  |
| `project`     | `{ slug, remote }`, remote as `github.com/owner/repo`   |
| `reference`   | the issue reference, `"12"` or `"ENG-123"`              |
| `issue`       | the number, only for a number reference                 |
| `agent`       | `claude-code` or `codex`                                |
| `kind`        | `build`, `fix`, `answer` or `changes`                   |
| `commentUrl`  | comment of an `answer` or `changes` job, else `null`    |
| `pullRequest` | pull request of a `changes` job, else `null`            |
| `issueKind`   | `bug`, `feature` or `null`                              |
| `model`       | model, or `null` for the agent's default                |
| `effort`      | `low`, `medium`, `high`, `xhigh`, `max` or `null`       |
| `roleAgents`  | `[]`, or the agents the job's roles need, `agent` first |
| `tracker`     | `null` for the git host, else `{ kind, site, team }`    |

No tracker key or token is ever sent. `409` `Send a heartbeat first`: wait. `409` `This runner was restarted elsewhere`: stop. The runner fails the run on an unknown kind, a `commentUrl` outside the project's remote or tracker site, a missing `pullRequest`, an agent without adapter, or an invalid `model` or `effort`. It then fails it with `Invalid role agents` when `roleAgents` is not a list of one or two different agents among `claude-code` and `codex` starting with `agent`, or names an agent it did not offer on this claim (not reported, or in `skipAgents`). For a nonempty `roleAgents` it sets `FACTORYDECK_ROLE_AGENTS` to the list joined by commas for the agent it starts, and removes any inherited value otherwise; the skills start the roles' sessions inside that one agent process.

Before a project adds `agents.by_role`, upgrade its skills, then the instance, then the runners that should take its jobs, and give those runners both logins (`OPENAI_API_KEY`, and `CLAUDE_CODE_OAUTH_TOKEN` or `ANTHROPIC_API_KEY`): an older instance runs the job on any runner of its first agent, an older runner never claims it, and older skills ignore the variable.

## Reporting events

| Field      | Value                                              |
| ---------- | -------------------------------------------------- |
| `sequence` | from 1, strictly increasing, no gap                |
| `time`     | ISO 8601 with seconds and a zone                   |
| `kind`     | `text`, `action`, `failure`, `notice` or `summary` |
| `message`  | at most 4000 characters, no NUL                    |

- At most 128 events and 400 KB per request, stored whole or not at all, about once a second.
- An event resent with the same content is accepted, so retries are safe. `409` `Event <n> differs from the stored one` and `Events after <cursor> are missing` are refusals; `409` `This run has ended` means drop the run.
- The server records 5 MB of messages per run, then a `notice`, and accepts the rest unstored. The runner keeps at most 5 MB unsent during an outage.

## Pausing a run

An agent stopped on a usage limit pauses its run: the runner sends `{ "until": "<resume time>" }`, then `{ "until": null }` when it resumes the same session. The job stays `running`; heartbeats keep renewing the lease.

## Completing a run

| Field       | Value                                        |
| ----------- | -------------------------------------------- |
| `outcome`   | `succeeded`, `failed`, `cancelled` or `idle` |
| `exitCode`  | the agent's exit code, or `null`             |
| `result`    | the agent's last message, or `null`          |
| `failure`   | one line saying why, or `null`               |
| `sessionId` | the agent's main session id, or `null`       |

| Outcome     | Job state   | Job failure                                     |
| ----------- | ----------- | ----------------------------------------------- |
| `succeeded` | `succeeded` | none                                            |
| `failed`    | `failed`    | the `failure` sent, cut to 500 characters       |
| `idle`      | `failed`    | `No output for 30 minutes`                      |
| `cancelled` | `cancelled` | the cancel text, else `Cancelled on the runner` |

Completing again with the same outcome and exit code answers `200`, else `409`. The runner's outcome wins over a cancel requested meanwhile.

## The lease

10 minutes from the claim, renewed by each heartbeat that lists the run. A run whose lease passes ends `lost`, its job `failed` with `Runner <name> stopped responding` (or `cancelled` if a cancel was requested); nothing is retried automatically. After a server outage, leases are extended first.

## How a run ends

| End                                     | What the runner does                                        | Completion                              |
| --------------------------------------- | ----------------------------------------------------------- | --------------------------------------- |
| Agent exits 0                           | sends the last events                                       | `succeeded`                             |
| Agent exits with another code or signal | sends the last events                                       | `failed`                                |
| No output for 30 minutes                | stops the agent                                             | `idle`                                  |
| Listed in `cancel`                      | stops the agent, sends pending events                       | `cancelled`                             |
| Listed in `drop`, or `404`/`409` ended  | stops the agent, discards pending events                    | none                                    |
| Runner stopped (Ctrl-C, `SIGTERM`)      | stops each agent, tries each request once within 10 seconds | `failed` with `The runner was stopped`  |
| Second signal                           | exits 130 at once                                           | none: the lease ends the runs as `lost` |

Stopping sends `SIGTERM` to the agent's process group, `SIGKILL` 10 seconds later. Completion and events are retried on no answer, `408`, `429` or `5xx`, after 5, 10, 20, 40, then 60 seconds.

A `failure` is one line: `Could not <step> <what>: <reason>` for a runner step, `<Agent> exited with code <n>: <last stderr line>` or `<Agent> was stopped by <signal>` for the agent.

## Secrets

The runner masks every text it sends: known token prefixes, PEM blocks, `Bearer` and `Basic` values, URL credentials, values of names ending in `TOKEN`, `SECRET`, `KEY` or `PASSWORD`, and its secret variables' values. It then cuts messages and results to 4000 characters, failures to 500. The server stores what it receives as is.

## Environment variables

Blank counts as unset; values are trimmed.

| Variable                                         | Meaning                                                                   |
| ------------------------------------------------ | ------------------------------------------------------------------------- |
| `FACTORYDECK_URL`                                | the instance; the runner token is sent to this origin only                |
| `FACTORYDECK_RUNNER_TOKEN`                       | the runner token, used in place of a stored login for that origin         |
| `FACTORYDECK_RUNNER_NAME`                        | the runner name sent in `X-FactoryDeck-Runner`; default: the machine name |
| `JIRA_EMAIL`, `JIRA_API_TOKEN`, `LINEAR_API_KEY` | decide the `trackers` of the heartbeat                                    |

Each agent gets the runner's environment, the test stack's variables, and `FACTORYDECK_JOB_ID` and `FACTORYDECK_RUN_ID`. An argument (`<url>`, `--server`) wins over its variable. A missing or invalid variable prints one line naming it and exits 2.

## Exit codes

| Code  | Meaning                                                             |
| ----- | ------------------------------------------------------------------- |
| `0`   | success; `runner start` after a clean stop                          |
| `1`   | failure, such as a refused token                                    |
| `2`   | usage error: an argument, option or variable the command cannot use |
| `130` | interrupted; a runner exits 130 on a second signal                  |
