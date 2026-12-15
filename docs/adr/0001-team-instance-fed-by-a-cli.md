# 0001. A team instance fed by a CLI

- Status: Accepted
- Date: 2026-11-27

## Context

Before milestone 2.0, FactoryDeck was a local tool for one person: the server read session logs from its own disk. A team could not share it, since each developer's logs stay on their machine.

The team needs one dashboard that every developer feeds without thinking about it, that works with more than one coding agent, and that keeps as little of each session as it can ([0002](0002-figures-not-conversations.md)). An MCP server was considered as the feeding channel and rejected for a command-line tool.

## Decision

- FactoryDeck is a hosted instance for a team: a Docker image and PostgreSQL.
- A CLI, `factorydeck`, runs on each developer's machine. It reads the agents' session logs there and pushes normalized records to the instance, never the raw logs. The server reads no session log.
- The CLI has one reader per log format (Claude Code and Codex today), so another agent is added as one more reader.
- Pushes are triggered by each agent's own hook after a turn, plus an optional OS scheduler task, and every push catches up all agents.
- Direct local ingestion is gone, and data of the local version is not migrated.

## Consequences

- Sessions reach the dashboard only from machines where the [CLI](../guide/cli.md) is logged in.
- The server keeps, per log, how far it was read, the reader state and the parser version. The CLI asks for them and sends only what is new; a shorter or replaced log is read again from the start.
- A newer parser version makes the CLI resend a log from the start, and that resend replaces what the server stored for it. A CLI newer than the instance sends nothing until the instance is updated.
- The server never deletes data because its log vanished: developers change or wipe their machines, and the figures must outlive them.
- A hook push runs in the background and returns at once. One that comes within a short window of the last push waits for the window to close, and a lock file lets only one push run at a time.
- `factorydeck dashboard set` stores, on one machine only, an instance that replaces the committed `dashboard.url` of a project.
- The CLI and the server ship on their own schedules ([0019](0019-image-and-cli-released-separately.md)); projects are matched by git remote ([0004](0004-project-identified-by-its-git-remote.md)).
