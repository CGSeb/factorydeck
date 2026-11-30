# Contributing to FactoryDeck

Thanks for your interest! FactoryDeck is a universal tool: read [AGENTS.md](AGENTS.md) for its design rules and conventions before you change it. In short, never hard-code a project, role, label or workflow step, and never commit real session data: use small synthetic examples.

## Setup

You need Node.js 24+, pnpm and Docker (or any PostgreSQL 16+ server).

```bash
cp .env.example .env    # then set POSTGRES_PASSWORD and DATABASE_URL
pnpm install
pnpm db:up              # PostgreSQL 18 in Docker, on 127.0.0.1:5434
pnpm db:migrate         # optional: pnpm start applies pending migrations itself
pnpm collect            # read issues and pull or merge requests from each project's git host
```

To use your own PostgreSQL server instead of Docker, set `DATABASE_URL` and skip `pnpm db:up`.

## Running it

- `pnpm dev` runs the API and the Vite dev server together: open `http://127.0.0.1:5173`, which reloads on UI changes and proxies `/api` to the API.
- `pnpm build` then `pnpm start` serves the built UI and the JSON API on `http://127.0.0.1:4317`. At start, the server applies the pending migrations of `drizzle/` before it answers any data route; `pnpm db:migrate` (drizzle-kit) stays for development, and takes no lock, so do not run it while a server starts.
- `pnpm build` then `pnpm demo [--port <n>]` serves synthetic sessions and issues on `http://127.0.0.1:4318`, in a `factorydeck_demo_<port>` database of its own. Use it to try a change, and for any screenshot.
- `pnpm storybook` opens the component catalogue on `http://127.0.0.1:6006`.

`pnpm collect` reads the repository of each project through `gh` or `glab`, with the project's token.

## Getting data in development

Neither `pnpm dev` nor `pnpm start` reads a session log. Two ways to get data:

- `pnpm demo`: synthetic sessions and issues.
- Your own sessions, through the CLI, as a developer sends them. With `pnpm dev` running and an account created:
  1. In the factory project, set `dashboard: url: http://127.0.0.1:5173` in its `docs/agents/factory.yml`.
  2. Run `pnpm cli login http://127.0.0.1:5173`. Until [#280](https://github.com/CGSeb/factorydeck/issues/280) is fixed, the approval URL it prints points at the API port, `4317`, which serves the last `pnpm build`: replace `4317` with `5173` in it before you open it.
  3. Run `pnpm cli push --server http://127.0.0.1:5173`, again whenever you want what is new.
  4. As a manager, add the project by its git remote on the Projects page.

## Checks

Run `pnpm check` before you open a pull request: format, lint, typecheck, tests and the Storybook build must all pass. `pnpm fix` formats and applies lint fixes.

Database tests create `factorydeck_test_<run>_<id>` databases and drop them. Those a killed or interrupted run leaves behind are dropped when a later run starts, at most 20 each time, and never while the process of the run that created them exists on this machine or its connection to the server is open (`src/test/scratch-runs.ts`). Several worktrees can run their tests on one server at once. Names without a run id are never dropped automatically.

## Database

Schema changes go in `src/db/schema.ts`, then `pnpm db:generate --name <change>` writes the migration to `drizzle/`. Never edit a generated migration.

## Commits

Commit messages follow `type: :gitmoji: Subject`, for example `feat: :sparkles: Add the cost-per-issue view`. A `commit-msg` hook checks them.

## Specs and product documentation

Each feature starts as a spec in its GitHub issue: a user story with testable acceptance criteria. [`docs/product`](docs/product/README.md) describes the product as it is; a change of what a user sees or of what a figure means updates its page there in the same pull request. The agent workflow that builds the issues is described in [`docs/agents`](docs/agents).
