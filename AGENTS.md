# FactoryDeck

Self-hosted team dashboard for an AI agent software factory, fed by the CLI in `cli/`. See `README.md`.

## Universal by design

FactoryDeck is a public tool for anyone's projects and sessions. It reads only the projects where the factorydeck-skills factory is installed (`docs/agents/factory.yml` at the project root); every other session is skipped.

- Never hard-code a project, repository, path, role name, label, issue pattern or workflow step. Anything workflow-specific comes from user configuration, with sensible defaults that work on any project where the factory is installed. The one exception: the names factorydeck-skills itself writes (its agent descriptions, its `Work item:` line, `#<n>` and the tracker team's keys) are built into the code, as the built-in role and work item rules; every other workflow-specific value still comes from user configuration.
- Never ship real session data, costs or project names in code, tests, fixtures or docs: use small synthetic examples.
- Inside a factory project, data that does not match the configuration is still counted (as "unassigned"), never dropped.

## Conventions

- Stack: TypeScript run directly by Node 24.5+ (type stripping), pnpm, zod, vitest, oxlint (type-aware), prettier. PostgreSQL 18 in Docker Compose (`pnpm db:up`), Drizzle ORM and drizzle-kit migrations in `drizzle/`, configuration from the root `.env` (`src/config/env.ts`). UI in React, bundled by Vite, whose configuration is `scripts/vite-config.ts` (there is no root `vite.config.ts`); React Router for client routes; charts are plain HTML and CSS components in `src/ui/components/`, with no chart library.
- Code, comments, commits and docs are in English.
- Imports use the `.ts` extension; only erasable TypeScript syntax (no enums, no namespaces).
- Every component of `src/ui` has Storybook stories (`<Component>.stories.tsx`), one per state the issue's spec or the guide names. Interactions go in `play` functions. `src/ui/stories.test.tsx` checks that every component has stories; the six files `src/ui/stories-1-of-6.test.tsx` to `src/ui/stories-6-of-6.test.tsx`, with their helper `src/ui/stories-slice.tsx`, render every story with happy-dom (each file one slice of the story files, run in parallel), run its `play`, and fail on any axe-core violation. Colour contrast is not checked there (happy-dom computes no colours): check it in Storybook. `pnpm storybook` opens the catalogue on `127.0.0.1:6006`.
- No test depends on real time: no fixed wait (`setTimeout(resolve, n)`, `await setTimeout(n)` from `node:timers/promises`, a shell `sleep` in a fake program) and no upper bound on real elapsed time (`Date.now()` or `performance.now()` compared with `toBeLessThan`). Wait for the event or the state, or move the controlled clock (`TestClock`, `vi.useFakeTimers`). A poll (a wait inside a loop that checks again) and a fake program that waits to be killed are fine. `scripts/check-real-time.ts`, run by `pnpm lint`, fails on the rest; when only real time can prove the behaviour, declare it with `// real-time-ok: <why>` on the line above. A story or test never races a real timer either: a check made before a refresh or a delayed answer lands holds that answer behind a gate the test opens (`src/ui/story-gate.ts`), and a check that something stays waits for more refreshes, not for a fixed delay.
- A job run by a FactoryDeck runner inherits that runner's real `FACTORYDECK_URL` and `FACTORYDECK_RUNNER_TOKEN`. Never start a runner with them (`factorydeck runner start`, `pnpm cli runner start`, `scripts/runner-start.sh`, the runner image): it registers under the same name, takes the place of the runner doing the job, and ends that job as `Runner … was restarted`. Prove runner work with the fake server and fake agents of `cli/src/test/`, and run every test from the repository root (`pnpm vitest run cli/src/<file>`), never from `cli/`. See « Working on the runner » in `docs/agents/factory-notes.md`.
- No layout shift: content that stays on screen does not move while data loads. A page loads through `useRefreshing` (`src/ui/skills-api.ts`), whose required `scope` keeps the last data on screen while a filter or period reloads (a constant for a list page, the item's identity for a detail page). A `PageHeader` whose summary is still loading gets `pending`, so the title, summary line and period pills sit at the same place on every page. Controls built from loaded data (filter counts, options) stay mounted with their last values while new data loads.
- Documentation: `docs/guide/` is the functional guide (what a user sees, can do, and what each figure means), kept short: no pixel sizes, routes, JSON or storage, which live in the issue spec, the tests and the stories. A change of what a user sees updates its guide page in the same pull request. `docs/reference/runner-protocol.md` is the runner ↔ server contract. `docs/adr/` records technical decisions.
- Run `pnpm check` before declaring work done: format, lint, typecheck and tests must all pass. On a pull request, CI runs it once; the release workflows run it again only for a tag or a manual run.
- Commit messages: `type: :gitmoji: Subject` (checked by a `commit-msg` hook).
- Never edit a generated migration: change `src/db/schema.ts` and run `pnpm db:generate --name <change>`.

## Agent workflow

Specs, labels, checks, models and merge policy for agents: `docs/agents/factory.yml`; notes on checks, proofs and commits, and the rules for the reviewer: `docs/agents/factory-notes.md`. Git host commands: `docs/agents/git-host.md`.
