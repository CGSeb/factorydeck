# Running a runner in Docker

A [runner](product/runners.md) is a machine whose CLI takes jobs from your instance and builds each issue with a coding agent. The official runner image, `ghcr.io/cgseb/factorydeck-runner`, holds everything a runner needs: Node 24 with pnpm and yarn, `git`, `gh`, `glab`, the `docker` CLI with Compose, Claude Code, Codex, OpenCode and the `factorydeck` CLI. You copy two files, [`compose.yml`](../deploy/runner/compose.yml) and a `.env`, fill in the tokens and run `docker compose up -d`.

> [!WARNING]
> A runner lets coding agents run every command without asking for permission. Run it only in a container or a virtual machine, never on a workstation that holds your personal files.

## What the machine needs

- A Linux machine (`amd64` or `arm64`) with [Docker Engine](https://docs.docker.com/engine/install/) and its Compose plugin, and nothing else.
- The right to run a privileged container: `compose.yml` sets `privileged: true`, so the runner holds a Docker daemon of its own, in which a project's checks start their services. A privileged container can reach the host: give runners a machine of their own. See [Without privileged mode](#without-privileged-mode) when you cannot.
- A FactoryDeck instance, and outbound access to it, to your git host, to the agents' APIs and to the registries your projects pull from.

## Create a runner token

A manager creates runner tokens: on the instance's `Runners` page, in the `Runner tokens` section, press `New token`, name it, choose its `Projects` (`All projects`, or `Selected projects` to limit its runners to some projects) and copy it. One [runner token](product/runners.md#runner-tokens) can connect any number of runners, and revoking it disconnects them all.

A manager changes the projects of a token with `Edit projects` in the same section, and the projects of one runner with `Edit projects` in the runners table: a runner takes jobs only from its [allowed projects](product/runners.md#choosing-projects), its own choice when it has one, else its token's. A change applies from the next claim.

## Fill in `.env`

Put [`compose.yml`](../deploy/runner/compose.yml) and a copy of [`.env.example`](../deploy/runner/.env.example), named `.env`, in a folder of their own:

```bash
mkdir factorydeck-runner && cd factorydeck-runner
curl -fsSLo compose.yml https://raw.githubusercontent.com/CGSeb/factorydeck/main/deploy/runner/compose.yml
curl -fsSLo .env https://raw.githubusercontent.com/CGSeb/factorydeck/main/deploy/runner/.env.example
chmod 600 .env
```

The `.env` holds the runner's secrets: keep it readable by you only (`chmod 600 .env`). The setup prints none of them, and the runner masks the values of `FACTORYDECK_RUNNER_TOKEN`, `GH_TOKEN`, `GITLAB_TOKEN`, `CLAUDE_CODE_OAUTH_TOKEN`, `ANTHROPIC_API_KEY` and `OPENAI_API_KEY` in the events it sends. The agent of each job gets the runner's environment, these variables included: that is how it pushes and opens pull requests.

Fill in the two required variables, a git host token and an agent's login:

```bash
FACTORYDECK_URL=https://deck.example.test
FACTORYDECK_RUNNER_TOKEN=fdr_…
GH_TOKEN=…
CLAUDE_CODE_OAUTH_TOKEN=…
```

In `.env.example`, a required variable is an empty `NAME=` line, and an optional one is commented out with its default: remove the `#` to change it.

### Variables

| Variable                                       | Required | What it does                                                                                                                        |
| ---------------------------------------------- | -------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `FACTORYDECK_URL`                              | Yes      | The address of your instance, such as `https://deck.example.test`.                                                                  |
| `FACTORYDECK_RUNNER_TOKEN`                     | Yes      | A [runner token](product/runners.md#runner-tokens) of that instance. Not needed when a login is stored in the `runner-home` volume. |
| `GH_TOKEN`, `GH_HOST`                          | No       | A GitHub token, so jobs clone, push and open pull requests, and its host when it is not `github.com`.                               |
| `GITLAB_TOKEN`, `GITLAB_HOST`                  | No       | A GitLab token, so jobs clone, push and open merge requests, and its host when it is not `gitlab.com`.                              |
| `GIT_USER_NAME`, `GIT_USER_EMAIL`              | No       | The author of the agents' commits. Unset means the git host account's name and no-reply address.                                    |
| `CLAUDE_CODE_OAUTH_TOKEN`, `ANTHROPIC_API_KEY` | No       | Claude Code's login: a token from `claude setup-token`, or an API key.                                                              |
| `OPENAI_API_KEY`                               | No       | Codex's login.                                                                                                                      |
| `FACTORYDECK_RUNNER_NAME`                      | No       | The runner's name on the Runners page. Unset means the machine's name.                                                              |
| `FACTORYDECK_RUNNER_SLOTS`                     | No       | How many jobs it runs at once, from 1 to 16. Unset means 1.                                                                         |
| `FACTORYDECK_RUNNER_LABELS`                    | No       | Its labels, separated by commas.                                                                                                    |
| `FACTORYDECK_RUNNER_VERSION`                   | No       | The image version to run, such as `2.6.0`. Unset means `latest`.                                                                    |
| `FACTORYDECK_DOCKER`                           | No       | `off` starts no Docker daemon in the runner. Unset means a daemon when the container is privileged.                                 |
| `FACTORYDECK_SKILLS_SOURCE`                    | No       | Where the factorydeck-skills come from, `owner/repo` or a git URL. Unset means `CGSeb/factorydeck-skills`.                          |

[The runner's environment](product/runners.md#the-runners-environment) gives each variable's rules and what happens without it. The image's tags are those of the CLI: `<version>`, `<major>.<minor>` and `latest` for a stable version, `<version>` only for a pre-release.

## Start the runner

```bash
docker compose up -d
docker compose logs -f runner
```

At each start, the runner sets up git for the git host's token, its commit author, the agents it can run — Claude Code and Codex when the `.env` holds their login, OpenCode whenever its program is on the `PATH`, which the image always provides — the factorydeck-skills for each of them but OpenCode (installed, or updated to their latest version) and the hooks that send the agents' sessions, then prints one line such as `Runner build-1: Claude Code, OpenCode · git host github.com · skills 0.30.0`, and `Runner <name> connected to <url>`. An agent left out prints its reason (`Codex: no login, left out.`; OpenCode needs no login, so it is left out only when its program is not on the `PATH`), and without a git host token it says `No git host token: jobs cannot clone or push.` and still connects. A required variable missing stops the container with `Set <NAME> in the runner's .env.`, and Compose restarts it again and again until it is set.

`compose.yml` keeps two volumes. `docker-data`, on `/var/lib/docker`, holds the images the checks pull. `runner-home`, on `/home/runner`, holds the clones the runner builds in, the caches and a stored login; the runner works without it too, since each start rebuilds the setup from the `.env`, and its line may be removed from `compose.yml`. A variable removed from the `.env` removes its effect at the next start.

## Check the Runners page

The runner shows `Online` on the instance's `Runners` page, with its agents, labels and slots. Queue a job from the Jobs page, or from an issue, and it takes it within a few seconds.

## Several runners

**On many machines**, copy the same two files, the same `.env` included, to each machine: each runner is named after its machine, which `compose.yml` reads from the host's `/etc/hostname`, and keeps that name when its container is recreated. Starting a hundred runners is the same `.env` on a hundred machines. On a host without `/etc/hostname`, set `FACTORYDECK_RUNNER_NAME`.

**On one machine**, run one folder per runner, each with its own `compose.yml`, its own `.env` and its own `FACTORYDECK_RUNNER_NAME`: they share the machine's name otherwise, and keep replacing each other's runner on the instance. Compose names the project after its folder, and the container and the volumes after the project, so two folders with the same name, or the same `-p` or `COMPOSE_PROJECT_NAME`, share one container and its volumes. Two runners must never share `docker-data`.

```bash
for name in runner-a runner-b; do
  mkdir "$name"
  cp factorydeck-runner/compose.yml "$name"/
  (umask 077 && { grep -vE '^(# *)?FACTORYDECK_RUNNER_NAME=' factorydeck-runner/.env; echo "FACTORYDECK_RUNNER_NAME=$name"; } > "$name"/.env)
  (cd "$name" && docker compose up -d)
done
```

Never copy a volume that holds a `factorydeck login`: two containers would share one CLI connection. Renaming a folder gives its runner new, empty volumes.

To run several jobs at once in one runner instead, give it slots: `FACTORYDECK_RUNNER_SLOTS=2` in its `.env`. Jobs of one project may run at once, each in a clone of its own (`repo`, `slot-2/repo`, and so on, under the project's folder in `runner-home`; the runner never deletes them, so a project takes disk space for as many clones as the slots it has used). A project whose checks use a server set in the runner's environment (no test stack) then shares it between those jobs: give it a test stack, or run the runner with `--slots 1`.

## Upgrading

```bash
docker compose pull && docker compose up -d
```

The new container takes over the runner at once. The jobs the old one was running end `failed` with `The runner was stopped`: run them again from the Jobs page. The agents never update themselves in the image: a new image brings their new versions. To stay on a version, set `FACTORYDECK_RUNNER_VERSION`.

Nothing prunes `docker-data` automatically: the images the checks pulled stay there. To free it, run this in the runner's folder, which runs `docker system prune -af` in the container:

```bash
docker compose exec runner docker system prune -af
```

### Coming from the manual first start

Replace `compose.yml` in the same folder, and keep the `runner-home` volume: its stored login still works, so `FACTORYDECK_RUNNER_TOKEN` may stay empty, and the runner keeps the name it had at `factorydeck login`. `FACTORYDECK_URL` stays required. After a Docker-in-Docker sidecar, start with `docker compose up -d --remove-orphans`, which removes its container.

## The test stack of a project

A project whose checks need services can describe them once, in its own repository, as a test stack: a Compose file, and the variables that give the agent their addresses. The runner starts that stack before the agent of each of the project's jobs, under a project name of the run's own (`fd-run-<run id>`), gives the agent the variables, and removes the stack (`down -v`) once the run is completed, or dropped; the job keeps its slot until `down` ends or 2 minutes pass. The details are in [How a runner runs a job](product/runners.md#how-a-runner-runs-a-job).

In the project's `docs/agents/factory.yml`:

```yaml
checks:
  services:
    stack: compose.test.yaml
    stack_env:
      DATABASE_URL: 'postgresql://checks:checks@${db:5432}/checks'
      REDIS_URL: 'redis://${cache:6379}/0'
```

And in `compose.test.yaml`, at the project's root:

```yaml
services:
  db:
    image: postgres:18
    environment:
      POSTGRES_USER: checks
      POSTGRES_PASSWORD: checks
      POSTGRES_DB: checks
    ports: ['5432']
    healthcheck:
      test: ['CMD-SHELL', 'pg_isready -U checks -d checks']
      interval: 2s
      retries: 30
  cache:
    image: redis:7
    ports: ['6379']
    healthcheck:
      test: ['CMD', 'redis-cli', 'ping']
      interval: 2s
      retries: 30
```

- `stack` is a path relative to the repository's root, inside it; `stack: none`, or no `stack`, means no stack.
- Give each service a healthcheck: the runner waits until every service is healthy (`up --wait`), for 5 minutes at most, pulling and building included.
- Publish container ports without a host port (`'5432'`, never `'5432:5432'`): Compose then picks a free host port, so two jobs at once never collide. A fixed host port already taken fails the job.
- In `stack_env`, `${<service>:<port>}` becomes `127.0.0.1:<host port>` of that service's published container port; any other `${…}` stays as written. Quote the values in single quotes. They are committed: put there only the test credentials of the stack file, never a secret.
- Leave out what a runner's clone does not have: no `.env` file, no variable without a default, no `container_name`. Migrations stay in the checks (`checks.services.start`).

A stack runs in the runner's own Docker daemon, which `compose.yml` gives it. Give each runner its own daemon: a runner removes, when it starts, every `fd-run-<n>` Compose project it started itself and does not hold, as stacks a stopped runner left behind (it notes each stack it starts in `.stacks/` of its instance's folder, and leaves the stacks of any other runner on the daemon), one after the other and up to 2 minutes each, before its first claim; each one it could not remove prints `fd-run-<n>: could not remove the test stack: <reason>` in the container's log, and a list of projects it could not read prints `Could not list the test stacks left behind: <reason>`. The host's Docker socket does not support stacks: its published ports are not on the container's `127.0.0.1`, and its daemon is shared.

FactoryDeck's own repository is built this way: its [`compose.test.yaml`](../compose.test.yaml) holds a PostgreSQL server for the tests and a [Playwright browser server](https://playwright.dev/docs/docker) for the screenshots, so a runner started from the reference files builds it with no other setup. A browser in a container opens the app the runner serves through `host.docker.internal`, which the stack declares with `extra_hosts: ['host.docker.internal:host-gateway']`; the app must listen on `0.0.0.0` for that.

## A model server the agents reach

An agent reaches its model through a model server: an OpenAI-compatible endpoint the agent is configured to talk to. Which models an agent on a machine can reach is that agent's own configuration, on that machine: the runner stores no provider, no base URL and no key for one, and gives each job no address of one. Point the agent at your server with whatever configuration that agent takes for its providers; a local server such as [LM Studio](https://lmstudio.ai) or [Ollama](https://ollama.com) is one example of a model server among many, and any OpenAI-compatible one is reached the same way.

The address an agent uses for a server depends on how the runner runs and on the address the server listens on. For a server that listens only on its machine's loopback (`127.0.0.1`), the three ways of running a runner give:

| How the runner runs                                         | What `127.0.0.1` is to the agent | A server on the runner's machine, listening on its loopback                                                                                                                                                                                                                                                                                                                 |
| ----------------------------------------------------------- | -------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| On the machine, no container (`factorydeck runner start`)   | the machine's loopback           | The agent reaches it at `http://127.0.0.1:<port>`; the server needs no change.                                                                                                                                                                                                                                                                                              |
| In a container on the host's network (`network_mode: host`) | the host's loopback              | The agent reaches it at `http://127.0.0.1:<port>`; the server needs no change.                                                                                                                                                                                                                                                                                              |
| In a container on a bridge network (the default)            | the container itself             | The container does not reach it: a loopback listener is unreachable from the container. The server must listen on an address the container reaches — `0.0.0.0`, or the host's address on the network — and the agent then uses that address, such as `http://host.docker.internal:<port>` when the container declares `extra_hosts: ['host.docker.internal:host-gateway']`. |

Inside a runner container, `127.0.0.1` is the container itself, as it is inside a project's [test stack](#the-test-stack-of-a-project) containers: what a container reaches depends on its network mode, not on the runner, which adds no proxy, no port forwarding and no rewriting of addresses.

When the model server is on another machine, the agent reaches it at that machine's address on the network, in every mode; a server bound only to its own loopback is then unreachable from the runner whatever the mode, and must listen on an address the runner's network reaches, firewalled for it. So with a server listening on `0.0.0.0` on the runner's machine and a runner container on a bridge network, an agent whose configuration takes an OpenAI-compatible base URL names `http://host.docker.internal:<port>/v1` (or the host's address), while the same server is `http://127.0.0.1:<port>/v1` to a runner outside a container or on the host's network.

## Other toolchains

The image holds Node only. A project whose checks need another toolchain gets it from an image built on top of the runner's:

```dockerfile
FROM ghcr.io/cgseb/factorydeck-runner:2.6.0
RUN apt-get update \
    && apt-get install -y --no-install-recommends python3 python3-venv \
    && rm -rf /var/lib/apt/lists/*
```

Leave the image's user as it is: its entry point starts as root to run the Docker daemon, then runs the runner as `runner`. A derived image that ends with `USER runner` gets no daemon, even with `--privileged`.

Install tools outside `/home/runner` (`/usr/local`, or with the system's package manager): a volume that already exists never receives what a new image puts in the home. Replace `image:` in `compose.yml` with `build: .` next to that `Dockerfile`.

## Without privileged mode

Where a privileged container is not allowed, remove `privileged: true` and the `docker-data` volume from `compose.yml`. The runner then starts no Docker daemon, prints `No Docker daemon in this runner: projects whose checks need their own services cannot run here.` and still takes jobs; a project with a test stack fails there with `This runner has no Docker daemon: the project's test stack cannot start.`

A project whose checks only need a database can use a server the runner reaches over the network: give its address in `DATABASE_URL` under `environment:` in `compose.yml`, and leave `stack` out of the project's `factory.yml`.

```yaml
services:
  runner:
    # …
    environment:
      DATABASE_URL: postgresql://checks:${CHECKS_DB_PASSWORD}@db.example.internal:5432/checks
```

A runner started without a container takes it from its own environment instead. The agent of each job gets the runner's environment, so `DATABASE_URL` set there reaches the checks of every job. Inside the container, `127.0.0.1` is the container itself: use a hostname or an address the container reaches. The server is then shared by every job: dedicate it to the checks, never use the instance's own database.

Not every runner has Docker. Give those that do a [runner label](product/runners.md#runner-labels), `docker`, with `FACTORYDECK_RUNNER_LABELS=docker` in their `.env`, and add `docker` to the `runner_labels` of each project with a stack: its jobs then go only to those runners, through their `runs_on`.
