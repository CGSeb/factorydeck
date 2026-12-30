# Runners

The Runners page shows the machines that run your [jobs](jobs.md): which are online, what each one is building and how many free slots the fleet has. A manager also manages runner tokens and chooses which projects each runner takes.

## What a runner is

A **runner** is a machine where the factorydeck CLI waits for jobs and runs a coding agent on them. It reports which agents it can run (Claude Code, Codex), its labels (such as `gpu`) and its **slots**: how many jobs it runs at once. A runner takes a queued job only when it runs the job's agent (every agent of its roles, for a project with [one agent per role](../runner.md#one-agent-per-role)), holds every runner label the project asks for, takes the job's project, and has a free slot.

A runner lets its agents run every command without asking. Run it only in a container or a virtual machine. To set one up, see [Run a runner](../runner.md).

A runner tells the instance it is alive every 30 seconds. It is **online** while it was heard from less than 90 seconds ago, and **not responding** after that. A job whose runner stops responding fails about 10 minutes later, with `Runner <name> stopped responding`; it is not run again on its own.

## What you see

- The header: `<online> online · <total> runners`, and `Slots in use · <busy> of <slots>` with one bar segment per slot of the fleet.
- One card per runner, online ones first, then by name. Each card shows:
  - its name, and the account of its CLI login, or `<token name> (token)` for a runner that uses a runner token;
  - `Online` or `Not responding`, with when it was last heard from;
  - one box per job it runs, linked to the job, with how long it has run, or `Paused` or `Cancelling…`;
  - its free slots (`2 of 3 slots free`, `All 3 slots busy`);
  - `Agents`, `Labels`, `Projects` (the projects it takes; `Own choice` when it was set for this runner alone) and `Version`, with `Update available` when a newer CLI is published.
- A not-responding runner's card is dimmed.
- With no runner yet, the commands to start one.

## Runner tokens

A **runner token** lets a manager connect any number of runners with one secret in their environment, instead of running `factorydeck login` and approving a code on each machine. A runner token reaches only what a runner needs. It never expires: revoking it, or deactivating the manager who created it, disconnects every runner that uses it.

Only managers see the `Runner tokens` section. It lists each token with its projects, who created it, when it was created and last used, and how many of its runners are online.

## Allowed projects

A runner takes jobs only from its **allowed projects**:

- a runner that logged in with the CLI takes every project, unless a manager picks some;
- a runner of a token takes the token's projects (all projects by default), unless a manager picks others for that runner alone.

A change counts from the runner's next job: runs under way go on. Jobs are still queued whether or not a runner takes their project; the Jobs page then says `Waiting for a runner that takes <project>`.

## What you can do

Every member, dev or manager, can read the page and open a job from a runner's card. A manager can also:

- **Create a token**: `New token`, a name, and `All projects` or `Selected projects`. The token is shown once: copy it, with the `FACTORYDECK_URL` and `FACTORYDECK_RUNNER_TOKEN` lines for the runner's `.env`.
- **Edit projects** of a token or of one runner. For a runner of a token, `Same as its token` removes the runner's own choice.
- **Revoke** a token. Every runner that uses it stops.
- **Remove** a runner that is not responding and holds no job. Only its card goes: the machine stays logged in, and the runner comes back if it asks for work again. Its own choice of projects does not come back.

## How to read the figures

| Figure                 | What it means                                                   |
| ---------------------- | --------------------------------------------------------------- |
| Online                 | Runners heard from in the last 90 seconds.                      |
| Slots in use           | Jobs running across all runners, out of the sum of their slots. |
| Slots free             | The runner's slots minus the jobs it runs now.                  |
| Runners online (token) | Runners of that token that are online.                          |
| Last used (token)      | The last time a runner used the token.                          |
| Update available       | The runner's CLI is older than the latest published version.    |

## See also

- [Jobs](jobs.md)
- [Run a runner](../runner.md)
- [Projects](../admin/projects.md): runner labels and automation settings.
- [Runner protocol](../../reference/runner-protocol.md)
