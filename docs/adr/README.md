# Architecture decision records

Each file records one technical decision: the context, what was decided, and what it costs. The guide says what FactoryDeck does; these records say why it is built this way.

- One decision per file, named `NNNN-short-title.md` (`0001-hono-and-vite-without-nest.md`), numbered in order.
- A record is never rewritten once accepted. A new decision that replaces it gets its own record, and the old one's status becomes `Superseded by NNNN`.

## Template

```markdown
# NNNN. Title

- Status: Accepted | Superseded by NNNN | Deprecated
- Date: YYYY-MM-DD

## Context

The problem and the forces at play.

## Decision

What was chosen.

## Consequences

What becomes easier, what becomes harder, what we gave up.
```

## Records

| Record                                                  | Decision                                                      |
| ------------------------------------------------------- | ------------------------------------------------------------- |
| [0001](0001-team-instance-fed-by-a-cli.md)              | A team instance fed by a CLI                                  |
| [0002](0002-figures-not-conversations.md)               | Store figures and labels, not conversations                   |
| [0003](0003-universal-by-design.md)                     | Universal by design                                           |
| [0004](0004-project-identified-by-its-git-remote.md)    | A project is identified by its git remote                     |
| [0005](0005-derived-state-computed-on-read.md)          | Derived state is computed when read                           |
| [0006](0006-serenity-report-is-the-contract.md)         | The serenity report is the contract with factorydeck-skills   |
| [0007](0007-node-type-stripping-hono-vite-react.md)     | Node type stripping, Hono and Vite, no NestJS                 |
| [0008](0008-postgresql-and-drizzle.md)                  | PostgreSQL and Drizzle                                        |
| [0009](0009-refresh-by-polling.md)                      | The dashboard refreshes by polling                            |
| [0010](0010-runners-hybrid-orchestration.md)            | Runners: the server orchestrates, the runner runs the factory |
| [0011](0011-runner-protocol.md)                         | The runner protocol                                           |
| [0012](0012-one-instance-per-organisation.md)           | One instance per organisation                                 |
| [0013](0013-secrets-encrypted-with-one-instance-key.md) | Secrets are encrypted with one instance key                   |
| [0014](0014-writes-to-the-git-host-only-on-request.md)  | FactoryDeck writes to the git host only when a person asks    |
| [0015](0015-issue-trackers-beside-the-git-host.md)      | Issues on Linear or Jira, code on the git host                |
| [0016](0016-notifications-through-an-outbox.md)         | Notifications go through an outbox                            |
| [0017](0017-ui-without-a-chart-library.md)              | A UI without a chart library                                  |
| [0018](0018-tests-never-depend-on-real-time.md)         | Tests never depend on real time                               |
| [0019](0019-image-and-cli-released-separately.md)       | The image and the CLI are released separately                 |
| [0020](0020-functional-guide-and-adrs.md)               | A functional guide and ADRs instead of a living spec          |
| [0021](0021-runner-updates-agent-clis-on-start.md)      | The runner updates its agent CLIs on every start              |
