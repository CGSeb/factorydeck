# 0005. Derived state is computed when read

- Status: Accepted
- Date: 2026-11-21

## Context

Much of what FactoryDeck shows is not collected as such but derived: an issue's stage, how long it stayed in each stage, a bug's versions, whether a session is working or waiting. The facts behind them (labels and their history, pull requests, close and reopen events, the time of a session's last record and whether its turn ended) are collected from the CLI and the git host.

Storing the derived values would need every writer to keep them in step, and a change of definition would need a migration of old rows. Definitions do change: rules are edited in the UI ([0003](0003-universal-by-design.md)), and stage rules grew over time.

## Decision

Derived state is never stored. It is computed from the collected facts each time it is read.

- An issue's stage takes the first that applies: a merged pull request, then closed, then by label `blocked`, `needs_spec`, `review`, `working`, `ready`, then open. A merge yields one of three merged stages, by whether and how a person stepped in.
- The time an issue spent in each stage is replayed from its label history; a merge at the same moment as a label change wins.
- A bug's versions are rebuilt from its close and reopen events.
- A session is working or waiting by whether its turn ended, and inactive once no record arrived within the inactivity threshold.

## Consequences

- The collected facts are the single source of truth. Two pages never disagree because one read a stale stored value.
- A definition can change with no migration, and the change applies to all past data at once.
- Roles, work items and the project of a session are resolved the same way ([0004](0004-project-identified-by-its-git-remote.md)).
- Each request pays for the computation. Queries must stay fast on a team's whole history, and heavy derivations are a cost to watch.
- Past figures can move after a rule or definition change. There is no frozen snapshot of what a page showed last week.
- The stage rules are user-facing: see [Concepts](../guide/concepts.md).
