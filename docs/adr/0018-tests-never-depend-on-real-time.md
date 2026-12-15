# 0018. Tests never depend on real time; every component has stories

- Status: Accepted
- Date: 2026-12-05

## Context

FactoryDeck is built by agents working in parallel, each in its own worktree, on machines of very different speed: a laptop, a CI runner, a runner container sharing its host with other jobs. A test that sleeps a fixed time, or that asserts an upper bound on elapsed time, passes on a fast machine and fails on a slow or busy one. Each such failure stops a builder or sends it after a bug that is not there: the factory loses its autonomy.

The interface has the same need for proof without a person watching: a builder cannot look at a page, so every visual state must be rendered and checked by the suite.

## Decision

- No test or story depends on real time: no fixed wait and no upper bound on real elapsed time. A test waits for the event or the state, or moves a controlled clock (`TestClock`, `vi.useFakeTimers`). A story that checks something before a delayed answer holds that answer behind a gate the test opens (`src/ui/story-gate.ts`).
- Every component of `src/ui` has Storybook stories, one per state its spec names, rendered by the test suite and checked with axe-core.

## Consequences

- `scripts/check-real-time.ts`, run by `pnpm lint`, fails on a fixed wait or a time bound. When only real time can prove a behaviour, the line above declares it with `// real-time-ok: <why>`, and the reviewer refuses a reason that a gate or a clock could replace.
- A poll, and a fake program that waits to be killed, are allowed.
- `pnpm stress` runs the suite many times in a shuffled order, with every program a test starts waiting a random delay, to find the tests that still depend on speed. Its workflow runs on demand.
- Code under test takes an injectable clock or loader.
- `src/ui/stories.test.tsx` fails when a component has no stories; six slice files render every story with happy-dom in parallel, run its `play` function and fail on any axe violation. Colour contrast is not checked there, since happy-dom computes no colours.
- A story renders a small data set, so it stays within the test timeout on a slow runner.
- Components that fetch nothing make this cheap ([0017](0017-ui-without-a-chart-library.md)).
