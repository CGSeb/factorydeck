# Contributing to FactoryDeck

Thanks for your interest! FactoryDeck is a universal tool: read [AGENTS.md](AGENTS.md) for its design rules and conventions before you change it. In short, never hard-code a project, role, label or workflow step, and never commit real session data: use small synthetic examples.

## Setup

Two ways: everything in Docker, or Node.js and pnpm on your machine.

### In Docker

You need Docker Engine and its Compose plugin only (Docker Desktop includes both), on Linux, macOS, or Windows with the clone inside the WSL2 file system (not on `/mnt/c`, where the container does not see file changes).

```bash
cp .env.example .env    # then set POSTGRES_PASSWORD
docker compose up -d    # PostgreSQL and the dev server, in the background
docker compose logs app # what pnpm dev prints, the setup code included
```

Once the log shows `Local: http://127.0.0.1:5173/`, open it: the app service runs `pnpm dev`, which reloads the page on a UI change and restarts the API on a server change. The first start builds the image and installs the dependencies, so it takes a few minutes; later starts take seconds and need no network while the dependencies are unchanged.

- **A command**: `docker compose exec app pnpm <script>`, for any script below: `check`, `fix`, `test`, `build`, `db:generate`, `db:migrate`, `collect`, `account:reset-link`, and the others. The files it writes into the checkout (a migration, formatted files, `dist/`) belong to you.
- **The demo and Storybook**: `docker compose exec app pnpm demo` (after `docker compose exec app pnpm build`) is on `http://127.0.0.1:4318`, and `docker compose exec app pnpm storybook` on `http://127.0.0.1:6006`. Only those ports are published: a `pnpm demo --port` other than 4318 is not reachable from your machine.
- **After a change of `package.json` or `pnpm-lock.yaml`** (a pull): `docker compose restart app`. To add or remove a dependency: `docker compose exec app pnpm add <package>` or `docker compose exec app pnpm remove <package>`. The app service runs `pnpm install --frozen-lockfile` at each start; when it fails, the service stops with pnpm's error in `docker compose logs app`, and Docker starts it again.
- **When the page does not answer**: read `docker compose logs app`. A server that stops at start (a failed migration, an invalid value in `.env`) prints its message there, and Docker restarts the service.
- **Stop**: `docker compose down` (or `pnpm db:down`) stops both services and keeps the data, the database and the installed dependencies. Until then, both come back when Docker restarts.

Inside the app service, `DATABASE_URL` points to the database service, built from `POSTGRES_USER`, `POSTGRES_PASSWORD` and `POSTGRES_DB`; the `DATABASE_URL` of `.env` is ignored there, and the other variables apply as with `pnpm dev`. The database is the one `pnpm db:up` starts, with the same data. The app service publishes 5173, 4318 and 6006 on `127.0.0.1` only, so it cannot run while `pnpm dev`, `pnpm demo` or `pnpm storybook` runs on your machine. The container has its own `node_modules`. No pnpm command in it runs install scripts (the root `prepare` and the dependencies' `postinstall`), so none writes a git hook: commit from your machine.

### With Node.js

You need Node.js 24.5+, pnpm and Docker (or any PostgreSQL 16+ server).

```bash
cp .env.example .env    # then set POSTGRES_PASSWORD and DATABASE_URL
pnpm install
pnpm db:up              # PostgreSQL 18 in Docker, on 127.0.0.1:5434 (the database service only)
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

## README images

The README opens on a demo video. GitHub plays a video in a README only from an upload (a `https://github.com/user-attachments/assets/…` URL), never from a file of the repository, so the video is not in the repository. To replace it, drag the new MP4 (at most 10 MB) into any comment box on GitHub, copy the URL it inserts without posting the comment, and put it in place of the old URL in `README.md`, alone on its line.

`pnpm shot` takes `--scale <n>` (the device scale factor, a positive integer, 1 by default), `--reduced-motion` (the browser asks for reduced motion) and `--viewport-only` (captures exactly the width × height asked for, instead of growing the viewport to the page's height).

The banner (`docs/assets/banner-light.svg`, `banner-dark.svg`) and `social-preview.svg` carry the resolved colours of `src/ui/design/tokens.css` and `theme-dark.css`, and embed the latin file of `@fontsource-variable/albert-sans` as a base64 `@font-face`, so they render the same on GitHub with no external request. After a change of `social-preview.svg`, `pnpm social-preview` renders `docs/assets/social-preview.png` (1280 × 640) with the Playwright browser of `pnpm shot`, and fails when it is over the 1 MB GitHub accepts; upload it by hand in the repository's settings, under Social preview.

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

Pushing a tag `v<version>` runs the `Release image` workflow: `pnpm check`, then the image for `linux/amd64` and `linux/arm64`, published to `ghcr.io/<owner>/<repository>`. A stable version is tagged `<version>`, `<major>.<minor>` and `latest`, so push stable tags in version order; a version holding `-` is tagged `<version>` only. The CLI has its own releases, tagged `cli-v<version>`, which also publish the runner image, `ghcr.io/<owner>/<repository>-runner` ([Releasing the CLI](#releasing-the-cli)).

1. Raise `version` in the root `package.json`. A version holding `+` is refused.
2. Bump `GH_VERSION` and `GLAB_VERSION` in the `Dockerfile` when needed: Dependabot cannot update build arguments. The build checks each download against the checksums file of its release.
3. Merge, then push the tag `v<version>`. A tag that does not match the version fails. The workflow does not check which branch the tag is on: tag the merged commit.
4. The first time, make the package public: in the settings of the GHCR package, change its visibility to public.

## Releasing the CLI

`cli/package.json` holds the version. Pushing a tag `cli-v<version>` runs the `Release CLI` workflow (`.github/workflows/release-cli.yml`): `pnpm check`, the pack test on Node 22, then `npm publish --provenance` through npm Trusted Publishing, with no token. A version holding `-` (`1.3.0-beta.1`) goes to the `next` dist-tag, any other to `latest`. The workflow fails when the tag does not match the version of `cli/package.json`, or when that version is already on npm.

Its `Runner image` job then builds `Dockerfile.runner` for `linux/amd64` and `linux/arm64`, with the CLI packed at the same commit, and publishes it to `ghcr.io/<owner>/<repository>-runner`, tagged like the instance image. A pull request that touches `cli/`, `src/cli-ingest/`, `Dockerfile.runner`, `.dockerignore` or `deploy/runner/` runs a dry run of both, without publishing; so does a manual run from the Actions tab.

1. Raise `version` in `cli/package.json` and merge.
2. Push the tag, for example `git tag cli-v1.2.0 && git push origin cli-v1.2.0`.
3. The first time, make the `factorydeck-runner` package public and link it to the repository in its package settings.

## Commits

Commit messages follow `type: :gitmoji: Subject`, for example `feat: :sparkles: Add the cost-per-issue view`. A `commit-msg` hook checks them.

## Specs and documentation

Each feature starts as a spec in its GitHub issue: a user story with testable acceptance criteria. Once built, the precise behaviour lives in the tests and the Storybook stories.

- [`docs/guide`](docs/README.md) is the functional documentation: what each page shows, what a user can do and what each figure means. A change of what a user sees updates its page in the same pull request. Keep it short: no pixel sizes, API routes, JSON or storage.
- [`docs/reference/runner-protocol.md`](docs/reference/runner-protocol.md) is the contract between the runner and the server, which are released separately.
- `docs/adr/` records the technical decisions and why they were taken.

The agent workflow that builds the issues is described in [`docs/agents`](docs/agents).
