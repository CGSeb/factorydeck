# 0008. PostgreSQL and Drizzle

- Status: Accepted
- Date: 2026-11-21

## Context

The first plan stored ingested sessions in a local SQLite file through `node:sqlite`. Before any data code was written, the choice was revisited: the data is relational (sessions, sub-agents, issues, pull requests, labels and their history), the figures come from aggregations a real query planner handles well, and tests need a database that behaves like production.

## Decision

- FactoryDeck stores its data in PostgreSQL, run by Docker Compose (`pnpm db:up` in development, a service beside the image in production). SQLite was dropped.
- Drizzle ORM is the query layer; the schema lives in `src/db/schema.ts`.
- drizzle-kit generates the migrations into `drizzle/`. A migration is never edited by hand: change the schema and run `pnpm db:generate --name <change>`.

## Consequences

- The choice later carried the team instance without a change of database (see [0001](0001-team-instance-fed-by-a-cli.md)): many CLIs and runners write to one server.
- The server applies pending migrations at start, before it answers any data route, under a PostgreSQL advisory lock so that several servers starting together apply them once.
- A failed migration leaves nothing half-applied: the server stops with `Migration failed: <message>` and none of that run's migrations stays applied.
- A migration renamed by a later regeneration (a branch rebased onto new migrations) is recognised by its hash and not run a second time.
- Tests run against scratch databases on a real PostgreSQL server, never mocks; each run takes a lease and drops what it created, and what dead runs left over is swept. CI runs a PostgreSQL 18 service.
- Developers need Docker to run the tests and the app; a single-file database to copy around is given up.
- Operators back up a PostgreSQL database, not a file. The secret key that encrypts tokens is not in it (see [0013](0013-secrets-encrypted-with-one-instance-key.md)).

See [Install](../guide/install.md).
