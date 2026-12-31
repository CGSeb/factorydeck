# Jobs

The Jobs page shows what is queued, what the runners build now and how the last jobs ended. Every member, dev or manager, can use it.

## What a job is

A **job** is an issue handed to the [runners](runners.md): a runner takes it from the queue and runs a coding agent on it. There are four kinds:

- **Build** a feature with the build-feature skill: `Build` on a ready feature.
- **Fix** a bug with the fix-bug skill: `Fix` on a ready bug.
- **Answer**: write your answers to the spec questions into the spec, then build or fix. Answering the questions on the issue page queues it.
- **Changes**: address your review comment on the pull request, then ship it again. `Ask for changes` on the issue page queues it.

`Build` and `Fix` sit on the issue page, the overview board and the features and bugs lists. An issue has at most one queued or running job, and links to it while it has one.

### The automatic dispatch

A manager can turn on `Build ready features automatically` and `Fix ready bugs automatically` in a project's automation settings (see [Projects](../admin/projects.md)). FactoryDeck then queues ready issues on its own, after each git host collection and every minute:

- It takes open issues at stage `Ready` that wait on no open issue and have no job. Features can be limited to one milestone; bugs never are.
- It keeps at most `Jobs at once` automatic jobs queued or running (by default the factory's `parallel_workers`, else 3). Jobs a person queued do not count.
- It follows the project's `Priority labels`, then the title.
- It does not queue an issue again when one of its jobs ended since the issue last became ready. Add the ready label again to retry it.

These jobs read `Automatic` in `Started by`.

## What you see

- The header: `<q> queued · <r> running`. The page has no period: it shows every job.
- A strip of `Queued`, `Running` and `Ended` with their counts; beside `Ended`, how many finished, failed and were cancelled.
- While jobs wait: `<q> queued · oldest waiting <duration>`.
- **Running**: one card per job, with its last action, runner and how long it runs.
- **Queued**: oldest first. When no online runner can take a job, a line says what is missing: a runner with its agent (or with every agent of its roles), with some labels, that takes its project, or with a Linear or Jira key. `Waiting on #<n>` means its issue waits on other open issues: no runner takes it until they close or merge.
- **Ended**: the 200 latest, folded at first, each failed or cancelled job with its reason.

### Job states

| State         | What it means                                                                                           |
| ------------- | ------------------------------------------------------------------------------------------------------- |
| `Queued`      | Waiting for a runner.                                                                                   |
| `Running`     | A runner runs the agent.                                                                                |
| `Paused`      | Still running, but the agent hit a usage limit. It resumes on its own at the time shown.                |
| `Cancelling…` | A cancel was asked; the runner is stopping the agent.                                                   |
| `Finished`    | The agent exited normally. It does not mean the issue was built: read the result and the issue's stage. |
| `Failed`      | The agent or its runner failed, for example `No output for 30 minutes`.                                 |
| `Cancelled`   | Someone cancelled it, or the project's remote changed.                                                  |

## The job page

- The title, linked to the issue, then the state, agent, model, effort, who started it and when.
- **Life of the job**: queued, running, ended.
- The latest run's `Runner`, `Started`, `Ended`, `Duration`, `Waited`, `Tokens`, then `Exit code` and `Reason`.
- **Output** shows what the agent does live. A banner marks each step (the agent starting, each sub-agent, a pause, the end). The `Steps` menu jumps to a step and highlights the last step at the end of the output or the top visible step elsewhere. Codex task names identify the role even when followed by instructions. For example, `ship_12 — Ship #12` appears as `shipper · #12` with the default rules. With Codex, the commands a subagent runs appear too, followed by its task name in brackets (or `[subagent]` without one), for example `Run pnpm test [worker_for_12]`.
- **Result**: the agent's last message, once ended.
- One tab per run when the job ran more than once.

## What you can do

- Choose a project at the top. Press a state to show only its group; fold or open a group by its heading.
- `Cancel` a queued or running job. The agent stops; its branch and pull request stay.
- `Run again` an ended job, with the project's current agent, labels, model and effort.
- Open the run's session from `Tokens` (sub-agents included).

## How to read the figures

| Figure                 | What it means                                              |
| ---------------------- | ---------------------------------------------------------- |
| Oldest waiting         | How long the oldest queued job has waited.                 |
| Running for / Duration | Time since the run started, or its length. A pause counts. |
| Waited                 | Time from the job being queued to a runner starting it.    |
| Tokens                 | Tokens of the run's agent session, sub-agents included.    |
| Exit code              | The agent's exit code; 0 means it ended normally.          |

A failed job can also post to the project's webhooks (see [Notifications](../admin/notifications.md)).

## See also

- [Runners](runners.md)
- [Features](features.md) and [Bugs](bugs.md)
- [Run a runner](../runner.md)
- [Runner protocol](../../reference/runner-protocol.md)
