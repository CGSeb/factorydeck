# Factory notes

What agents must know about this repository that `docs/agents/factory.yml` cannot say in one value. The factorydeck skills read each section below by its heading; keep the headings, and write « None. » under one with nothing to say.

## Checks

- The checks need a PostgreSQL 18 server at `DATABASE_URL`, from the environment or the root `.env`, dedicated to the checks and never the FactoryDeck instance's own database: every build migrates it to the main branch's schema, and the tests create and drop scratch databases on it. Its role needs `CREATEDB`, and the server `max_connections` of at least 300: parallel workers each run the suite, and every database test file opens its own scratch database. `pnpm db:ping` checks that it answers; `pnpm db:up` is one way to get one.
- `pnpm db:up` starts PostgreSQL 18 on `127.0.0.1:5434` and waits until it is healthy, and `pnpm db:migrate` brings its database up to date. Run both from the main checkout only, never from a worktree. A worktree links `.env` from the main checkout.
- A FactoryDeck runner gets that server from the test stack `compose.test.yaml` (`checks.services.stack`), started fresh for each job; it needs a Docker daemon in the runner. The stack also runs a Playwright browser server, named by `PLAYWRIGHT_WS_ENDPOINT`, which `pnpm shot` and `pnpm shift` use: a job installs no browser.
- Narrower checks while building: `pnpm vitest run <file>`, `pnpm typecheck`, `pnpm lint`. UI stories: `pnpm vitest run src/ui/stories` (runs the six slice files and the library check), and `pnpm build-storybook` (part of `pnpm check`).
- Schema changes go in `src/db/schema.ts`, then `pnpm db:generate --name <change>`; never edit a generated migration.

### Working on the runner

Applies to every builder, debugger and reviewer of a change in `cli/src/runner*`, `Dockerfile.runner` or `scripts/runner-*`. The agent may itself run inside a runner's job, with that runner's real URL and token in its environment: a second runner started with them replaces the first, and the job is lost.

- Run the tests from the root of the checkout or worktree: `pnpm vitest run cli/src/<file>`. From `cli/`, Vitest does not load `vitest.config.ts`, so the setup that removes the job's variables does not run. This also holds for a reviewer who runs the new tests against `main` in a temporary worktree.
- Reproduce and prove with the fixtures of `cli/src/test/` (`jobTest`, a fake server, fake agents), not with a real runner.
- When only a real runner can prove the work, start it against a local `pnpm demo` with a token made there, and remove the job's variables first: `env -u FACTORYDECK_URL -u FACTORYDECK_RUNNER_TOKEN -u FACTORYDECK_RUNNER_NAME …`. Never copy the runner's `.env` or its environment.
- A test helper that passes `process.env` on imports `cli/src/test/fake-context.ts`, or calls `clearJobEnvironment` (`src/test/job-environment.ts`) first.

### Proving work in the real app

- Prove on synthetic data, never on the person's sessions: `pnpm build`, then `pnpm demo [--port <n>]` (default port 4318). It recreates the `factorydeck_demo_<port>` database, writes the synthetic sessions of `src/demo/sessions.ts` and serves them; parallel workers each pick their own port. Screenshots of it can go in a pull request. A case the demo lacks goes in `src/demo/sessions.ts`, with its assertion in `src/demo/sessions.test.ts`.
- Screenshots: `pnpm shot <path> [--port <n>] [--width 1024,1280,2560] [--theme light|dark|both]` loads the page of the running demo in a headless Chromium at each exact width, waits for the network to settle, writes a full-page PNG per width and theme to `screenshots/` (git-ignored), and prints for each one whether the page overflows horizontally. `--out <file>` names a single shot. It fails with a clear message when the server does not answer: start `pnpm demo` first and wait for its port. One-time setup: `pnpm exec playwright install --with-deps chromium-headless-shell`. Do not use the Chrome tools for screenshots: Chrome runs on Windows, `resize_window` does not change its viewport from WSL, and a script injected there does not survive from one call to the next.
- A new page or panel: screenshot it at 1280 px and at 2560 px wide.
- Layout shift: `pnpm shift <path> [--port <n>] [--width 1280]` clicks each period pill of the page, then a sidebar link away and back, and records on every animation frame for about 2 s the top of the `h1`, the period pills and the first panel or table (only the `h1` and the pills across pages). A move before the data of the click has arrived prints `SHIFT` and fails the command; a move once it arrived is content that really changed (more or fewer rows) and prints `ok`. Paste its output in the pull request. Do not use the Chrome tools for this either.
- Start the server with a background command and stop it with the agent's own task stop; `pkill` is refused.

## Commits

Checked by the commit-msg hook (`scripts/check-commit-message.ts`): `type: :gitmoji: Subject`. Examples: `feat: :sparkles: …` for a feature, `fix: :bug: …`, `refactor: :recycle: …`, `test: :white_check_mark: …`, `docs: :memo: …`, `chore: :wrench: …`.

## Product context

None. Every source of `specs.product_context` is a file of this repository.

## Main branch protection

On, through the `main` ruleset on GitHub. `main` cannot be deleted or force-pushed, and changes reach it only through a pull request whose `Check` and `Audit` jobs of `.github/workflows/ci.yml` passed. No approving review is required, so the shipper can merge a pull request that the person's own account opened. A pull request whose required checks failed or have not finished cannot be merged: fix the cause, never work around the ruleset. The `SonarQube Cloud` job and its quality gate are not required: its findings are advice. It runs only on pushes to `main`, after a merge, and the tests measure coverage only there, so pull requests get no SonarQube analysis. A spec therefore never makes a SonarQube result on its pull request an acceptance criterion: a SonarQube clean-up is checked on `main` after the merge.

## Reviewer rules

- Nothing workflow-specific is hard-coded: no project, repository, path, role name, label, issue pattern or workflow step. It comes from user configuration, with defaults that work whatever coding agent the person uses. The one exception: the names factorydeck-skills itself writes (its agent descriptions, its `Work item:` line, `#<n>` and the tracker team's keys) are built into the code, as the built-in role and work item rules; every other workflow-specific value still comes from user configuration.
- No layout shift: a filter, a period or a page change does not move the header, the pills or the content that stays while data loads (see « Layout shift » under Proving work in the real app). A `useRefreshing` scope that would show one item's data on another item's page is a bug.
- Open each real-app screenshot and judge the layout, not only overflow: alignment with the top bar and the content column, and how the empty space falls at the widest width.
- A text may name a coding agent to describe it or compare agents; an instruction to the user (install, setup, next step) works whatever agent they use.
- No real session data, costs or project names in code, tests, fixtures or docs; only small synthetic examples.
- Data that matches no configuration rule is still counted, as "unassigned", never dropped.
- A change of what a user sees, can do, or of what a figure means updates its page in `docs/guide/` in the same pull request, in the guide's functional style: no pixel sizes, API routes, JSON, storage or rare edge cases (those live in the issue spec, the tests and the stories). A change of the runner protocol updates `docs/reference/runner-protocol.md`. A new technical decision worth explaining later gets an ADR in `docs/adr/`.
- Imports use the `.ts` extension, and only erasable TypeScript syntax is used (no enums, no namespaces).
- No test or story depends on how fast the machine is. A check made before a refresh, a retry or a delayed answer lands holds that answer behind a gate the test opens (`storyGate` and `heldAfterFirst` in `src/ui/story-gate.ts` for stories), or advances an injected clock (`cli/src/test/test-clock.ts` for the runner); it never relies on a short real timer not having fired yet. A check that something stays, or that nothing happens, waits for an event that proves time passed in the code under test (`afterRefreshes` waits for more calls of a loader), never for a fixed `setTimeout`. A fake program signals each step it reached (a line it prints, a file it touches) and the test waits for that signal. A short real delay is left only where nothing observable exists, declared with `// real-time-ok:` (see AGENTS.md). Refuse a new `// real-time-ok:` exception whose reason does not show why only real time can prove the behaviour: a wait for an event, a state or a clock the test controls is not a reason, and neither is a test that is merely slow or flaky without it.
- A story renders a small data set, a few dozen rows at most: each story renders and runs axe within the 5-second test timeout on a slower CI runner. A case that needs hundreds of items is proven by a unit test of the logic the component calls, not by a story. Exception: a story the spec asks for in so many words keeps the size the spec gives, as long as it stays well within that timeout; the builder states its measured time in the pull request body, and the reviewer does not raise its size as a finding.
