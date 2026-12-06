# Runners and jobs

A **runner** is a machine whose CLI tells the instance it is alive and ready to run coding agents. A **job** is an issue of a project that the instance hands to a runner to build, with the **runs** that tried it and the **events** each run saw. This page describes how to start a runner, [how it runs a job](#how-a-runner-runs-a-job), the stored data, the routes a runner calls (its [heartbeat](#the-heartbeat) and [the runner protocol](#the-runner-protocol) that takes jobs and reports them), the [Runners page](#the-runners-page) and the routes that queue, cancel and run jobs again. [The Jobs page](jobs.md) shows the jobs.

## Starting a runner

> A runner lets coding agents run every command without asking for permission. Run it only in a container or a virtual machine.

On a Linux or macOS machine (on Windows, inside WSL, a container or a virtual machine) where the CLI is logged in to the instance, run:

```
factorydeck runner start https://deck.example.test --slots 2 --label gpu
```

Instead of a login, a machine can use a [runner token](#runner-tokens): with `FACTORYDECK_URL` and `FACTORYDECK_RUNNER_TOKEN` in its environment, `factorydeck runner start` needs no login and no URL.

It finds the coding agents the machine can run (`claude` on the `PATH` is `claude-code`, `codex` is `codex`), or offers only those given with `--agent` (`--agent none` offers none: the runner connects with `Agents: none` and takes no job), sends its first heartbeat, prints `Runner <machine> connected to <origin>` with its agents, slots and labels, then takes jobs in the foreground until Ctrl-C, `SIGTERM` or `SIGHUP`, which stops it cleanly (`Runner stopped.`, exit 0); a second signal exits at once with code 130, sending `SIGTERM` to its agents without completing their runs. Without a URL it uses the only instance the CLI is logged in to. Every option, message and exit code is in [`factorydeck runner start`](cli.md#factorydeck-runner-start-url).

### The runner image

The official runner image, `ghcr.io/cgseb/factorydeck-runner` (`ghcr.io/<owner>/<repository>-runner` in lower case for a fork), runs a runner in a container for `linux/amd64` and `linux/arm64`. [Running a runner in Docker](../runner.md) deploys it from two reference files, `deploy/runner/compose.yml` and a copy of `deploy/runner/.env.example` named `.env`.

- It holds Node 24 with corepack (pnpm and yarn), `git`, `openssh-client`, `curl`, `jq`, `procps`, `tini`, `iptables`, `gh`, `glab`, the `docker` CLI with its Compose plugin, the Docker Engine daemon (`dockerd`, `containerd`, `runc`, `docker-proxy`, from the same release as the CLI), Claude Code, Codex and the `factorydeck` CLI of the same commit, installed globally at `/usr/local/lib/node_modules/factorydeck/dist/main.js`. Each tool's version is pinned by a build argument; `gh` and `glab` have the versions of the instance's image. The labels `org.factorydeck.runner.claude-code.version` and `org.factorydeck.runner.codex.version` name the agents' versions, and `DISABLE_AUTOUPDATER=1` keeps Claude Code at that version: a new agent version comes with a new image.
- It starts as root, and its entry point is a setup script followed by `factorydeck runner start`, both run as `runner` (uid 1000, in the `docker` group) after the Docker step below: the setup builds the runner from [its environment](#the-runners-environment) at every start. Its home `/home/runner` is a volume: the logins, the git configuration, the skills, the hooks and the runner's clones live there, and the image puts nothing else in it. It holds no token. Only the Docker daemon runs as root. Without a volume, every start rebuilds the home from the environment; with one, the clones and caches stay between restarts.
- Its entry point is `tini -- factorydeck-runner-entrypoint`: `docker run … <image> [<url>] [options]` runs the setup, then starts a runner with those arguments, `docker run … <image> --version` (or `--help`) prints the CLI's answer at once, with no setup, with no Docker line, and `--entrypoint bash` opens a shell, as root unless `--user runner` is given; so does `docker exec` (or `docker compose exec`) into a running runner, with `/root` as its home. An image built on top of it must not end with `USER runner`: started as another user, the entry point runs no daemon. It has no `HEALTHCHECK`: the [Runners page](#the-runners-page) shows whether the runner answers.
- It runs a Docker daemon of its own, so a project's checks can start their services (a database, a cache, a browser server…) in their own containers while the machine only needs Docker. The entry point picks its mode in this order:
  1. `DOCKER_HOST` set and not empty: it starts no daemon, prints nothing and does not check that one answers; the runner uses that daemon, which must share the runner's network (a sidecar) for its published ports to answer on the runner's `127.0.0.1`.
  2. `FACTORYDECK_DOCKER=off` (spaces around it and letter case ignored): no daemon.
  3. Otherwise, a container started with `--privileged` (`privileged: true` in Compose) gets a daemon, and any other container none. The entry point reads it from `CAP_SYS_ADMIN` in its effective capabilities, so a container given only `--cap-add SYS_ADMIN` counts as privileged too: its daemon most likely fails, and the runner starts after `Docker did not start: …`, up to 30 seconds later; set `FACTORYDECK_DOCKER=off` there. Any other value of `FACTORYDECK_DOCKER` means this automatic choice.

  Without a daemon, the entry point prints `No Docker daemon in this runner: projects whose checks need their own services cannot run here.` once on stderr and starts the runner. With one, it removes the pid files `/var/run/docker.pid` and `/var/run/docker/containerd/containerd.pid` that a daemon of an earlier run of the same container left behind when it was not stopped cleanly (a killed container, a host reboot), then starts `dockerd` as root, with its data in the `/var/lib/docker` volume (one volume per runner: two daemons on one data directory corrupt it) and its output in `/var/log/dockerd.log` rather than in `docker logs`, waits up to 30 seconds for `docker info` to answer, then starts the runner. A daemon that does not answer in time prints `Docker did not start: <the last line of its log>` on stderr, and the runner starts without it. A port a container of that daemon publishes answers on `127.0.0.1` inside the runner, and a container given `extra_hosts: host.docker.internal:host-gateway` reaches the runner's own ports through `host.docker.internal`.

  Stopping the container stops the runner first (up to about 20 seconds), then the daemon's containers and the daemon (up to 5 seconds), within the 30 seconds that `--stop-timeout 30` or `stop_grace_period: 30s` gives. When the runner exits on its own, the entry point stops the daemon and exits with the runner's exit code. A daemon that dies while the runner runs is not restarted.

- Its tags follow the version of `cli/package.json`: pushing the tag `cli-v<version>` publishes it once that CLI version is on npm (see [Releasing](cli.md#releasing)), tagged `<version>`, `<major>.<minor>` and `latest` for a stable version, `<version>` only for a version holding `-`.

### The runner's environment

`deploy/runner/compose.yml` holds one service, `runner`: the image `ghcr.io/cgseb/factorydeck-runner:${FACTORYDECK_RUNNER_VERSION:-latest}`, run privileged, with the `.env` next to it (`env_file: .env`), `restart: unless-stopped` and `stop_grace_period: 30s`. It sets no `command:` and no `hostname:`, mounts the host's `/etc/hostname` read-only at `/etc/host-hostname`, and keeps two named volumes: `docker-data` on `/var/lib/docker`, and `runner-home` on `/home/runner`, which holds the clones, the caches and a stored login and whose line may be removed. `deploy/runner/.env.example` lists every variable below, grouped (instance, git host, agents, runner, skills), each under a one-line comment with its default and, when it is required, `Required.`: a required variable is an empty `NAME=` line, an optional one is commented out as `# NAME=<default>`, or `# NAME=` when its default is not a value to write. A variable that is empty or holds only spaces counts as unset.

| Variable                                       | Default                     | Without it                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| ---------------------------------------------- | --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `FACTORYDECK_URL`                              | none                        | Required. A URL given as an argument (first argument or `--server`) wins, but the runner token is only sent to the URL of this variable, so with a runner token this variable stays required and must name the same server. An invalid value gets the CLI's `Invalid server URL` message, exit 2.                                                                                                                                                                                                                                                                                       |
| `FACTORYDECK_RUNNER_TOKEN`                     | none                        | Required, unless a login is stored in the home for that URL.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `FACTORYDECK_RUNNER_NAME`                      | the Docker host's name      | The name is the host's `/etc/host-hostname`, else the container's hostname, each character outside `A-Z a-z 0-9 . _ -` turned into `-` and cut to 64 characters; an empty source passes to the next one. A given name that is not 1 to 64 characters from that set stops the container with `FACTORYDECK_RUNNER_NAME must be 1 to 64 characters from A-Z a-z 0-9 . _ -.`, exit 2. With a login stored for the URL and no runner token in use, the runner keeps the name saved at `factorydeck login`, and the summary line shows that one. Two containers on one host need a name each. |
| `FACTORYDECK_RUNNER_SLOTS`                     | 1                           | Maps to `--slots`; a value that is not a whole number from 1 to 16 stops the container with `FACTORYDECK_RUNNER_SLOTS must be a whole number from 1 to 16`, exit 2.                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `FACTORYDECK_RUNNER_LABELS`                    | none                        | Split on commas, each item trimmed, empty items dropped, then the rules and messages of `--label`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `GH_TOKEN`, `GH_HOST`                          | `GH_HOST`: `github.com`     | No GitHub: jobs cannot clone or push there.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `GITLAB_TOKEN`, `GITLAB_HOST`                  | `GITLAB_HOST`: `gitlab.com` | No GitLab.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `GIT_USER_NAME`, `GIT_USER_EMAIL`              | the git host account        | The commits' name and email come from the account.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `CLAUDE_CODE_OAUTH_TOKEN`, `ANTHROPIC_API_KEY` | none                        | Claude Code needs a login stored in the home, or it is left out.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `OPENAI_API_KEY`                               | none                        | Codex needs a login stored in the home, or it is left out.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `FACTORYDECK_SKILLS_SOURCE`                    | `CGSeb/factorydeck-skills`  | The public skills.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `FACTORYDECK_RUNNER_VERSION`                   | `latest`                    | Read by Compose, not by the runner: the tag of the image to run.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `FACTORYDECK_DOCKER`                           | automatic                   | A privileged container gets a Docker daemon; `off` starts none (see [The runner image](#the-runner-image)).                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |

A `--slots` or `--label` argument given after the image replaces its variable, and a `--agent` argument replaces the agents the setup found. A missing required variable stops the container before any setup with `Set <NAME> in the runner's .env.`, one line each, `FACTORYDECK_URL` first, exit 2 (a runner token with a URL argument and no `FACTORYDECK_URL` gets `Set FACTORYDECK_URL in the runner's .env.`); Compose's restart policy then waits as usual.

At every start, the setup then:

1. **Git host.** With `GH_TOKEN`, runs `gh auth setup-git` for `GH_HOST` (`GH_ENTERPRISE_TOKEN` gets the same token for a host other than `github.com`, as `gh` reads it there); with `GITLAB_TOKEN`, makes `glab auth git-credential` git's credential helper for `GITLAB_HOST`. Without either, it prints `No git host token: jobs cannot clone or push.` and goes on.
2. **Git identity.** `GIT_USER_NAME` and `GIT_USER_EMAIL`, each on its own; what is missing comes from the GitHub account when `GH_TOKEN` is set, else the GitLab one: its name, or its login without one, and its no-reply address (`<id>+<login>@users.noreply.<GH_HOST>`, `<id>-<username>@users.noreply.<GITLAB_HOST>`). An account that cannot be read prints `Could not read the git host account: <error>` and the setup goes on without that part.
3. **Agents.** Claude Code is usable with `CLAUDE_CODE_OAUTH_TOKEN`, `ANTHROPIC_API_KEY` or a login stored in the home, with Claude Code's own order when both variables are set (the API key wins). Codex is usable with `OPENAI_API_KEY` (the setup logs Codex in with it, over any stored login; a login that fails prints `Could not log Codex in with OPENAI_API_KEY: <error>`) or a login stored in the home. Nothing checks a login: a bad token fails the first job with the agent's error. An agent with none is left out with `<Agent>: no login, left out.` For a usable Codex, `~/.codex/config.toml` gets `multi_agent = true` under `[features]`, the rest of the file kept.
4. **Skills.** For each usable agent, the factorydeck-skills of `FACTORYDECK_SKILLS_SOURCE` (`owner/repo`, `owner/repo@ref`, a git URL or a folder) are installed, or updated to their latest version, through the agent's own `plugin marketplace add` and plugin install. The marketplace and plugin names come from the source's `.claude-plugin/marketplace.json` (its first plugin); a marketplace of that name added from another source is replaced. A failure with no version installed prints `Could not install the skills for <Agent>: <error>` and leaves that agent out; a failed update prints `Could not update the skills for <Agent>: <error>; keeping <version>.` and keeps it.
5. **Hooks.** `factorydeck hooks install`, so the agents' sessions are sent.
6. **Summary.** One line, `Runner <name>: <agents> · git host <hosts> · skills <version>`: the agents offered (`none` without any), the hosts of the tokens joined with `, ` (or `none`), and the skills' version, `none` with no agent, or one per agent when they differ (`skills Claude Code 0.30.0, Codex 0.29.0`). Then one `factorydeck push` in the background sends what a previous container left in the volume, and `factorydeck runner start` starts with `--agent` for each agent offered (`--agent none` without any).

Each step that needs the network (the git host account, the Codex login, the skills of each agent) gives up after 60 seconds, which counts as its failure; an instance that does not answer is left to the runner's own retries. A restart with the same `.env` changes nothing but the skills' version. Each start rewrites what the setup owns from the current `.env`: the git identity it set, the credential helpers it set, and the Codex login it made, so a variable removed from the `.env` removes its effect; logins made by hand stay. The setup writes only under `/home/runner`, and prints no secret: an error line has the values of `FACTORYDECK_RUNNER_TOKEN`, `GH_TOKEN`, `GITLAB_TOKEN`, `CLAUDE_CODE_OAUTH_TOKEN`, `ANTHROPIC_API_KEY` and `OPENAI_API_KEY` replaced with `[secret]`, and the runner masks them in what it sends (see [How a runner runs a job](#how-a-runner-runs-a-job)).

## How a runner runs a job

A runner takes the jobs of the queue one after another, up to its slots, and runs each one with its coding agent on its own machine. It never receives a command or a prompt from the instance: only the project, the issue, the agent and the job's kind with what it acts on.

**Claiming.** Once its first heartbeat succeeded, a runner that found at least one agent and has a free slot [claims a job](#claiming-a-job) every 5 seconds, and at once after one of its runs ends. It claims whatever the projects of the runs it holds, so jobs of one project run at the same time, each in a clone of its own (see Workspace); its claim sends no `exclude`. A runner without an agent claims nothing. The answers of a claim are in [`factorydeck runner start`](cli.md#factorydeck-runner-start-url).

**Agents.** A runner reports only the agents it found on its `PATH` and has an adapter for: `claude` gives `claude-code`, `codex` gives `codex`. Other agents (Cursor, Gemini CLI, Copilot…) are not reported, even when found. A claimed job whose agent has no adapter completes `failed` with `No adapter for <agent>`, after [the checks of its kind](#kinds-of-jobs).

**Workspace.** Each project has one or more clones, numbered from 1. Clone 1 is `<CLI home>/runner/<instance>/<project slug>/repo`; clone `<k>`, from 2, is `<CLI home>/runner/<instance>/<project slug>/slot-<k>/repo`. A runner with `N` slots uses clones 1 to `N` only, and a runner with 1 slot (the default) uses clone 1 only. Each run works in one clone, which no other run of the runner shares until it frees its slot (its completion accepted or given up, and its test stack removed or its wait over). A claimed job takes a free clone of its project in which an earlier run of the same issue worked, the most recent one first, so that it finds the branch or worktree that run left; else the free clone with the lowest number, created when needed. When the clone of an earlier attempt is busy with another issue, the job takes another free clone and starts from what the git host holds. The runner remembers this in `<CLI home>/runner/<instance>/<project slug>/clones.json` (for each issue, the clones it worked in and when each run took them, recorded when a job takes the clone, even if the run fails later; the 200 most recently recorded issues are kept; written through a temporary file and a rename), so the memory survives a restart; a file that is unreadable or invalid counts as empty and is rewritten at the next record, and a failed write is ignored without a message. A remembered clone above the slots is ignored. The folder that holds a clone (the project's folder for clone 1, `slot-<k>` for the others) is where its build-feature worktrees go, so two clones never share a worktree folder. Below, `repo` is the run's clone, and "beside `repo`" its folder; where `<instance>` is the host of the instance's address in lower case, followed by `-<port>` when the address has an explicit port (`deck.example.test`, `127.0.0.1-5173`). The first job of a project clones `https://<remote>.git` (`<remote>` as the claim gives it, `github.com/owner/repo`) into a temporary folder beside the clone, renamed to `repo` once the clone succeeds: a failed clone leaves no `repo` folder, and a temporary folder left by a runner killed during its clone is removed before the next clone, from the folder of the clone being made only. Each job then runs, in `repo`, `git remote set-url origin https://<remote>.git` (so a changed remote is followed), `git fetch --prune origin`, `git remote set-head origin --auto`, switches to the default branch of `origin` and resets it to `origin/<branch>` with `git reset --hard`. Git uses the machine's own credentials and configuration (`url.<base>.insteadOf` included) and never asks for a password. A `repo` folder that is not a git repository completes the run `failed` with `Could not update <remote>: <slug> folder is not a clone`, deleting nothing; any other failed git step completes it `failed` with `Could not update <remote>: <git's error line>`, and a folder that cannot be made, renamed or removed with `Could not update <remote>: <the system's error>`. The runner never deletes a clone, and deletes nothing in one besides what `git reset --hard` changes; build-feature puts its worktrees beside `repo`, in the project's folder, and cleans them itself.

**Test stack.** A project whose checks need services (a database, a cache, another API) describes its test stack once in its own repository, as `checks.services.stack` and `checks.services.stack_env` of its `docs/agents/factory.yml`; [Running a runner in Docker](../runner.md#the-test-stack-of-a-project) explains how to write one. After the [refusals](#kinds-of-jobs) and the clone update (a `Could not update …` failure comes first), and before the agent starts, every job reads that file as the clone is after its reset, whatever its kind. A missing file, a missing `stack`, or `stack: none` changes nothing, and `stack_env` is then ignored. Otherwise:

- `stack` names a Compose file of the repository, by a path relative to the repository's root (`compose.test.yaml`, `./ci/compose.yaml`) that stays inside it once resolved, symbolic links included, and names a file. An absolute path, a `~` path, an empty one, a path that leaves the repository or one that names no file completes the run `failed` with `Could not start the test stack: <file> is not a file of the repository`, `<file>` as written.
- A `factory.yml` that does not parse, or a `stack` that is not a string (an empty `stack:` included), a `stack_env` that is not a map (an empty `stack_env:` included), a name of `stack_env` outside `[A-Z_][A-Z0-9_]*`, or a value that is not a string, completes it `failed` with `Could not start the test stack: docs/agents/factory.yml: <error line>`: the parser's first line, or `checks.services.stack is not a string`, `checks.services.stack_env is not a map`, `checks.services.stack_env: <name> is not a variable name`, `checks.services.stack_env.<name> is not a string`.
- The runner then runs `docker info`: when it fails, the run completes `failed` with `This runner has no Docker daemon: the project's test stack cannot start.`; then `docker compose version`: when it fails, with `This runner has no Docker Compose: the project's test stack cannot start.` Each of these commands, and each `docker compose port`, `docker compose config --services` and `docker compose ps` below, has 30 seconds, measured by the runner from its start: at 30 seconds its process group gets `SIGTERM`, then `SIGKILL` 10 seconds later if it still runs. A `docker info` or `docker compose version` still running then completes the run `failed` with `Could not start the test stack: docker info did not end within 30 s` (or `docker compose version did not end within 30 s`), not with the missing daemon or Compose.
- It adds one `action` event, `Start the test stack (<file>)`, and runs, in `repo`, `docker compose -p fd-run-<run id> -f <file> up -d --wait` with the runner's environment. The project name `fd-run-<run id>` is the run's own, so two runs at once (`--slots` above 1) each get their stack, on the random host ports Compose publishes. The whole command (pulling, building, starting, health) has 300 seconds, measured by the runner: at 300 seconds it is stopped and the run fails with `Could not start the test stack: <service> is not healthy after 5 min`, `<service>` being the first service, in the order `docker compose config --services` lists them (dependencies first, then alphabetical, not the order of the file), whose container is not running and healthy (`docker compose ps`), or `the stack` when none is named; a `config --services` or `ps` still running after its 30 seconds counts as one that failed (the services are then named from `ps`, or the failure names `the stack`). These 30 seconds never shorten nor lengthen the 300 seconds of `up`. A command that fails fails the run with `Could not start the test stack: <the last non-empty line Compose wrote on its standard error>`.
- For each entry of `stack_env`, each `${<service>:<port>}` of its value (a Compose service name and digits; a value may hold several) becomes `127.0.0.1:<host port>`, the host port Compose published for that container port over TCP for the service's first replica (`docker compose port <service> <port>`), whatever host address Compose reports. Any other `${…}`, such as `${HOME}` or `${db}`, stays as written. A template that does not resolve fails the run with `Could not start the test stack: ${<service>:<port>} in <NAME> is not a published port`, and a `docker compose port` still running after its 30 seconds with `Could not start the test stack: docker compose port did not end within 30 s`. The values are added to the agent's environment, over a variable of the same name the runner had; entries named `FACTORYDECK_JOB_ID` or `FACTORYDECK_RUN_ID` are ignored, those stay the runner's.

A failure is the run's `failure` (masked and cut to 500 characters, as every failure), adds no other event, and the agent is not started. A project without a stack gets no event and no Docker command. The runner never edits the stack's file and starts it as the project wrote it; agents still never start services.

When a run that ran `up` ends, whatever its outcome (a stack that failed to start included), the runner first completes the run, then runs `docker compose -p fd-run-<run id> down -v --remove-orphans`, which removes the stack's containers, networks and volumes but not its images, kept for the next job. The run keeps its slot until `down` ends or 2 minutes pass. A `down` that fails prints `#<n> <slug> (<kind>): could not remove the test stack: <reason>` on stderr and changes no outcome; a `down` still running after 2 minutes prints it with `down did not end within 2 min` and is left running. A cancel while `up` or one of the 30-second commands runs stops it (its process group, as git during a clone), completes the run `cancelled`, then runs `down` when `up` had started; a cancel wins over a 30-second limit reached at the same moment. A dropped run runs `down` and completes nothing; it keeps its slot until `down` ends or 2 minutes pass, as a run that ends. On a stop of the runner (a signal, or a refusal that stops it and drops its runs), `down` starts for each of its stacks and is waited for only within the 10 seconds of that stop, then left running: each `down` cut this way, a dropped run's included, prints `#<n> <slug> (<kind>): could not remove the test stack: the runner stopped before down ended` before the runner exits. A `down` left running keeps running after the runner exits, which removes its temporary folder (`factorydeck-docker-*`): its standard error is then lost.

Before its `up`, a run notes its stack's name as an empty file `<runner home>/runner/<instance>/.stacks/fd-run-<run id>` (the `<runner home>` and `<instance>` of its workspace); a `down` that succeeds removes that file, and one that fails or is left running keeps it. A runner started without `DOCKER_HOST` (or with an empty one), which uses the daemon of its own image, and with at least one such file for its instance, first lists the Compose projects (`docker compose ls -a --format json`, 30 seconds as above), removes the files of the noted stacks the list does not name, and removes, before its first claim, each listed project named `fd-run-<n>` that is noted and whose run it does not hold, the way a run's stack is removed, one after the other, waiting up to 2 minutes for each: these are stacks a runner killed earlier left behind. It never removes a stack it did not note, so the stacks of another runner sharing the daemon (another runner home, or another instance) are left running. Without any noted stack, it runs no Docker command and prints nothing. Each one it could not remove prints `fd-run-<n>: could not remove the test stack: <reason>` on stderr, where `<reason>` is the last line `down` wrote on its standard error (else `docker compose down exited with code <code>`), or `down did not end within 2 min` for a `down` still running after 2 minutes, which is left running, or `the runner stopped before down ended` for a `down` cut by a stop of the runner, after which the stacks not tried yet print nothing; the runner otherwise goes on to the next one, and claims after the last. When the list cannot be read, the runner prints `Could not list the test stacks left behind: <reason>` on stderr, once per start and before any `fd-run-<n>` line, then claims as usual. `<reason>` is the last non-empty line `docker compose ls` wrote on its standard error (else `docker compose ls exited with code <code>`), the error of a `docker` that cannot be started (`spawn docker ENOENT` without Docker installed), `docker compose ls did not end within 30 s`, or `docker compose ls printed no project list` for an output that is not a JSON list of projects. A runner without Docker (no `docker` command, a daemon off, `FACTORYDECK_DOCKER=off`) and with a noted stack prints that line too. With a non-empty `DOCKER_HOST` it removes none and prints nothing, since that daemon may be another runner's.

**The command.** The runner runs the agent in `repo`, the run's clone. For `claude-code`:

```
claude --print --verbose --output-format stream-json --dangerously-skip-permissions
```

For `codex`:

```
codex exec --json --skip-git-repo-check --dangerously-bypass-approvals-and-sandbox -
```

Each gets the prompt of the job's [kind](#kinds-of-jobs) on its standard input. The job's [`model` and `effort`](#jobs) are added after these arguments (before the final `-` of Codex): for Claude Code `--model <model>` and `--effort <effort>`; for Codex `--model <model>` and `-c model_reasoning_effort=<effort>`, `xhigh` and `max` sent as `high`. A `null` value adds nothing, so the agent keeps its own default (its settings or environment, such as `ANTHROPIC_MODEL`). A job with `opus` and `medium` runs:

```
claude --print --verbose --output-format stream-json --dangerously-skip-permissions --model opus --effort medium
```

The agent gets the runner's environment, with the [test stack](#how-a-runner-runs-a-job)'s variables when the project has one, plus `FACTORYDECK_JOB_ID` and `FACTORYDECK_RUN_ID`. An agent that cannot be started (removed from the `PATH` since the runner started, for example) completes the run `failed` with `Could not start Claude Code: <error>` or `Could not start Codex: <error>`.

**Sessions.** The sessions of a job are sent to the instance the runner took it from, never to the project's `dashboard.url` (see [`factorydeck push`](cli.md#factorydeck-push)): by the agent's hooks during the run when [`factorydeck hooks install`](cli.md#factorydeck-hooks-install) was done on the runner's machine, and by a [background push](cli.md#from-an-agents-hook) `factorydeck push --background --server <instance>` that the runner starts as soon as the agent has ended, whatever the outcome (a failed, cancelled, idle or crashed agent included), before it completes the run. A push that cannot start appends `<time> Could not start the push: <error>` to `push.log`; the run ends as it would.

A Codex runner needs the factorydeck-skills plugin installed in Codex (`codex plugin add factorydeck-skills@factorydeck`) and, for build-feature's subagents, `multi_agent = true` under `[features]` in Codex's `config.toml`. The runner checks neither, nor Codex's version: a Codex whose stream gives no known event still ends by its exit code.

**Events.** Each line the agent writes on its standard output becomes zero or more [events](#runs-and-events), in order. A line that is not JSON, or of a type not listed below, gives none. A line longer than 16 MB gives none either; reading goes on, and it counts as output for the [idle clock](#how-a-runner-runs-a-job).

For Claude Code, the lines of its subagents are read the same way, with no prefix:

| Line                                       | Event                                                                                                                                                                            |
| ------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| the start, with a model                    | `text` `Claude Code started with <model>`                                                                                                                                        |
| a text of the agent                        | `text` with the text, trimmed; an empty text gives none                                                                                                                          |
| a tool use                                 | `action`, see below                                                                                                                                                              |
| a tool result marked as an error           | `failure` `failed: <its first line, 200 characters>`                                                                                                                             |
| a rate-limit warning                       | `notice` `Near the <type> rate limit (<n>% used)`, `<n>` being the utilization × 100, rounded                                                                                    |
| a rate-limit rejection                     | `notice` `Hit the <type> rate limit, resets at <YYYY-MM-DD HH:MM UTC>`                                                                                                           |
| the result                                 | `summary` `Finished after <turns> turns in <duration>`, with `, $<cost>` (2 decimals) when it gives a cost; `Stopped (<subtype>) after <turns> turns in <duration>` for an error |
| any other line, or a line that is not JSON | none                                                                                                                                                                             |

`<type>` reads `5-hour`, `weekly` or `weekly Opus`, else the agent's own name for the limit; a rate limit that is not near nor hit gives no event. Durations read `12 s`, `4 min`, `1 h 20 min` (`1 h 05 min`), `2 d 3 h`.

An action reads `Run <first line of the command, 160 characters>` (Bash), `Read <path>`, `Edit <path>` (Edit, MultiEdit, NotebookEdit), `Write <path>`, `Search for <pattern, 120>` (Grep), `Find <pattern, 120>` (Glob), `Fetch <url>`, `Search the web for <query, 120>`, `Start a subagent: <description, 120>` (Task, Agent), `Update the plan` (TodoWrite), `Use <server> <tool>` for an MCP tool, else `Use <tool name>`. A path inside the folder that holds the run's clone (the project's folder for clone 1, `slot-<k>` for the others; the clone and build-feature's worktrees beside it) is shown relative to that folder (`repo/src/app.ts`, `feat-12-login/src/app.ts`); another path under the home folder starts with `~`; any other path is shown absolute. A relative path is read from `repo`, so the relative path of a subagent working in a worktree beside it may be shown under `repo`. An action whose path or pattern is missing reads its verb alone (`Read`). A text cut to a number of characters ends with `…`, within that number.

For Codex, each line of `codex exec --json` maps as follows (the stream the tests replay follows the events of Codex CLI 0.163.0):

| Line                                              | Event                                                                                                                                                                                                |
| ------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `thread.started`                                  | `text` `Codex started`                                                                                                                                                                               |
| `item.started` of a `command_execution`           | `action` `Run <command>`: the command without a leading shell wrapper (`bash -lc`, `sh -c`, `zsh -lc`, with or without a path, and the outer quotes of its argument), its first line, 160 characters |
| `item.started` or `item.updated` of a `todo_list` | `action` `Update the plan`                                                                                                                                                                           |
| a `collab_tool_call` of `spawn_agent`             | `action` `Start a subagent: <first line of its prompt, 120>`, once, from its start (or its completion when Codex wrote no start)                                                                     |
| `item.completed` of an `agent_message`            | `text` with its text, trimmed; an empty one gives none                                                                                                                                               |
| `item.completed` of a `command_execution`         | `failure` `failed with status <code>` when its exit code is not 0; none for 0 or no exit code                                                                                                        |
| `item.completed` of a `file_change`               | one `action` per file: `Write <path>` (added), `Edit <path>` (updated), `Delete <path>` (deleted); a failed change gives one `failure` `failed: Edit <path>`… instead                                |
| `item.completed` of a `web_search`                | `action` `Search the web for <query, 120>`                                                                                                                                                           |
| `item.completed` of an `mcp_tool_call`            | `action` `Use <server> <tool>`, then, when it has an error, `failure` `failed: <first line of its message, 200>`                                                                                     |
| `item.completed` of an `error`                    | `failure` `Error: <first line of its message, 200>`, or `Error` when the message is empty                                                                                                            |
| `turn.failed`                                     | `failure` `Stopped: <first line of its error's message, 200>`, or `Stopped`                                                                                                                          |
| `error`                                           | `failure` `Error: <first line of its message, 200>`, or `Error`                                                                                                                                      |
| `turn.completed`                                  | none; it counts a turn                                                                                                                                                                               |

Paths are shown as for Claude Code. When Codex exits on its own (not stopped by the runner), the runner adds a `summary` `Finished after <turns> in <duration>`, or `Stopped after <turns> in <duration>` when the exit code is not 0. `<turns>` is the number of `turn.completed` lines, `1 turn` or `<k> turns`: a Codex turn is one prompt, so a whole build is usually `1 turn`, not one per model step as for Claude Code. `<duration>` is the time from starting Codex to its exit, measured by the runner. A Codex summary gives no cost and no tokens.

Before it is sent, each event message, the run's `result` and its `failure` have their known secrets replaced with `[secret]`, with the rules of [friction details](cli.md#frictions) and the exact values, from 8 characters, that `FACTORYDECK_RUNNER_TOKEN`, `GH_TOKEN`, `GITLAB_TOKEN`, `CLAUDE_CODE_OAUTH_TOKEN`, `ANTHROPIC_API_KEY` and `OPENAI_API_KEY` held when the runner started, and the NUL character removed; the message and `result` are cut to 4000 characters and `failure` to 500.

**Sending.** The runner [sends the events](#reporting-events) about once a second, at most 128 events and 400 KB of JSON per request. Events are numbered when they go into a request, from the last acknowledged sequence + 1, and a request is sent again unchanged until it is acknowledged, so the numbering has no gap.

- No answer, a network error, a `408`, a `429` or a `5xx`: the same request is tried again after 5, 10, 20, 40, then 60 seconds.
- `404` or `409` `This run has ended`: the run is handled like a `drop` (below).
- Any other refusal: that request is dropped, the runner prints `#<n> <slug> (<kind>): events refused: <error>` on stderr once per run, and the agent goes on.
- While the instance does not answer, the runner keeps at most 5 MB of events not yet in a request; beyond, it drops the oldest and puts first among the remaining ones a `notice` `<k> events were lost while the instance did not answer.`

**Ends.** When the agent exits, the runner stops what it left running in its process group, sends the last events, then [completes the run](#completing-a-run):

| How it ended                     | Outcome     | `exitCode` | `failure`                                                      |
| -------------------------------- | ----------- | ---------- | -------------------------------------------------------------- |
| exit code 0                      | `succeeded` | `0`        | none                                                           |
| another exit code                | `failed`    | the code   | `<agent> exited with code <n>`, then `: <stderr line>` (below) |
| a signal the runner did not send | `failed`    | none       | `<agent> was stopped by <signal name>` (`SIGKILL`)             |
| no line for 30 minutes           | `idle`      | none       | (the instance's)                                               |
| a cancel                         | `cancelled` | none       | (the instance's)                                               |
| the runner stopped               | `failed`    | none       | `The runner was stopped`                                       |

`<agent>` reads `Claude Code` or `Codex`. The `<stderr line>` is the last non-empty line the agent wrote on its standard error, masked and cut to 200 characters; it is left out when the standard error is empty, and when the stream already said why the agent stopped: a Claude Code result marked as an error, a Codex `turn.failed` or `error` line. On idle, cancel, drop or stop the runner adds no summary.

**Session id.** The runner reads the id of the agent's main session from its output and keeps the first one printed: for Claude Code, the `session_id` of the first record that has one; for Codex, the `thread_id` of the first `thread.started`. It sends it as `sessionId` with every completion once the agent printed one, whatever the outcome (a failed, cancelled, idle or stopped run included), and sends none when the agent printed none, or when the id is empty, longer than 200 characters or holds the NUL character.

`result` is, for Claude Code, the result of the agent's last result line, else its last text, else none; for Codex, its last `agent_message` text that is not empty once trimmed, else none. The completion is tried again on no answer, a network error, a `408`, a `429` or a `5xx`, with the same waits, until it is accepted; any other answer (a `404` or a `409` included) counts as done. Until then the run stays in the heartbeat's `runs` and keeps its slot.

`succeeded` (shown `Finished`) means the agent exited with code 0, not that the issue was built: build-feature also exits 0 when it posted spec questions, found the issue blocked or handed the pull request to a person. The job's `result`, build-feature's final report, says what happened, and the issue's stage on the board stays the truth.

**Idle.** An agent that writes no line for 30 minutes is stopped and its run completes `idle`. Every line counts, its subagents' included, and the clock is paused while a tool use has started and its result has not come (for Codex, while a command, a subagent call such as a wait on a subagent, an MCP call or a web search has started and not completed; a plan, which Codex completes only at the end of its turn, does not pause it), so a long build, test run or worker is never idle.

**Stopping an agent** sends `SIGTERM` to its whole process group, then `SIGKILL` 10 seconds later if it is still there. A run listed in a heartbeat's `cancel` is stopped this way and completes `cancelled`, also while its clone or fetch runs (git is stopped). A run listed in `drop`, or whose events answer `404` or `This run has ended`, is stopped and not completed, and its unsent events are dropped.

**Stopping the runner.** Ctrl-C, `SIGTERM` or `SIGHUP` stops its agents the same way, prints `#<n> <slug> (<kind>): failed: The runner was stopped` for each, sends their pending events and completes their runs `failed` with `The runner was stopped`, each request tried once and within 10 seconds, then prints `Runner stopped.` and exits 0. A refused heartbeat or claim that stops the runner (exit 1) stops its agents as on a `drop` first. A second signal during that stop exits at once (code 130): the runner sends `SIGTERM` to the process group of each agent still running and completes nothing, so those runs end `lost` when [their lease](#the-lease) passes. A job whose claim answer arrives while the runner stops, or reaches the instance after the runner gave up waiting for it, is never started nor completed: its run ends `lost` the same way.

**Lines.** The runner prints one line per job on stdout: `#<n> <slug> (<kind>): started`, then `#<n> <slug> (<kind>): succeeded`, `failed: <failure>`, `cancelled` or `idle`, where `<kind>` is the job's kind (`build` included, and for a claim without `kind`), an unknown one shown as in its failure. A dropped run prints no end line.

### Kinds of jobs

The runner chooses the prompt from the claim's `kind` and `issueKind`. Each prompt is fixed in the CLI, the same for both adapters: only the issue number `<n>`, the comment URL `<url>` and the pull request number `<p>` come from the claim. No text of the comment is sent to the runner: the agent reads the comment on the git host with the machine's own credentials. The prompts name skills of factorydeck-skills, and changing one is a change of the CLI. Both adapters run the agent without a terminal (`claude --print`, `codex exec`), where the run ends when the agent ends its turn: every prompt says so, so that the agent runs its subagents in the foreground and goes through the whole skill, review, score, shipping and merge or hand-over included, before its turn ends. The `build` and `fix` prompts also continue from the branch or worktree an earlier attempt left.

An issue is a bug when `issueKind` is `"bug"`; any other value (`"feature"`, `null`, missing) takes the wording for an issue that is not a bug. `issueKind` never changes the job's `kind`. A claim without `kind` (an instance older than job kinds) runs as `build`; a `kind` that is not a string is not a job (`Could not read the job sent by <origin>.`, see [`factorydeck runner start`](cli.md#factorydeck-runner-start-url)).

`build`:

```
Build issue #<n> with the build-feature skill. Build only issue #<n>; take no other issue of the queue. If an earlier attempt left a branch or a worktree for this issue, continue from it rather than failing to create it. Nobody is at the terminal: wherever the skill asks the person, follow its steps for when the person is not there, and do not wait for a person to merge. This run ends when your turn ends: start every agent you need (worker, debugger, reviewer, shipper, spec check) in the foreground and wait for its result before going on, never end your turn while an agent or a command you started still runs, and so go through the whole skill (review, score, ship, merge or hand-over) within this run.
```

`fix`:

```
Fix bug #<n> with the fix-bug skill. Fix only bug #<n>; take no other bug of the queue. If issue #<n> is closed, change nothing and say so in your final report. If an earlier attempt left a branch or a worktree for this issue, continue from it rather than failing to create it. Nobody is at the terminal: wherever the skill asks the person, follow its steps for when the person is not there, and do not wait for a person to merge. This run ends when your turn ends: start every agent you need (worker, debugger, reviewer, shipper, spec check) in the foreground and wait for its result before going on, never end your turn while an agent or a command you started still runs, and so go through the whole skill (review, score, ship, merge or hand-over) within this run.
```

`answer`, for an issue that is not a bug:

```
A person answered the spec questions of issue #<n> in this comment: <url>. Read it. If issue #<n> is closed, change nothing and say so in your final report. If issue #<n> still has the needs-spec label, move its labels from the needs-spec label to the ready label. Write each answer into the spec of issue #<n> as the check-spec skill does with the person. If every question is now settled, add its checked line, then build issue #<n> with the build-feature skill, only that issue; if an earlier attempt left a branch or a worktree for this issue, continue from it. Otherwise post the questions still open on the issue as the check-spec skill does before a build, move the issue's labels from the ready label to the needs-spec label, hand the issue to the person, and stop without building. Nobody is at the terminal: wherever a skill asks the person, follow its steps for when the person is not there, and do not wait for a person to merge. This run ends when your turn ends: start every agent you need (worker, debugger, reviewer, shipper, spec check) in the foreground and wait for its result before going on, never end your turn while an agent or a command you started still runs, and so go through the whole skill (review, score, ship, merge or hand-over) within this run.
```

`answer`, for a bug:

```
A person answered the spec questions of issue #<n> in this comment: <url>. Read it. If issue #<n> is closed, change nothing and say so in your final report. If issue #<n> still has the needs-spec label, move its labels from the needs-spec label to the ready label. Write each answer into the bug report of issue #<n> as the check-bug skill does with the person. If every question is now settled, add its checked line, then fix bug #<n> with the fix-bug skill, only that bug; if an earlier attempt left a branch or a worktree for this issue, continue from it. Otherwise post the questions still open on the issue as the check-bug skill does before a fix, move the issue's labels from the ready label to the needs-spec label, hand the issue to the person, and stop without fixing. Nobody is at the terminal: wherever a skill asks the person, follow its steps for when the person is not there, and do not wait for a person to merge. This run ends when your turn ends: start every agent you need (worker, debugger, reviewer, shipper, spec check) in the foreground and wait for its result before going on, never end your turn while an agent or a command you started still runs, and so go through the whole skill (review, score, ship, merge or hand-over) within this run.
```

`changes`, for an issue that is not a bug:

```
A person reviewed pull request #<p> of issue #<n> and asked for changes in this comment: <url>. Read it. If pull request #<p> is no longer open, change nothing and say so in your final report. Otherwise move the labels of issue #<n> from the review label to the working label, then address that comment as a follow-up of the build-feature skill: work on pull request #<p>'s head branch as it is on the git host, in a worktree beside the clone (reuse the one already there for that branch after bringing it to the git host's state), make the change as its worker does, have it reviewed, ship it as an update of pull request #<p>, then score it and merge it or hand it to the person as the skill does. Work only on pull request #<p>. Nobody is at the terminal: wherever the skill asks the person, follow its steps for when the person is not there, and do not wait for a person to merge. This run ends when your turn ends: start every agent you need (worker, debugger, reviewer, shipper, spec check) in the foreground and wait for its result before going on, never end your turn while an agent or a command you started still runs, and so go through the whole skill (review, score, ship, merge or hand-over) within this run.
```

`changes`, for a bug:

```
A person reviewed pull request #<p> of issue #<n> and asked for changes in this comment: <url>. Read it. If pull request #<p> is no longer open, change nothing and say so in your final report. Otherwise move the labels of issue #<n> from the review label to the working label, then address that comment as a follow-up of the fix-bug skill: work on pull request #<p>'s head branch as it is on the git host, in a worktree beside the clone (reuse the one already there for that branch after bringing it to the git host's state), make the change as its debugger does, have it reviewed, ship it as an update of pull request #<p>, then score it and merge it or hand it to the person as the skill does. Work only on pull request #<p>. Nobody is at the terminal: wherever the skill asks the person, follow its steps for when the person is not there, and do not wait for a person to merge. This run ends when your turn ends: start every agent you need (worker, debugger, reviewer, shipper, spec check) in the foreground and wait for its result before going on, never end your turn while an agent or a command you started still runs, and so go through the whole skill (review, score, ship, merge or hand-over) within this run.
```

A partial answer never builds nor fixes: the checked line is added only when every question is settled. After a `changes` job, the pull request is scored again and merged when the gates and the score allow, as a normal build ships; otherwise it is handed back to the person. A job whose issue is closed, or whose pull request is no longer open, ends with the agent's exit code (`succeeded` on 0), its `result` saying why nothing was done.

**Refusals.** A claimed job is checked in this order before the workspace steps, the first failure completing the run `failed`:

1. A `kind` other than `build`, `fix`, `answer` and `changes`: `This runner cannot run <kind> jobs: update the factorydeck CLI.`, where `<kind>` has its secrets masked, its control characters removed, and is cut to 40 characters (ending with `…` when cut).
2. An incomplete or unsafe job, `The job sent by the instance is incomplete.`, when:
   - an `answer` or `changes` job has no `commentUrl`, or a `changes` job no `pullRequest`;
   - `commentUrl` is not a string, does not parse as a URL, its scheme is not `https`, it is over 500 characters, it holds whitespace (Unicode whitespace included), a C0 or C1 control character or DEL, or it does not start with `https://<remote>/` (`<remote>` as the claim gives it; the host and the path of the remote are compared without letter case, as GitHub and GitLab read them; the scheme is not, so `HTTPS://` is refused). The URL must point under the project's remote, because the agent runs with permissions bypassed and reads that comment as its instructions: a URL whose dot segments (`..`, `%2e%2e`) lead out of `https://<remote>/` once resolved is refused too;
   - the issue, or `pullRequest` for `changes`, is not a whole number from 1 to 2,147,483,647.
3. An agent with no adapter: `No adapter for <agent>`.
4. A `model` that is neither `null` nor a string of 1 to 100 ASCII letters, digits, `.`, `-`, `_`, `:`, `/`, `[` and `]` starting with a letter or a digit, taken as sent (not trimmed): `Invalid model <value>`.
5. An `effort` that is neither `null` nor exactly `low`, `medium`, `high`, `xhigh` or `max`: `Invalid effort <value>`.

In the last two, `<value>` is shown as `<kind>` is in the first (secrets masked, control characters removed, cut to 40 characters, ending with `…` when cut); a value that is not a string shows as its JSON text (`Invalid model 5`). A claim without `model` or `effort`, from an older instance, reads them as `null`.

`commentUrl` is ignored for `build` and `fix`, and `pullRequest` for every kind but `changes`: a value there fails nothing. Everything else (workspace, adapters, events, ends, idle, cancel, drop, stop) is the same for every kind.

## Runners

A runner belongs either to a [CLI connection](cli.md#cli-connections) or to a [runner token](#runner-tokens), never both. Each CLI connection has at most one runner, created by its first [heartbeat](#the-heartbeat). A runner token has any number of runners, one per name its machines send in `X-FactoryDeck-Runner`: two runners of one token never share a name (compared without letter case), while runners of different tokens, or of a token and a connection, may. A runner stores:

- `name`: for a runner of a connection, the connection's machine name when the runner was created; for a runner of a token, the `X-FactoryDeck-Runner` name of its first heartbeat, kept as first spelled. Never changed afterwards.
- `instance`: the id of the runner process that sent the heartbeats, as sent, compared with letter case.
- `version` (the CLI version, trimmed), `agents` (the coding agents the machine can run, such as `claude-code` or `codex`: `claude` on the `PATH` is `claude-code`, `codex` is `codex`), `labels` (names a job's [`runs_on`](#runner-labels) must all be in for this runner to [claim](#claiming-a-job) it) and `slots` (how many jobs it runs at once, 1 to 16).
- `started_at`: when its current process started; `last_seen_at`: its last heartbeat.
- its own choice of [projects](#allowed-projects): none (the default), all projects or a selection. A heartbeat never changes it.

A runner is **online** while its last heartbeat is less than 90 seconds old by the server's clock, and **not responding** from 90 seconds on.

A runner of a connection goes with its connection: a [logout](cli.md#factorydeck-logout-url), a disconnect from the [Team page](accounts.md#cli-connections-of-the-team) or the [CLI connections page](cli.md#the-cli-connections-page), a [deactivation](accounts.md#deactivating-an-account) of the account, or the expiry of the connection deletes it. A runner whose connection is past its 30 days without use counts as deleted from then on, even before the connection is seen and deleted. A runner that was deleted is created again, under the connection's current machine name, by its next heartbeat. The runs it made keep its name.

A runner of a token goes with its token: deleting the token, or [deactivating](accounts.md#deactivating-an-account) the account that created it, deletes its runners. A runner of a token not seen for 30 days counts as deleted from then on, and the [lease sweep](#the-lease) deletes it; its next heartbeat under that name creates it again. A runner deleted for any reason (removal, expiry, deletion of its token or connection) takes its own choice of projects with it: created again, it has none. In every case, its runs that have not ended keep its name and end when their [lease](#the-lease) passes, `lost`, their jobs `failed` with `Runner <name> stopped responding`, or `cancelled` with their cancel text.

## Runner tokens

A **runner token** lets a manager connect any number of runners with one secret put in their environment, instead of running `factorydeck login` and approving a code on each machine. It reaches only what a runner needs (see [Routes with a token](cli.md#routes-with-a-token)), and deleting it disconnects every runner that uses it. A manager creates, copies and revokes them in the [Runner tokens section](#the-runner-tokens-section) of the Runners page, which calls the routes below.

A token is `fdr_` followed by 32 random bytes in base64url, shown once, in the answer that creates it. The instance stores, for each token:

- `name`: what the manager typed, trimmed, 1 to 60 characters counted in code points, without a NUL character, unique among the instance's tokens without letter case;
- `hash`: the lowercase hex SHA-256 of the whole token, like a CLI connection's; the token itself is never stored;
- `created_by`: the manager's account; `created_at`;
- `last_used_at`: null until its first use, then moved by each accepted request, at most once a minute;
- its [projects](#allowed-projects): all projects (the default, projects added later included) or a selection of one or more projects. A token that exists before this was added has all projects. A heartbeat never changes them.

A token does not expire: only its deletion or the [deactivation](accounts.md#deactivating-an-account) of its creator ends it, and reactivating the account brings none back. A change of its creator's role changes nothing: the token keeps working, stays listed, and its sessions stay attributed to that account. There is no limit on the number of tokens nor on the runners of a token.

### Allowed projects

A runner takes jobs only from its **allowed projects**: its own choice when it has one, else the projects of its token for a runner of a token, and all projects for a runner of a CLI connection. A runner's own choice is none (the default), `"all"` or a selection; for a runner of a connection, `"all"` is stored as no choice of its own. The allowed projects restrict [claims](#claiming-a-job) only: agents, labels and slots keep applying, a job is queued whether or not a runner is allowed its project, and the automatic dispatch is unchanged.

A change applies from the next claim: runs under way go on and queued jobs stay queued. Removing a project removes it from every selection; a selection left empty stays a selection that allows no project, never all projects, and reads `[]`. A repeated id of a selection counts once.

A manager chooses them on the [Runners page](#choosing-projects), or through the routes below (see [Runner token routes](#runner-token-routes) and [The runners routes](#the-runners-routes)). Checks of `projects`, each `400` with `"field": "projects"`, in this order: `Projects must be "all" or a list of project ids` (any other value, a missing one on a `PUT`, `null` on a token, an entry that is not a whole number from 1 to `Number.MAX_SAFE_INTEGER`), `Select at least one project` (an empty list), then `Unknown project <id>` (the first id of the list that no project has, also for a project removed while the request runs). Nothing is stored on a refusal. Of two `PUT`s at once on one token or runner, the last write wins and both answer `204`.

### Runner token routes

These routes take the session cookie, like every route outside `/api/cli/`; a runner token counts for nothing there. Each one starts with the shared answers (`413` `{ "error": "Body too large" }`, `415` `{ "error": "JSON body expected" }`, `503` while the database does not answer to check the session, `401` `{ "error": "Not signed in" }`), then answers `403` `{ "error": "Managers only" }` for a dev.

- `GET /api/runner-tokens` answers `200` `{ "status": "ok", "tokens": [{ "id", "name", "createdBy": { "id", "name" }, "createdAt", "lastUsedAt", "runners": <n>, "projects" }] }`, sorted by name without letter case, then by id, with no pagination; `runners` counts its runners that are online; `projects` is `"all"` or `[{ "id", "name" }]` sorted by name without letter case, then id. `503` `{ "status": "unreachable", "refreshSeconds": <n> }` while the database does not answer.
- `POST /api/runner-tokens` with `{ "name": "<text>", "projects": "all" | [<id>, …] }` (`projects` optional, missing means `"all"`) answers `201` `{ "id", "name", "token": "fdr_…" }`. Then, in this order: `400` `{ "error": "Name must be 1 to 60 characters", "field": "name" }`, also for a missing `name` or one that is not a string; the two [checks of `projects`](#allowed-projects) that need no database; `503` while the database does not answer; `400` `Unknown project <id>`; `409` `{ "error": "A token named <name> already exists", "field": "name" }`, also for the second of two creations of one name at once; `503` while the database does not answer to store it. Unknown fields are ignored.
- `PUT /api/runner-tokens/<id>/projects` with `{ "projects": "all" | [<id>, …] }` replaces the token's projects and answers `204`. Order: `404` `{ "error": "Runner token not found" }` for an id that is not a whole number; the two checks of `projects` that need no database; `503` while the database does not answer; `404` `{ "error": "Runner token not found" }` for an unknown token; `400` `Unknown project <id>`.
- `DELETE /api/runner-tokens/<id>` answers `204`; `404` `{ "error": "Runner token not found" }` for an unknown id or one that is not a whole number; `503` while the database does not answer.

## The Runners page

`Runners`, in the sidebar after `Jobs` for every account (see [Sidebar](navigation.md#sidebar)), opens `/runners`. It shows its content under the [welcome screen](navigation.md#welcome-screen) too. The header reads `Runners` with the summary `<online> online · <total> runners` (`1 runner`; `0 online · 0 runners` with none). The page has no period pills, and the project select changes nothing on it.

A table lists every runner, with no limit; it scrolls inside its box on a narrow screen. Online runners come first, then by name without letter case, then by id. Its columns:

- `Runner`: its name. `Account`: the name of the account of its CLI connection; for a runner of a runner token, `<token name> (token)`, for every role.
- `State`: `Online` (success tone) or `Not responding` (neutral tone), with `Last seen <relative time>` under it (`just now`, `3 min ago`, `2 h ago`, `5 d ago`) and the exact time in a tooltip.
- `Agents`: one pill per agent it reports, read like the agent tags of the sessions pages (`Claude Code`, `Codex`, or any other name as stored); `None` when there is none.
- `Labels`: one pill per label; nothing when there is none.
- `Projects`, after `Labels`, for every role: the runner's [allowed projects](#allowed-projects): `All projects`, the names of the projects joined by `, ` (all of them show and wrap), or `None` for an empty selection. A runner with a choice of its own shows `Own choice` under them, styled like the `Last seen` line.
- `Slots`: `<busy> / <slots>`, where `<busy>` is the number of its runs that have not ended, shown as it is even above `<slots>` (`2 / 1` just after a restart with fewer slots).
- `Version`: the CLI version it reports.
- For a manager, a last column: every runner, online or not, has an `Edit projects` button (accessible name `Edit projects of <name>`), and a not-responding runner with no run under way has a `Remove` button after it (accessible name `Remove <name>`); other runners have no `Remove`.

With no runner, the page shows `No runner yet.`, the line `Start one in a container or a virtual machine with:`, then the commands `factorydeck login <address>` and `factorydeck runner start <address>`, each with a `Copy` button like the [install guide](cli.md#the-cli-connections-page)'s, where `<address>` is the address the page is open at. Under them, every account reads `Or run it in Docker: see Running a runner in Docker.`, the last four words linking to [the guide](../runner.md) on `main` in FactoryDeck's repository, opened in a new tab. For a manager, it adds the line `Or put a runner token in its .env: see Runner tokens below.`

The page reloads every `refreshSeconds` and keeps its rows while it reloads; it shows `Loading…` until the first answer, and `Database unreachable. Try again in a moment.` while the database does not answer (see [Loading, empty and errors](navigation.md#loading-empty-and-errors)).

### The Runner tokens section

For a manager, the page shows a `Runner tokens` section under the runners table, or under the empty state: an `h2` `Runner tokens` with a `New token` button next to it. A dev does not see it, and the page does not ask for the tokens. It appears once the runners have answered, then loads on its own: `Loading…` until its first answer, `Database unreachable. Try again in a moment.` while the database does not answer, `No runner token yet.` with no token. It reloads with the page, every `refreshSeconds`, and keeps its rows while it reloads; a reload that gets no answer keeps them. A reload answered `403` (the account is no longer a manager) hides the section. From then on the page stops asking for the tokens; a later page load shows the section again for a manager. A `New token` or `Revoke` dialog open at that moment stays until it is closed, so a token just created can still be copied and a revoke under way shows its own answer.

A table lists the tokens of `GET /api/runner-tokens` in its order; it scrolls inside its box on a narrow screen. Its columns:

- `Name`: the token's name. `Projects`, after `Name`: the token's projects, read like the runners table's (`All projects`, the names joined by `, `, or `None`). `Created by`: the name of the manager who created it.
- `Created` and `Last used`: relative times (`3 min ago`, `2 h ago`) with the exact time in a tooltip; `Last used` reads `Never` for a token never used.
- `Runners online`: the number of its runners that are online, a plain number (`0` included).
- An `Edit projects` button (accessible name `Edit projects of <name>`), then a `Revoke` button (accessible name `Revoke <name>`).

**Creating a token.** `New token` opens a dialog `New runner token` with a `Name` field, a `Projects` choice under it (see [Choosing projects](#choosing-projects): `All projects`, selected by default, or `Selected projects`) and the buttons `Cancel` and `Create`. `Create` trims the name; a name that is not 1 to 60 characters (counted in code points, as the server counts them) gets `Name must be 1 to 60 characters` under the field, without a request, and `Selected projects` with nothing checked gets `Select at least one project` under the choice, also without a request; both messages show together, with the focus on `Name`. While `POST /api/runner-tokens` runs, the button reads `Creating…`, `Cancel` is disabled, and neither Escape nor a click on the backdrop closes the dialog. A `400` with `"field": "projects"` shows its message under the choice, any other `400` or a `409` under the field; a `403` shows the API's message (`Managers only`) under the buttons, a `503` `Database unreachable. Try again in a moment.`, and no answer `Could not reach the server`. A `201` whose body cannot be read also shows `Could not reach the server`, and the runners table and the token list still reload, since the token was stored.

On `201`, the dialog shows the token in a read-only `Token` field with a `Copy` button like the [install guide](cli.md#the-cli-connections-page)'s, which takes the focus, the line `Copy it now: it is not shown again.`, then, under `In a runner's .env:`, the lines `FACTORYDECK_URL=<address>` and `FACTORYDECK_RUNNER_TOKEN=<token>` with their own `Copy` button, where `<address>` is the address the page is open at (see [The runner's environment](#the-runners-environment)), and a `Done` button. Only `Done` closes the dialog then: Escape and the backdrop do nothing. The runners table and the token list reload on the `201`. The token lives only in the dialog: it never goes in the address, the browser's storage or the logs, and closing the dialog drops it from the page. When the dialog closes, the focus goes back to `New token`.

**Revoking a token.** `Revoke` asks `Revoke <name>?` with `Every runner that uses it stops: <n> online now.` and the buttons `Cancel` and `Revoke` (danger), where `<n>` is the row's `Runners online` as last loaded, updated by each reload that lists the tokens (a reload answered `503` keeps the last value). Confirming sends `DELETE /api/runner-tokens/<id>`; while it runs, the button reads `Revoking…` and the dialog cannot be closed. On `204`, or on `404` (the token was already gone), the dialog closes, the row leaves the list at once, and the runners table and the token list reload; the focus moves to the `Revoke` button of the row that took its place (the new last row when it was the last), or to the page when no token is left. Any other answer keeps the dialog open with a message: the API's message on a `403`, `Database unreachable. Try again in a moment.` on a `503`, `Could not reach the server` without an answer.

### Choosing projects

A manager chooses the [allowed projects](#allowed-projects) of a token when creating it, and later of a token or of one runner, with an `Edit projects` button. The projects come from `GET /api/admin/projects` (`id`, `name`, `remote`), loaded once each time a dialog opens and sorted by name without letter case. The edit dialog is titled `Projects of <name>`, has the buttons `Cancel` and `Save`, and opens on the stored choice. Its `Projects` choice is a select with:

- for a token: `All projects` or `Selected projects`;
- for a runner of a token: `Same as its token` (no choice of its own, sent as `null`), `All projects` or `Selected projects`;
- for a runner of a CLI connection: `All projects` (no choice of its own, sent as `null`) or `Selected projects`.

`Selected projects` shows one checkbox per project, with its remote as a hint; the list scrolls inside the dialog past about 10 projects. Going to `All projects` and back keeps the checks, and the checkboxes are hidden when they do not apply. A stored project missing from the loaded list is dropped silently. `Save` (or `Create`) with `Selected projects` and nothing checked shows `Select at least one project` under the choice, without a request. While the list loads, `Selected projects` shows `Loading…`; when it cannot be loaded (a `403`, a `503` or no answer), it shows `Could not load the projects.`; in both cases `Save` and `Create` are disabled with it, `All projects` still works, and the next opening tries again. With no project in the team, `Selected projects` is disabled with `No project in the team yet.` under the choice; a stored empty selection opens on `Selected projects`, and `Save` stays disabled until another option is picked.

While `PUT /api/runner-tokens/<id>/projects` or `PUT /api/runners/<id>/projects` runs, the button reads `Saving…`, `Cancel` is disabled, and neither Escape nor a click on the backdrop closes the dialog. On `204` the dialog closes, the runners table and the token list reload, and the focus goes back to the button that opened it. A `400` shows its message under the choice; a `403` or `404` shows the API's message under the buttons, a `503` `Database unreachable. Try again in a moment.`, and no answer `Could not reach the server`. A refusal keeps the dialog and its entries; a `404` also reloads the runners table and the token list. A reload of the page while a dialog is open does not change what the person has checked. When the button that opened a dialog is gone as it closes, the focus moves as after [`Remove`](#removing-a-runner) (or `Revoke`).

### Removing a runner

`Remove` asks `Remove <name>?` with `It comes back if it asks for work again.` and the buttons `Cancel` and `Remove` (danger). Confirming sends `DELETE /api/runners/<id>`; while it runs, the button reads `Removing…` and the dialog cannot be closed. On `204`, or on `404` (the runner was already gone), the dialog closes, the row leaves the list at once, the summary follows and the page reloads; the focus moves to the `Remove` button of the row that took its place (the new last row when it was the last), or to the page when that row has no `Remove` button or no row is left. Any other answer keeps the dialog open with a message: the API's message on a `409`, `Database unreachable. Try again in a moment.` on a `503`, `Could not reach the server` without an answer.

Removing a runner deletes its row only, not its CLI connection nor its runner token: the machine stays logged in, and its next heartbeat (under the same name, for a runner of a token) creates it again, with a new id.

### The runners routes

`GET /api/runners`, for any signed-in account, answers `200` `{ "status": "ok", "refreshSeconds": <n>, "runners": [{ "id", "name", "account": { "id", "name" }, "runnerToken", "online", "lastSeenAt", "agents", "labels", "slots", "busy", "version", "ownProjects", "allowedProjects" }] }`, in the page's order, and `503` `{ "status": "unreachable", "refreshSeconds": <n> }` while the database is unreachable. `runnerToken` is `{ "id", "name" }` for a runner of a token and `null` for a runner of a connection; `account` of a runner of a token is the token's creator. `online` is computed by the server when it answers; a runner whose connection is past its 30 days, or a runner of a token not seen for 30 days, is not listed. `ownProjects` is `null` (no choice of its own), `"all"` or `[{ "id", "name" }]`; `allowedProjects` is `"all"` or such a list; both lists are sorted by name without letter case, then id.

`PUT /api/runners/<id>/projects` with `{ "projects": null | "all" | [<id>, …] }` replaces the runner's own choice (`null` removes it) and answers `204`, whether the runner is online or not. For a manager only (`403` `{ "error": "Managers only" }`), then in this order: `404` `{ "error": "Runner not found" }` for an id that is not a whole number; the two checks of `projects` that need no database; `503` while the database is unreachable; `404` `Runner not found` for every runner the list does not show; `400` `Unknown project <id>`.

`DELETE /api/runners/<id>` answers, checking in this order:

- `403` `{ "error": "Managers only" }` for a dev;
- `404` `{ "error": "Runner not found" }` for an id that is not a whole number, an unknown runner, a runner whose connection is past its 30 days, or a runner of a token not seen for 30 days;
- `409` `{ "error": "<name> is online" }`, then `409` `{ "error": "<name> still holds a job" }` when one of its runs has not ended;
- `204` once deleted; `503` while the database is unreachable.

The removal is one conditional delete, taken after a lock on the runner's row: the row goes only if it is still not responding and has no run that has not ended. When nothing was deleted, the server reads the row again to choose between `404` and each `409`, so a heartbeat or a run started at the same time is never lost.

## The heartbeat

`POST /api/cli/runner/heartbeat`, with the token of a CLI connection, records the runner of that connection; with a [runner token](#runner-tokens), it records the runner of that token named by the `X-FactoryDeck-Runner` header (see [The runner protocol](#the-runner-protocol)). It answers `200` `{ "runnerId": <id>, "heartbeatSeconds": 30, "cancel": [<run id>, …], "drop": [<run id>, …] }`, where `heartbeatSeconds` is the number of seconds until the next heartbeat. It counts as a use of the connection or of the runner token.

The body is `{ "instance": "<id>", "start": true, "version": "<cli version>", "agents": ["claude-code", …], "labels": ["gpu", …], "slots": <n>, "runs": [<run id>, …] }`. A runner process sends `"start": true` on its heartbeats until the first one that answers `200`, and no `start` after that. `runs` lists the runs the runner is executing or whose completion it has not yet seen accepted:

- each listed run that belongs to this runner and has not ended gets its [lease](#the-lease) renewed to now + 10 minutes;
- `cancel` lists, by id, every run of this runner that has not ended and whose job has a cancel requested, listed or not: the runner stops it and completes it as `cancelled`;
- `drop` lists, by id, the listed runs that are not this runner's, have ended or no longer exist (removing a project deletes its runs): the runner stops them without reporting.

- **The first heartbeat** of a connection creates its runner, named after the connection's machine, with `started_at` and `last_seen_at` set to now, whatever its `start`. The first heartbeat of a name with a runner token creates the runner of that token with that name the same way. A heartbeat whose name differs from a stored one of the token only by letter case is that same runner, and the stored spelling is kept.
- **A later heartbeat** with the stored `instance` updates `version`, `agents`, `labels`, `slots` and `last_seen_at`.
- **A restarted runner takes over**: a heartbeat with `"start": true` and another `instance` than the stored one is always accepted, however recently the runner was seen. It stores the new `instance`, sets `started_at` to now and updates the other fields. Every run of that runner that has not ended ends at once, with outcome `lost`, and its job ends: `failed` with `Runner <name> was restarted`, or `cancelled`, with its [cancel text](#jobs), when a cancel was requested on it.
- **The old process of a restarted runner**: a heartbeat without `"start": true` whose `instance` differs from the stored one answers `409` `{ "error": "This runner was restarted elsewhere" }` and changes nothing.
- The heartbeats of one connection, or of one runner token, are handled one at a time: of two first heartbeats sent together, the second is handled as a later heartbeat. A connection or a runner token deleted while its heartbeat is handled answers `401` `{ "error": "Run factorydeck login" }` and stores nothing.

The body is checked in this order; the first failure answers `400` `{ "error": "<message>", "field": "<field>" }` and stores nothing:

| Field      | Accepted                                                                                                                                                                                      | Message                                                         |
| ---------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| `instance` | A string of 16 to 64 characters from `A-Z a-z 0-9 _ -`.                                                                                                                                       | `Instance must be 16 to 64 letters, digits, - or _`             |
| `start`    | `true` or `false`; missing means `false`.                                                                                                                                                     | `Start must be true or false`                                   |
| `version`  | A string of 1 to 40 characters once trimmed, without a NUL character.                                                                                                                         | `Version is required`                                           |
| `agents`   | A list, possibly empty, of at most 10 names of 1 to 40 characters from `a-z 0-9 -` once trimmed and lower-cased. Required. A name listed twice is kept once, at its first place.              | `Agents must be a list of agent names`                          |
| `labels`   | Missing means none; else a list of at most 20 names matching `[a-z0-9][a-z0-9._-]{0,39}` once trimmed and lower-cased. A name listed twice is kept once; they are stored sorted by code unit. | `Labels must be at most 20 names of letters, digits, ., _ or -` |
| `runs`     | Missing means none; else a list of at most 16 positive whole numbers. An id listed twice is kept once.                                                                                        | `Runs must be a list of run ids`                                |
| `slots`    | A whole number from 1 to 16.                                                                                                                                                                  | `Slots must be a whole number from 1 to 16`                     |

Unknown fields are ignored, so later CLI versions can add some. A body that is valid JSON but not an object, malformed JSON or an empty body counts as `{}` and fails on `instance`.

When several answers apply, the first wins, as on every route under `/api/cli/`: `413` for a body over 1 MB, `415` for a body sent with another `Content-Type` than `application/json`, `503` while the database is unreachable or `401` for a missing or refused token, then the `400` checks in their order, then the `409`. Nothing is stored unless the answer is `200`.

## Jobs

A job is one issue of a project handed to the runners. It stores:

- the project and the issue number;
- the `agent`: [the project's agent](data.md#factory-settings) when the job was last queued, or `claude-code` when the project's remote has not been collected;
- its [`kind`](#kinds): `build`, `fix`, `answer` or `changes`;
- `comment_url`: the git host URL of the person's comment an `answer` or `changes` job acts on (at most 500 characters), set exactly for those two kinds;
- `pull_request`: the pull or merge request a `changes` job acts on (a number above 0), set exactly for that kind;
- `runs_on`: the [runner labels](#runner-labels) the job needs (at most 20), copied from the project's `runner_labels` each time the job is queued;
- `model` and `effort`: the model and reasoning effort its agent [runs with](#how-a-runner-runs-a-job), copied from the [project's](projects.md#how-a-project-is-stored) each time the job is queued, by creation (a person's `Build` or `Fix`, the automatic dispatch, an answer or a change request) or Run again; empty when the project has none, and for every job queued before they existed. Changing the project's settings changes no job already queued or running;
- `auto`: whether the automatic dispatch queued it (false for a job a person queued). An automatic job has no creator; a job whose account was deleted has none either;
- its `state`: `queued`, `running`, `succeeded`, `failed` or `cancelled`. A project has at most one `queued` or `running` job per issue;
- who created it and when, and when it was last queued;
- when a cancel was requested and by whom (the first cancel), or the reason of a cancel requested without an account (at most 500 characters);
- when it finished, the agent's last message (`result`, at most 4000 characters) and why it failed or was cancelled (`failure`, at most 500 characters).

The `failure` of a cancelled job, its **cancel text**, is the reason of its cancel when it has one; otherwise `Cancelled by <name of the account>`, or `Cancelled by a removed account` when that account is gone. A deleted account leaves the jobs it created or cancelled without one.

### Kinds

Each job does one kind of work:

- `build`: build a feature with build-feature.
- `fix`: fix a bug with fix-bug.
- `answer`: write a person's answer to spec questions into the spec, then build or fix the issue by its kind.
- `changes`: address a person's review comment on the issue's pull request, then ship it again.

A job queued from `POST /api/jobs` is a `fix` when its issue is a bug (it carries the project's [bug label](outcomes.md#kinds) when the job is created) and a `build` otherwise. A person's [answer to spec questions](features.md#spec-questions-and-answers) queues an `answer` job, for a feature or a bug alike, with the URL of the posted comment. Run again keeps the kind. Jobs created before kinds existed are `build`.

### Runner labels

A project's `runner_labels` (see [Projects](projects.md#how-a-project-is-stored)) name what a runner needs to run its jobs, such as `gpu`. Each job copies them into its `runs_on` when it is queued, by creation or Run again; changing a project's `runner_labels` changes no job already queued, which keeps its `runs_on` until someone cancels it and runs it again. A runner [claims](#claiming-a-job) a job only when the `labels` of its last heartbeat hold every label of `runs_on`, compared exactly; an empty `runs_on` matches any runner.

### Runs and events

Each attempt at a job is a **run**: its attempt number (from 1), the runner and the runner's name (kept when the runner goes), when its job was queued for it (`queued_at`: the job's `queued_at` at the moment the run was claimed, so running the job again changes nothing on its earlier runs), when it started, when its lease expires, when it ended with its outcome (`succeeded`, `failed`, `cancelled`, `idle` or `lost`; a run has an outcome exactly when it has ended), the agent's exit code, the bytes of output recorded and whether the recording stopped. It also keeps its own `failure` (the text its end gave the job, cut to 500 characters, kept when the job is run again; none for a run that succeeded) and its `session_id`: the id of the main session of the agent the runner started for it, as that session is stored once [pushed](cli.md#factorydeck-push), set when the run is completed and empty until then. `session_id` is not unique, has no foreign key and is stored as sent, untrimmed; a session id whose session was never pushed is kept as sent, and removing a session or a project changes nothing more than for any other run. A run the lease ended as `lost` keeps no session id. A run of an older instance that ended before these fields existed has none of them, except that the latest run of a job takes the job's `queued_at` when it started at or after it, and, when the job is `failed`, the job's `failure`.

Each run keeps its **events** in order (sequence from 1): when the runner saw it, its kind (`text`, `action`, `failure`, `notice` or `summary`) and its message (at most 4000 characters).

[Removing a project](data.md#removing-a-project) deletes its jobs, their runs and their events.

### Lengths

Every length is counted in UTF-16 code units (the length of a JavaScript string); a text cut to its limit never splits a surrogate pair. The database checks the same limits in characters, which never count more than code units, as a safety net.

## The queue

A member of the team, dev or manager, asks the instance to build an issue by queuing a job for it. A queued job waits with no time limit, until a runner that reports its agent, holds every label of its `runs_on` and has a free slot takes it, or someone cancels it. Each runner takes, among the queued jobs it can take, the oldest `queued_at` first: a job no runner can take never holds the others back. There are no priorities and the queue cannot be reordered. A job that no online runner can take waits too, and says so in `waitingFor`. There is no cap on queued jobs: a project has at most one queued or running job per issue, and a job may have any number of runs (only Run again adds one).

### States

- `queued`: waiting for a runner.
- `running`: a runner took it and runs the agent.
- `succeeded`: the agent exited with code 0. It does not mean the issue was built: every screen shows it as `Finished`, the job's `result` says what happened, and the issue's stage on the board stays the truth.
- `failed`: the agent or its runner failed; `failure` says why.
- `cancelled`: someone cancelled it, or the project's remote changed; `failure` holds its [cancel text](#jobs).

`succeeded`, `failed` and `cancelled` are the **ended** states. The routes below move a job from `queued` to `cancelled` and from an ended state back to `queued`; a runner moves it to `running` and ends it.

The checks below read the stored [git host collection](data.md#git-host), which can lag behind the git host; nothing calls the git host. A project never collected (with no git host token, for example) refuses every issue with `Issue #<n> was not collected`. Any open collected issue can be queued, whatever its labels, stage or kind. An issue closed or relabelled after its job was queued changes nothing: the job stays queued.

### The routes

Every route below needs a signed-in account, dev or manager; a CLI token counts for nothing. Before the answers each route lists come the shared checks of every `/api/` route: `413` for a body over 1 MB, `415` for a body that is not JSON, then `401` `{ "error": "Not signed in" }` or `503` while the database is unreachable. Nothing is stored unless the answer is `200` or `201`. Times are ISO 8601 in UTC with milliseconds.

#### A job

Every route answers a job as:

```
{ "id", "project", "projectName", "issue": { "number", "title" }, "issueKind", "agent", "kind",
  "runsOn", "auto", "commentUrl", "pullRequest", "model", "effort", "state",
  "createdBy": { "id", "name" } | null, "createdAt", "queuedAt", "startedAt", "finishedAt",
  "runner", "result", "failure", "cancelRequested", "waitingFor", "lastAction" }
```

- `project` is the project's slug and `projectName` its name, as in the features API; `issue.title` is the collected title, or `null`.
- `issueKind` is the issue's [kind](outcomes.md#kinds), `"bug"` or `"feature"`, read at each request from the issue's current stored labels and the project's current bug label, or `null` for an issue not collected. It is never stored on the job: a relabel on the git host shows at the next collection, and it can differ from what the job's `kind` was chosen from.
- `createdBy` is `null` once that account is deleted.
- `startedAt` and `runner` (the runner's name) come from the job's latest run while it is `running` or ended; they are `null` without a run, and while it is `queued`, even after a Run again. A Run again cancelled while still queued keeps showing the previous run: the job is `cancelled` with its [cancel text](#jobs) in `failure`, its `queuedAt` is later than that `startedAt`, and `lastAction` is `null`.
- `cancelRequested` is `true` while a cancel waits for the runner of a running job.
- `kind`, `runsOn` (a list), `auto`, `commentUrl` (or `null`), `pullRequest` (a number, or `null`), `model` (or `null`) and `effort` (or `null`) are the stored [job fields](#jobs).
- `waitingFor` is `null` for a job that is not queued, and for a queued job that an [online](#runners) runner can take: one runner that reports the job's agent and holds every label of its `runs_on` (free slots are not considered). Otherwise it is `{ "agent": "<agent>" | null, "labels": [<missing labels>], "project": <boolean> }`, an online runner taking a job when it reports its agent, is allowed its [project](#allowed-projects) and holds its labels:
  - when no online runner reports the job's agent, `agent` is that agent, `labels` is empty and `project` is `false`;
  - otherwise, when no online runner reporting the agent is allowed the job's project, it is `{ "agent": null, "labels": [], "project": true }`;
  - otherwise `agent` is `null`, `project` is `false` and `labels` lists the labels of `runs_on` missing on the online runner reporting the agent and allowed the project that misses the fewest (ties: the lowest runner id), sorted by code unit. It is never empty: when each label is held by some runner but no runner holds them all, it still names what the closest runner lacks.
- `lastAction` is the message of the latest `action` event of a running job's latest run, else `null`.

#### `POST /api/jobs`

The body `{ "project": "<slug>", "issue": <n> }` queues a job for that issue and answers `201` with the job. The job takes the project's agent, its [kind](#kinds) from the issue (`fix` for a bug, `build` for a feature), the project's `runner_labels` as `runs_on`, the project's `model` and `effort`, `auto` false, `created_by` the signed-in account, and `created_at` and `queued_at` now. The body takes no kind, comment, pull request or labels. The first failing check answers:

1. `400` `{ "error": "Project is required", "field": "project" }` when `project` is not a non-empty string; `400` `{ "error": "Issue must be a positive whole number", "field": "issue" }` when `issue` is not a JSON number that is a whole number from 1 to 2147483647 (`"12"`, `12.5` and `0` are refused). A body that is not valid JSON or not an object reads as `{}`; unknown fields are ignored.
2. `404` `{ "error": "Project not found" }` for an unknown slug, matched exactly as the project select does (not trimmed, letter case kept), and for a project removed while the job is written.
3. `404` `{ "error": "Issue #<n> was not collected" }` when the collection stores no issue `<n>` for the project.
4. `409` `{ "error": "Issue #<n> is closed" }` when its stored state is not open.
5. `409` `{ "error": "Issue #<n> already has a job", "jobId": <id> }` when a job of that issue is queued or running. Of two requests at the same time for one issue (two creations, or a creation and a Run again), one wins and the other gets this answer with the winning job's id.

#### `GET /api/jobs`

Answers `{ "status": "ok", "refreshSeconds": <n>, "jobs": [...], "queue": { "queued": <n>, "oldestQueuedAt": <time or null> }, "counts": { "all", "queued", "running", "ended" } }`.

- `jobs`: every queued and running job and the 200 most recently ended ones (finished, failed or cancelled) that match `project` and `state`: the running jobs first, by the start of their latest run, latest first; then the queued ones, by `queued_at`, oldest first; then the ended ones, by `finished_at`, latest first. Ties go to the highest id. With `state`, only the jobs of that state, the 200 limit applying to `ended` only.
- `project` follows the project select: missing or empty means every project; an unknown slug lists none, with every count at 0.
- `state` is `queued`, `running` or `ended`, in lower case; missing or empty means all; another value answers `400` `{ "error": "Unknown state" }`. When it is repeated, its first value counts.
- `queue` counts the queued jobs of the selected projects and gives the oldest `queued_at`, whatever `state`. `counts` counts every job of the selected projects by state, whatever `state` and beyond the 200 listed.

#### `GET /api/jobs/<id>`

Answers `{ "status": "ok", "refreshSeconds": <n>, "job": <job>, "runs": [...] }`, with every run of the job by attempt, latest last: `{ "id", "attempt", "runner", "startedAt", "endedAt", "outcome", "exitCode", "recordingStopped", "queuedAt", "sessionId", "failure", "waitedMs", "tokens" }`, where `runner` is the run's runner name and `queuedAt`, `sessionId` and `failure` are each a value or `null`. `waitedMs` is the time from `queuedAt` to `startedAt` in milliseconds, 0 when negative, `null` without a `queuedAt`; `tokens` is the total tokens of the stored session `sessionId` names, sub-agents included, read when asked (`0` for a stored session with none), `null` without a `sessionId` or when no such session is stored. It ignores the project select. An unknown job, or an `<id>` that is not a positive whole number, answers `404` `{ "error": "Job not found" }`.

#### `POST /api/jobs/<id>/cancel`

Any signed-in account cancels a job, decided on its state at that moment, and gets `200` with the job:

- a **queued** job is `cancelled` at once: `finished_at` and the cancel time are now, the cancel is by the account, and `failure` is `Cancelled by <name>`;
- a **running** job, one a runner took meanwhile included, records the cancel time and account and stays `running` until its runner ends the run, as `cancelled` with its [cancel text](#jobs). A second cancel keeps the first time and account.

An ended job answers `409` `{ "error": "This job has already ended" }`, an unknown one `404` `{ "error": "Job not found" }`, and one whose project is removed while it is cancelled `404` `{ "error": "Project not found" }`. A body is ignored.

#### `POST /api/jobs/<id>/rerun`

**Run again** queues an ended job again. The first failing check answers: `404` `{ "error": "Job not found" }`; `409` `{ "error": "This job has not ended" }` for a queued or running job; then the issue checks of `POST /api/jobs` (`Issue #<n> was not collected`, `Issue #<n> is closed`, `Issue #<n> already has a job` with the other job's id). On success the job is `queued` again with `queued_at` now, and the project's agent, `runner_labels` (into `runs_on`), `model` and `effort` read again; its cancel, `finished_at`, `result` and `failure` are emptied; its creator and creation time stay (Run again does not record who pressed it), and so do its kind, `comment_url`, `pull_request`, `auto` and runs. It answers `200` with the job, or `404` `{ "error": "Project not found" }` when its project is removed while it is queued again. A body is ignored.

### What a change of remote does

When a manager [changes a project's remote](projects.md#what-changing-the-remote-does), in the same transaction, its queued jobs become `cancelled` with `finished_at` now and `failure` `The project's remote changed`, and its running jobs get a cancel with no account and the reason `The project's remote changed`, which becomes their `failure` when their run ends. A person's cancel has no reason.

Deactivating an account changes none of its jobs. [Removing a project](data.md#removing-a-project) deletes its jobs, which then answer `Job not found`.

## The runner protocol

A runner takes the next job of the queue, reports what its agent does and says how it ended. It never receives a command or a prompt from the instance: only the project, the issue number, the agent and the job's kind with what it acts on; it builds the command itself. The instance checks that a run belongs to the runner through the CLI connection of the token, or through the runner token and the runner's name.

Every route below takes the token of a CLI connection or a [runner token](#runner-tokens) and starts with the shared answers of every `/api/cli/` route: `413` `{ "error": "Body too large" }` for a body over 1 MB, `415` for a body that is not JSON, `503` `{ "status": "unreachable", "refreshSeconds": <n> }` while the database is unreachable, `401` `{ "error": "Run factorydeck login" }` for a missing or refused token. With a runner token, every request under `/api/cli/runner/` (the heartbeat included) carries the header `X-FactoryDeck-Runner: <name>`, which names the runner among the token's; without it, or with a name that is not 1 to 64 characters from `A-Z a-z 0-9 . _ -`, the route answers `400` `{ "error": "Runner name is required", "field": "X-FactoryDeck-Runner" }` before checking the body. With a connection token, the header is ignored. Unknown fields are ignored. A run id in a path that is not a positive whole number counts as an unknown run.

### Claiming a job

`POST /api/cli/runner/claim` with `{ "instance": "<id>", "exclude": ["<project slug>", …] }`. After the shared answers, the first failing check answers:

1. `400` `{ "error": "Instance must be 16 to 64 letters, digits, - or _", "field": "instance" }`, the heartbeat's rule; then `400` `{ "error": "Exclude must be a list of project slugs", "field": "exclude" }` when `exclude` is given and is not a list of at most 16 strings. A missing `exclude` means none; slugs match exactly, and unknown ones are ignored.
2. `409` `{ "error": "Send a heartbeat first" }` when the connection has no runner.
3. `409` `{ "error": "This runner was restarted elsewhere" }` when `instance` is not the runner's stored instance.

Then, when the runner has fewer runs that have not ended than its `slots`, it takes the queued job with the oldest `queued_at` (then the lowest id) whose project is among the runner's [allowed projects](#allowed-projects), whose agent is among the `agents` of its last heartbeat, whose `runs_on` labels are all among the `labels` of its last heartbeat (compared exactly; an empty `runs_on` matches) and whose project is not in `exclude` (an older CLI sends it, to keep one job per project; this CLI does not), whatever its issue's state now. A queued job it cannot take is skipped, never holding back a younger one. The job becomes `running`, gets its next run (attempt = the previous attempt + 1, the runner and its name, `queued_at` the job's, `started_at` now, a lease until now + 10 minutes), and the route answers `200`:

```
{ "run": { "id", "jobId", "attempt", "project": { "slug", "remote" }, "issue": <n>, "agent",
  "kind", "commentUrl", "pullRequest", "issueKind", "model", "effort" } }
```

where `remote` is the project's normalised remote (`github.com/owner/repo`), `kind`, `commentUrl` (or `null`), `pullRequest` (or `null`), `model` (or `null`) and `effort` (or `null`) are the job's, and `issueKind` is `"bug"` or `"feature"`: the issue's [kind](outcomes.md#kinds) from its current labels and the project's bug label at claim time, or `null` when the issue is no longer collected. Otherwise it answers `204` with no body. The claim locks the runner's row, and a job is taken by one claim only: two runners claiming together never get the same job, and claims sent together by one runner never exceed its slots. A claim is not a sign of life: a not-responding runner whose instance matches may claim, and only the heartbeat sets `last_seen_at`.

### Reporting events

`POST /api/cli/runner/runs/<id>/events` with `{ "events": [{ "sequence", "time", "kind", "message" }, …] }` stores the events of a run in order and answers `200` `{ "cursor": <n> }`, the highest stored sequence. After the shared answers, the first failing check answers:

1. `404` `{ "error": "Run not found" }` for a run that is not this runner's; `409` `{ "error": "This run has ended" }` for an ended run.
2. `413` `{ "error": "Batch too large", "limit": "events" }` for more than 128 events, then `413` `{ "error": "Batch too large", "limit": "bytes" }` for a request body over 400 KB (409,600 bytes).
3. `400` `{ "error": "Invalid event" }` when `events` is missing or not a list, an event's `kind` is not `text`, `action`, `failure`, `notice` or `summary`, its `message` is not a string, is over 4000 characters or holds the NUL character, its `sequence` is not a whole number from 1 to 2,147,483,647, the sequences of the batch are not strictly increasing, or its `time` is not an ISO 8601 time with seconds and `Z` or an offset (`2026-12-01T10:00:00Z`; `2026-12-01T10:00Z`, without seconds, is refused).
4. `409` `{ "error": "Event <n> differs from the stored one" }` when an event whose sequence is already stored has another kind or message (one with the same kind and message is accepted again); `409` `{ "error": "Events after <cursor> are missing" }` when a sequence leaves a gap after the stored ones.

A batch is stored whole or not at all. An empty `events` answers `200` with the current cursor. Messages are stored as received: the runner masks secrets and removes NUL characters before sending. A message holding a lone UTF-16 surrogate (a JSON `\ud800` escape) is stored with U+FFFD in its place, so sending that same batch again answers `409` `Event <n> differs from the stored one`.

**Recording cap.** A run records at most 5 MB (5,242,880 UTF-8 bytes) of messages. An event is stored while the run's recorded bytes plus the bytes of its message stay within that; the first event that would go over is stored instead, at its sequence and time, as a `notice` event `Recording stopped after 5 MB. The run goes on.` (whose bytes count too), and the run's recording stops. From then on, events are accepted without being stored and without the repeat, conflict and gap checks, and the cursor answered is the highest of the stored sequences and the sequences of the batch.

### Completing a run

`POST /api/cli/runner/runs/<id>/complete` with `{ "outcome": "succeeded" | "failed" | "cancelled" | "idle", "exitCode": <n> | null, "result": <text> | null, "failure": <text> | null, "sessionId": <text> | null }`. A missing `exitCode`, `result`, `failure` or `sessionId` means `null` (an older runner sends no `sessionId`). After the shared answers, the first failing check answers:

1. `404` `{ "error": "Run not found" }` for a run that is not this runner's.
2. `400` `{ "error": "Invalid completion" }` for an unknown outcome, an `exitCode` that is not a whole number from -2,147,483,647 to 2,147,483,647, or a `result` or `failure` that is not text or holds the NUL character, or a `sessionId` that is not `null` or a text of 1 to 200 characters without the NUL character.
3. For a run that has already ended: `200` changing nothing when its outcome and exit code are the ones sent, else `409` `{ "error": "This run has ended" }` (a run the lease ended as `lost` included).

Otherwise it ends the run (`ended_at` now, its outcome, exit code and `sessionId`) and its job, with `finished_at` now, and answers `200` `{}`:

| Outcome     | Job state   | Job `failure`                                                                        |
| ----------- | ----------- | ------------------------------------------------------------------------------------ |
| `succeeded` | `succeeded` | none                                                                                 |
| `failed`    | `failed`    | the `failure` sent, cut to 500 characters                                            |
| `idle`      | `failed`    | `No output for 30 minutes`                                                           |
| `cancelled` | `cancelled` | its [cancel text](#jobs) when a cancel was requested, else `Cancelled on the runner` |

The run keeps the same `failure` as its job (the job's `failure` of the table, none for `succeeded`). The job's `result` is the `result` sent, cut to 4000 characters, whatever the outcome. The runner's outcome wins over a cancel requested meanwhile: a run that succeeded makes its job `succeeded`.

### The lease

Every run has a lease, set to 10 minutes after the claim and renewed to now + 10 minutes by each heartbeat that lists it. Every minute, the instance ends each run that has not ended and whose lease has passed: outcome `lost`, and its job `failed` with `Runner <runner name> stopped responding`, or `cancelled` with its [cancel text](#jobs) when a cancel was requested on it (the run stays `lost`, with no session id, and takes the same `failure` as its job). No job is run again automatically. A run whose runner was deleted with its CLI connection or its runner token ends this way too, under the name it kept; a claim whose answer was lost on the network leaves a run the runner never lists, which ends `lost` after 10 minutes.

While the database is unreachable the sweep skips that minute. At the start of the instance, and at the first sweep after the database answers again, every lease of a run that has not ended is pushed to at least now + 10 minutes before the sweep, so an outage of the instance does not end the runs of runners that kept working.

### Reading the events of a run

`GET /api/jobs/<id>/runs/<run id>/events?after=<n>`, for any signed-in account like the [job routes](#the-routes), answers `200` `{ "cursor": <n>, "events": [{ "sequence", "time", "kind", "message" }], "ended": <bool> }`: up to 500 events with a sequence above `after` (0 when missing), by sequence. `cursor` is the last sequence answered, or `after` when there is none; `ended` is `true` once the run has ended. The first failing check answers `400` `{ "error": "after must be a whole number" }` when `after` is not a whole number from 0 to 9,007,199,254,740,991 (the largest whole number JSON numbers hold exactly), then `404` `{ "error": "Job not found" }` for an unknown job, then `404` `{ "error": "Run not found" }` for an unknown run or a run of another job; `503` while the database is unreachable.
