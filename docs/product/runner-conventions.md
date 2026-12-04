# Runner and CLI conventions

The rules the runner and the `factorydeck` CLI follow wherever a case comes back: a value left empty, a run that ends early, a step that fails, a secret in an output. A spec, a build or a review that meets one of these cases follows the rule here instead of choosing again. A new feature that needs a different rule says so in its spec. [Runners and jobs](runners.md) and [The CLI](cli.md) give the details of each command and route; this page only gathers what they share.

[Not settled yet](#not-settled-yet) lists the cases where the CLI does not follow one rule today: a spec that meets one of them settles it.

## Environment variables

- An empty or blank value counts as unset, and a value is trimmed before use. The runner token variables (`FACTORYDECK_URL`, `FACTORYDECK_RUNNER_TOKEN`, `FACTORYDECK_RUNNER_NAME`) and the agents' folders (`CLAUDE_PROJECTS_DIR`, `CODEX_SESSIONS_DIR`, `CLAUDE_CONFIG_DIR`, `CODEX_HOME`) follow it ([Runner tokens](cli.md#runner-tokens)).
- A command argument or option comes before the variable that sets the same thing: a `<url>` argument or `--server` comes before `FACTORYDECK_URL` ([`runner start`](cli.md#factorydeck-runner-start-url)).
- A missing or invalid value that stops a command prints one line naming the variable and what it needs, such as `Set FACTORYDECK_URL with FACTORYDECK_RUNNER_TOKEN.`, and exits 2, like any other usage error.
- The runner gives each agent `FACTORYDECK_JOB_ID` and `FACTORYDECK_RUN_ID`; they are always the runner's own values.

## Exit codes

Every command exits 0 on success, 1 on a failure, 2 on a usage error (an argument, an option or a variable it cannot use) and 130 when interrupted ([Help and exit codes](cli.md#help-and-exit-codes)). `runner start` exits 0 after a clean stop.

## Processes

- The runner starts the agent and its git commands in a process group of their own. Stopping one sends `SIGTERM` to the whole group, then `SIGKILL` 10 seconds later if it is still running ([How a runner runs a job](runners.md#how-a-runner-runs-a-job)).
- The Docker commands of a job's test stack and of the leftover cleanup (`docker info`, `docker compose version`, `docker compose port`, `config --services`, `ps`, `ls`) have 30 seconds each, measured by the runner from their start; at 30 seconds their process group gets `SIGTERM`, then `SIGKILL` 10 seconds later if it still runs. `up` has 5 minutes, stopped the same way. `down` has 2 minutes, after which it is left running ([How a runner runs a job](runners.md#how-a-runner-runs-a-job)).
- When the CLI exits, it sends `SIGTERM` to every process group it still runs.
- A run has no time limit as a whole; an agent that prints nothing for 30 minutes is stopped, and its run ends `idle`.

## How a run ends

| End                                                             | What happens to the run                                                              | What is completed                                |
| --------------------------------------------------------------- | ------------------------------------------------------------------------------------ | ------------------------------------------------ |
| Success or failure                                              | the agent's group is stopped, its last output and the end events are sent            | the run, `succeeded` or `failed`                 |
| Idle (no line for 30 minutes)                                   | as a failure                                                                         | the run, `idle`                                  |
| Cancel from the instance                                        | the agent's group is stopped, git included, pending events are sent                  | the run, `cancelled`                             |
| Drop (the instance answers that the run has ended, or a `drop`) | the agent's group is stopped and its pending events are discarded                    | nothing                                          |
| Runner stop (Ctrl-C, `SIGTERM`, `SIGHUP`)                       | each agent is stopped, events are sent, each request is tried once within 10 seconds | each run, `failed` with `The runner was stopped` |
| Second signal                                                   | the runner exits 130 at once, after `SIGTERM` to every group                         | nothing                                          |

A run's slot stays taken until its end is done: its completion accepted or given up. The runner claims again at once when a slot is freed, otherwise every 5 seconds. A slot also holds the clone its run works in (see [Workspace](runners.md#how-a-runner-runs-a-job)): jobs of one project run at the same time, each in its own clone, and the clone is free again when the slot is.

## Failure reasons and printed lines

- A run's failure reason is one line. It names the step that failed and why, in the shape `Could not <step> <what>: <reason>` when a step of the runner fails (`Could not update <remote>: <reason>`, `Could not start <Agent>: <error>`), and describes the agent's own end otherwise (`<Agent> exited with code <n>: <stderr line>`).
- A `<reason>` taken from a command's output is one line of it: for git, the first `fatal:` or `error:` line; for an agent, the last non-empty line of its stderr. Without such a line, the reason says how the command ended (`git <command> exited with code <n>`).
- Every text the runner sends (a failure reason, a result, an event message, an agent's stderr line) is masked first, then cut: 500 characters for a failure, 4000 for a result or an event message, 200 for an agent's stderr line, with `…` where it is cut.
- The runner prints one stdout line per run step that a person follows: `#<n> <slug> (<kind>): started`, then `succeeded`, `failed: <reason>`, `cancelled` or `idle`.
- A problem of one run goes to stderr in the same shape: `#<n> <slug> (<kind>): <what>: <reason>`, such as `events refused: <error>`, printed once per run.
- A problem of the runner itself goes to stderr once per outage or once per runner start, not on every retry: `Could not reach <origin>, retrying.`

## Events

A run's output becomes events (`text`, `action`, `failure`, `notice`, `summary`) as soon as a line is read, with that line's time. The runner sends them about every second; during an outage it retries after 5, 10, 20, 40, then every 60 seconds, and keeps at most 5 MB, dropping the oldest with a `notice` that says how many were lost. A run's end events are sent before it is completed.

## Secrets

The CLI masks secrets in everything it sends with the masking rules of [The CLI](cli.md): known token prefixes, PEM blocks, `Bearer` and `Basic` values, credentials in URLs and values assigned to names ending in `TOKEN`, `SECRET`, `KEY` or `PASSWORD`. The instance stores what it receives as it is.

## Not settled yet

The CLI does not follow one rule today in these cases. A spec whose feature meets one of them says which rule it follows.

- **Time limits on external commands.** The agent and the runner's git commands have none. Nothing says how long a new external command may run, nor whether its timeout stops its process group.
- **Blank values of other variables.** `FACTORYDECK_CLI_HOME` counts blank as unset but is not trimmed; `DISPLAY`, `WSL_DISTRO_NAME` and `DOCKER_HOST` count only an empty value as unset, so spaces count as set.
- **A refused setup that does not stop the command.** `runner start` stops on an invalid runner-token setup (exit 2); `push` prints the same line and goes on without the token.
