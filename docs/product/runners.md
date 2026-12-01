# Runners and jobs

A **runner** is a machine whose CLI tells the instance it is alive and ready to run coding agents. A **job** is an issue of a project that the instance hands to a runner to build, with the **runs** that tried it and the **events** each run saw. This page describes how to start a runner, the stored data and the route a runner calls; nothing about them is shown on screen yet.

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

## The heartbeat

`POST /api/cli/runner/heartbeat`, with the token of a CLI connection, records the runner of that connection and answers `200` `{ "runnerId": <id>, "heartbeatSeconds": 30 }`, the number of seconds until the next heartbeat. It counts as a use of the connection.

The body is `{ "instance": "<id>", "start": true, "version": "<cli version>", "agents": ["claude-code", …], "labels": ["gpu", …], "slots": <n> }`. A runner process sends `"start": true` on its heartbeats until the first one that answers `200`, and no `start` after that.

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
