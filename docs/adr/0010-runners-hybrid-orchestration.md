# 0010. Runners: the server orchestrates, the runner runs the factory

- Status: Accepted
- Date: 2026-12-01

## Context

Until then, a person started the factory by hand from their own terminal. The team wanted to build issues on one or several machines, driven from the site, and to watch them like any other job. Machinist, an MIT-licensed control plane that runs nothing itself and hands work to dial-out runners with slots and labels, was studied as a model.

Three options were weighed:

- A: the runner launches `/build-feature` over the queue as a black box. Rejected: the server would not know which issue runs where, nor respect blockers or runner labels.
- B: the server runs the whole pipeline (worker, review, score, merge) itself. Rejected: it would duplicate build-feature and drift from it.
- C, hybrid: chosen.

## Decision

- The server orchestrates: it picks ready issues, respects blockers, free slots and runner labels, and hands one job, "build issue #N", to a runner that claims it (see [0011](0011-runner-protocol.md)).
- The runner, `factorydeck runner start` in the CLI, runs the factorydeck-skills skill for that one issue (build-feature, or fix-bug for a bug) headless, in its own clone.
- The agent runs with full permissions. The condition: runners run only in a container or a virtual machine, from the official runner image.
- The server sends no command and no prompt: the prompts are fixed in the CLI and built from the job.

## Consequences

- The factory's logic stays in factorydeck-skills; FactoryDeck adds queueing, placement and visibility.
- Each slot works in its own clone of the project; a project's test stack, from `factory.yml`, is started before each run and removed after it.
- An agent exiting with code 0 shows as `Finished`, never `Succeeded`: the issue's stage stays the truth about whether it was built.
- An agent stopped by a usage limit pauses its run and resumes the same agent session when the limit resets.
- Automatic dispatch came later as a further phase: per-project toggles queue ready features and bugs on their own.
- An instance can only choose which issue a runner builds, not what it runs; the agent itself still acts without asking, so a runner's machine holds nothing else of value.
- Operating runners (images, tokens, Docker access for test stacks) is now part of running FactoryDeck.

See [Run a runner](../guide/runner.md) and [Jobs](../guide/pages/jobs.md).
