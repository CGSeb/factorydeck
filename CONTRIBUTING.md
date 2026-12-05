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

To use your own PostgreSQL server instead of Docker, set `DATABASE_URL` and skip `pnpm db:up`. `pnpm db:ping` checks that it answers: it prints nothing when it does, and names its host and port when it does not.

## Running it

- `pnpm dev` runs the API and the Vite dev server together: open `http://127.0.0.1:5173`, which reloads on UI changes and proxies `/api` to the API.
- `pnpm build` then `pnpm start` serves the built UI and the JSON API on `http://127.0.0.1:4317`. At start, the server applies the pending migrations of `drizzle/` before it answers any data route; `pnpm db:migrate` (drizzle-kit) stays for development, and takes no lock, so do not run it while a server starts.
- `pnpm build` then `pnpm demo [--port <n>]` serves synthetic sessions and issues on `http://127.0.0.1:4318`, in a `factorydeck_demo_<port>` database of its own. Use it to try a change, and for any screenshot.
- `pnpm storybook` opens the component catalogue on `http://127.0.0.1:6006`.

`pnpm shot` and `pnpm shift` launch a local Chromium. With `PLAYWRIGHT_WS_ENDPOINT` set, as in a job of a runner, they use that Playwright browser server (the one of `compose.test.yaml`) instead and open the app at `host.docker.internal`, and `pnpm demo` and `pnpm dev` listen on `0.0.0.0` so that it reaches them.

`pnpm collect` reads the repository of each project through `gh` or `glab`, with the project's token.

## Getting data in development

Neither `pnpm dev` nor `pnpm start` reads a session log. Two ways to get data:

- `pnpm demo`: synthetic sessions and issues.
- Your own sessions, through the CLI, as a developer sends them. With `pnpm dev` running and an account created:
  1. In the factory project, set `dashboard: url: http://127.0.0.1:5173` in its `docs/agents/factory.yml`.
  2. Run `pnpm cli login http://127.0.0.1:5173`.
  3. Run `pnpm cli push --server http://127.0.0.1:5173`, again whenever you want what is new.
  4. As a manager, add the project by its git remote on the Projects page.

## Checks

Run `pnpm check` before you open a pull request: format, lint, typecheck, tests and the Storybook build must all pass. `pnpm fix` formats and applies lint fixes.

Database tests create `factorydeck_test_<run>_<id>` databases and drop them. Those a killed or interrupted run leaves behind are dropped when a later run starts, at most 20 each time, and never while the process of the run that created them exists on this machine or its connection to the server is open (`src/test/scratch-runs.ts`). Several worktrees can run their tests on one server at once. Names without a run id are never dropped automatically. A test file reuses its scratch databases between its tests: `createTestDatabase()` hands out one the file already created, once its previous test has closed it, after emptying every table of the `public` schema and restarting the sequences. A test that changes the schema of its database (a function, a trigger, a column) passes `fresh: true`, to `createTestDatabase`, `authHarness` or `useHarness`, and gets a new database that is dropped when it closes.

## Stress tests

`pnpm stress` finds the tests that depend on the speed of the machine. It runs the whole suite 10 times in a row, each time in a shuffled order, with every executable a test writes and starts (a fake `docker`, `dockerd`, coding agent or git host CLI, shell or Node, inline ones included) waiting a random 0 to 500 ms before it acts, and each of its signal traps too. The vitest test timeout is 60 s. It needs the same PostgreSQL server as `pnpm check`.

- `pnpm stress --runs <n>` sets the number of runs, a whole number of at least 1.
- Each run prints its seed. The delay of a call comes from the seed, the test's full name, the program's name and the call's index in that test, so `pnpm stress --runs 1 --seed <seed>` replays a run with the same delays and order, whatever the order of the workers. `--seed <seed>` (a whole number of at least 0) is the seed of the first run.
- Every run happens even after a failure. The command then prints each failed test with the number of runs it failed in and their seeds, and exits with 1 (0 when nothing failed). A bad option prints a usage error and exits with 2.
- Without `pnpm stress`, no delay is added: `pnpm test` and `pnpm check` are unchanged.

Fix a test it finds in its cause (wait for the event, not for the time); never skip it, retry it or lengthen a real wait. The `Stress` workflow (`.github/workflows/stress.yml`) runs `pnpm stress` on the main branch every night, and on demand from the Actions tab with the number of runs as an input. A failure turns the run red and its job summary lists the failed tests; it opens no issue.

## Database

Schema changes go in `src/db/schema.ts`, then `pnpm db:generate --name <change>` writes the migration to `drizzle/`. Never edit a generated migration.

## Releasing the instance

Pushing a tag `v<version>` runs the `Release image` workflow: `pnpm check`, then the image for `linux/amd64` and `linux/arm64`, published to `ghcr.io/<owner>/<repository>`. A stable version is tagged `<version>`, `<major>.<minor>` and `latest`, so push stable tags in version order; a version holding `-` is tagged `<version>` only. The CLI has its own releases, tagged `cli-v<version>`, which also publish the runner image, `ghcr.io/<owner>/<repository>-runner` ([Releasing the CLI](docs/product/cli.md#releasing)).

1. Raise `version` in the root `package.json`. A version holding `+` is refused.
2. Bump `GH_VERSION` and `GLAB_VERSION` in the `Dockerfile` when needed: Dependabot cannot update build arguments. The build checks each download against the checksums file of its release.
3. Merge, then push the tag `v<version>`. A tag that does not match the version fails. The workflow does not check which branch the tag is on: tag the merged commit.
4. The first time, make the package public: in the settings of the GHCR package, change its visibility to public.

## Commits

Commit messages follow `type: :gitmoji: Subject`, for example `feat: :sparkles: Add the cost-per-issue view`. A `commit-msg` hook checks them.

## Specs and product documentation

Each feature starts as a spec in its GitHub issue: a user story with testable acceptance criteria. [`docs/product`](docs/product/README.md) describes the product as it is; a change of what a user sees or of what a figure means updates its page there in the same pull request. The agent workflow that builds the issues is described in [`docs/agents`](docs/agents).
