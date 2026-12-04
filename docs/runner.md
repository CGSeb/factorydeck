# Running a runner in Docker

A [runner](product/runners.md) is a machine whose CLI takes jobs from your instance and builds each issue with a coding agent. The official runner image, `ghcr.io/cgseb/factorydeck-runner`, holds everything a runner needs: Node 24 with pnpm and yarn, `git`, `gh`, `glab`, the `docker` CLI with Compose, Claude Code, Codex and the `factorydeck` CLI. You bring the logins.

> [!WARNING]
> A runner lets coding agents run every command without asking for permission. Run it only in a container or a virtual machine, never on a workstation that holds your personal files.

## Requirements

- A Linux machine (`amd64` or `arm64`) with [Docker Engine](https://docs.docker.com/engine/install/) and its Compose plugin.
- A FactoryDeck instance and an account on it.
- Outbound access to the instance, to your git host and to the agents' APIs.

## Get the files

Put [`compose.yml`](../deploy/runner/compose.yml) and a copy of [`.env.example`](../deploy/runner/.env.example), named `.env`, in a folder of their own. Compose names the container and the volume after that folder, so give each runner on one machine [its own folder](#several-runners):

```bash
mkdir factorydeck-runner && cd factorydeck-runner
curl -fsSLo compose.yml https://raw.githubusercontent.com/CGSeb/factorydeck/main/deploy/runner/compose.yml
curl -fsSLo .env https://raw.githubusercontent.com/CGSeb/factorydeck/main/deploy/runner/.env.example
```

## Start it from its `.env`

The runner sets itself up from the `.env` at every start: no shell in the container, no login by hand, no plugin to install. Fill in `.env`:

| Variable                                       | Required | What it does                                                                                                                                                                                                                                                                   |
| ---------------------------------------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `FACTORYDECK_URL`                              | Yes      | The address of your instance, such as `https://deck.example.test`.                                                                                                                                                                                                             |
| `FACTORYDECK_RUNNER_TOKEN`                     | Yes      | A [runner token](product/runners.md#runner-tokens) of that instance. Not needed when a login is stored in the volume.                                                                                                                                                          |
| `GH_TOKEN`, `GITLAB_TOKEN`                     | No       | A token of your git host, so jobs clone, push and open pull requests. `GH_HOST` and `GITLAB_HOST` name a host other than `github.com` or `gitlab.com`.                                                                                                                         |
| `CLAUDE_CODE_OAUTH_TOKEN`, `ANTHROPIC_API_KEY` | No       | Claude Code's login: a token from `claude setup-token`, or an API key.                                                                                                                                                                                                         |
| `OPENAI_API_KEY`                               | No       | Codex's login.                                                                                                                                                                                                                                                                 |
| `GIT_USER_NAME`, `GIT_USER_EMAIL`              | No       | The author of the agents' commits. Empty means the git host account's name and no-reply address.                                                                                                                                                                               |
| `FACTORYDECK_RUNNER_NAME`                      | No       | The runner's name on the Runners page. Empty means the Docker host's name. A runner logged in from a shell, without a runner token, keeps the name it had at `factorydeck login`: the container's hostname, which `compose.yml` sets to this variable or `factorydeck-runner`. |
| `FACTORYDECK_RUNNER_SLOTS`                     | No       | How many jobs it runs at once, from 1 to 16. Empty means 1.                                                                                                                                                                                                                    |
| `FACTORYDECK_RUNNER_LABELS`                    | No       | Its labels, separated by commas.                                                                                                                                                                                                                                               |
| `FACTORYDECK_SKILLS_SOURCE`                    | No       | Where the factorydeck-skills come from, `owner/repo` or a git URL. Empty means `CGSeb/factorydeck-skills`.                                                                                                                                                                     |
| `FACTORYDECK_RUNNER_VERSION`                   | No       | The image version to run, such as `2.2.0`. Empty means `latest`.                                                                                                                                                                                                               |

[The runner's environment](product/runners.md#the-runners-environment) gives each variable's rules and what happens without it. The image's tags are those of the CLI: `<version>`, `<major>.<minor>` and `latest` for a stable version, `<version>` only for a pre-release.

Then start the runner:

```bash
docker compose up -d
docker compose logs -f runner
```

At each start, the runner sets up git for the git host's token, its commit author, the agents that have a login, the factorydeck-skills for each of them (installed, or updated to their latest version) and the hooks that send the agents' sessions, then prints one line such as `Runner build-1: Claude Code · git host github.com · skills 0.30.0`, and `Runner <name> connected to <url>`. It shows online on the Runners page. An agent without a login is left out (`Codex: no login, left out.`), and without a git host token it says `No git host token: jobs cannot clone or push.` and still connects. A required variable missing stops the container with `Set <NAME> in the runner's .env.`, and Compose restarts it again and again until it is set.

Everything the runner keeps lives in its home, `/home/runner`, a named volume: the clones the runner builds in and the caches, plus the logins of the shell route below. The runner works without it too: each start rebuilds the setup from the `.env`. A variable removed from the `.env` removes its effect at the next start.

## Or log in from a shell

Logins stored in the volume work as well, and stay until you remove them. Without a runner token, the runner takes the name the CLI saved at `factorydeck login`, the container's hostname then: `FACTORYDECK_RUNNER_NAME`, or `factorydeck-runner`. The image starts as root, so a shell opened in a running runner with `docker compose exec` or `docker exec` is root, with `/root` as its home: add `--user runner` there too (`docker compose exec --user runner runner bash`), or the logins land outside the volume.

Before any `docker compose up`, open a shell in the container once:

```bash
docker compose run --rm --user runner --entrypoint bash runner
```

Then, in that shell, log in to what you did not put in the `.env`:

1. Connect the CLI to the instance, in place of `FACTORYDECK_RUNNER_TOKEN`. It prints a URL and a code: open the URL in a browser, sign in and approve the code.

   ```bash
   factorydeck login https://deck.example.test
   ```

2. Log in to your git host with SSH, in place of a token: put a key in `~/.ssh`, add its public key to your git host, trust the host, and have git use SSH for its HTTPS addresses (replace `github.com` with your git host):

   ```bash
   ssh-keygen -t ed25519 -N '' -f ~/.ssh/id_ed25519 && cat ~/.ssh/id_ed25519.pub
   ssh-keyscan github.com >> ~/.ssh/known_hosts
   git config --global url."git@github.com:".insteadOf "https://github.com/"
   ```

   Then name the author of the agents' commits in the `.env` (`GIT_USER_NAME`, `GIT_USER_EMAIL`), or here with `git config --global user.name` and `user.email`.

3. Log in to the coding agents, in place of their variables. Claude Code: run `claude`, type `/login` and follow it, then `/exit`. Codex:

   ```bash
   codex login --device-auth
   ```

Leave the shell (`exit`), then start the runner with `docker compose up -d`: the setup finds these logins, installs the skills and the hooks, and starts the runner.

## Services for the checks

The runner runs each project's checks. A project whose checks need services, such as a database, needs them reachable from the container. There are two ways.

### A database the runner reaches

When the checks only need a database, give the runner a server it reaches over the network, and its address in `DATABASE_URL` under `environment:` in `compose.yml`:

```yaml
services:
  runner:
    # …
    environment:
      DATABASE_URL: postgresql://checks:${CHECKS_DB_PASSWORD}@db.example.internal:5432/checks
```

A runner started without a container takes it from its own environment instead. The agent of each job gets the runner's environment, so `DATABASE_URL` set there reaches the checks of every job. Inside the container, `127.0.0.1` is the container itself: use a hostname or an address the container reaches.

FactoryDeck's own checks (`pnpm db:ping`, then `pnpm db:migrate` and `pnpm check`) need:

- a PostgreSQL 18 server dedicated to the checks, never the instance's own database: every build migrates it to the schema of the main branch, and the tests create and drop scratch databases on it;
- a role with `CREATEDB`;
- `max_connections` of at least 300: parallel workers each run the test suite, and every database test file opens its own scratch database.

### A Docker daemon for the project's own services

For a project whose checks start their own services, such as a database started with Docker Compose, the runner needs a Docker daemon. The image runs its own when the container is privileged: add `privileged: true` to the `runner` service (`--privileged` with `docker run`) and a volume for `/var/lib/docker`, one per runner:

```yaml
services:
  runner:
    # …
    privileged: true
    volumes:
      - runner-home:/home/runner
      - runner-docker:/var/lib/docker

volumes:
  runner-home:
  runner-docker:
```

The entry point starts the daemon before the runner and stops it after; [The runner image](product/runners.md#the-runner-image) gives its modes, `FACTORYDECK_DOCKER=off` and `DOCKER_HOST`. Without `privileged: true`, the runner prints `No Docker daemon in this runner: …` at start.

A Docker-in-Docker sidecar is the other way: it gives the runner a daemon in a container of its own, which the runner reaches through `DOCKER_HOST`:

```yaml
services:
  dind:
    image: docker:dind
    hostname: ${FACTORYDECK_RUNNER_NAME:-factorydeck-runner}
    privileged: true
    restart: unless-stopped
    environment:
      DOCKER_TLS_CERTDIR: ''
    command: ['dockerd', '--host=tcp://127.0.0.1:2375', '--tls=false']
    volumes:
      - runner-home:/home/runner
      - dind-data:/var/lib/docker

  runner:
    image: ghcr.io/cgseb/factorydeck-runner:${FACTORYDECK_RUNNER_VERSION:-latest}
    env_file: .env
    network_mode: service:dind
    environment:
      DOCKER_HOST: tcp://127.0.0.1:2375
    depends_on:
      - dind
    restart: unless-stopped
    stop_grace_period: 30s
    volumes:
      - runner-home:/home/runner
      - /etc/hostname:/etc/host-hostname:ro

volumes:
  runner-home:
  dind-data:
```

- The runner shares the sidecar's network, so a port a project's Compose services publish on `127.0.0.1` reaches the runner, and the daemon, without TLS, listens only inside that network.
- The hostname belongs to the sidecar, so `hostname:` moves to `dind`.
- The runner's volume is also mounted at `/home/runner` in the sidecar, so a bind mount from a clone finds the same files.

Mounting the host's Docker socket (`/var/run/docker.sock`) instead would work too, but it gives the container, and every agent in it, control of the host.

### A test stack for each job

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

A stack needs a Docker daemon whose published ports reach the runner on `127.0.0.1`: the image's own daemon (above), or a sidecar that shares the runner's network, like the Docker-in-Docker one. Give each runner its own daemon: a runner without `DOCKER_HOST` removes, when it starts, every `fd-run-<n>` Compose project it does not hold, as stacks a stopped runner left behind, one after the other and up to 2 minutes each, before its first claim; each one it could not remove prints `fd-run-<n>: could not remove the test stack: <reason>` in the container's log, and a list of projects it could not read prints `Could not list the test stacks left behind: <reason>`. The host's Docker socket does not support stacks: its published ports are not on the container's `127.0.0.1`, and its daemon is shared.

Not every runner has Docker. Give those that do a [runner label](product/runners.md#runner-labels), `docker`, with `--label docker` after the image (or under `command:` in `compose.yml`), and add `docker` to the `runner_labels` of each project with a stack: its jobs then go only to those runners, through their `runs_on`. A job that reaches a runner without Docker fails with `This runner has no Docker daemon: the project's test stack cannot start.`

## Other toolchains

The image holds Node only. A project whose checks need another toolchain gets it from an image built on top of the runner's:

```dockerfile
FROM ghcr.io/cgseb/factorydeck-runner:2.2.0
RUN apt-get update \
    && apt-get install -y --no-install-recommends python3 python3-venv \
    && rm -rf /var/lib/apt/lists/*
```

Leave the image's user as it is: its entry point starts as root to run the Docker daemon, then runs the runner as `runner`. A derived image that ends with `USER runner` gets no daemon, even with `--privileged`.

Install tools outside `/home/runner` (`/usr/local`, or with the system's package manager): a volume that already exists never receives what a new image puts in the home. Replace `image:` in `compose.yml` with `build: .` next to that `Dockerfile`.

## Several runners

The same `.env` on many machines gives one runner per machine, each named after its Docker host: starting a hundred runners is the same `.env` on a hundred machines.

On one machine, run one container per runner, each with its own volume and its own `FACTORYDECK_RUNNER_NAME`: they share the host's name otherwise, and keep replacing each other's runner on the instance. Use one folder per runner, each with a name of its own and its own `compose.yml` and `.env`. Compose names the project after its folder, and the container and the volume after the project, so two folders with the same name, or the same `-p` or `COMPOSE_PROJECT_NAME`, share one container and one volume:

```bash
for name in runner-a runner-b; do
  mkdir "$name"
  cp factorydeck-runner/compose.yml "$name"/
  sed "s/^FACTORYDECK_RUNNER_NAME=.*/FACTORYDECK_RUNNER_NAME=$name/" factorydeck-runner/.env > "$name"/.env
done
```

Never copy a volume that holds a `factorydeck login`: two containers would share one CLI connection. Renaming a folder gives its runner a new, empty volume: its logins made from a shell are to be done again.

To run several jobs at once in one container, give it slots instead: `FACTORYDECK_RUNNER_SLOTS=2` in its `.env`.

## Upgrading

```bash
docker compose pull && docker compose up -d
```

The new container takes over the runner at once. The jobs the old one was running end `failed` with `The runner was stopped`: run them again from the Jobs page.

The agents never update themselves in the image: a new image brings their new versions.

## With `docker run`

Always give the home a named volume:

```bash
docker run -d --name factorydeck-runner --restart unless-stopped --stop-timeout 30 \
  --env-file .env -v factorydeck-runner:/home/runner -v /etc/hostname:/etc/host-hostname:ro \
  ghcr.io/cgseb/factorydeck-runner
```

`--stop-timeout 30` gives the runner time to stop cleanly, which takes up to about 20 seconds: with Docker's default of 10 seconds, `docker stop` kills it first.

The options after the image go to `factorydeck runner start` and win over the `.env`: a URL (first argument or `--server`; the runner token is only sent to the server of `FACTORYDECK_URL`), `--slots`, `--label` (which replaces `FACTORYDECK_RUNNER_LABELS`) or `--agent`. Without `-v`, Docker makes an anonymous volume and what the runner kept is lost with the container.

## Secrets

The `.env` holds the runner's secrets: keep it readable by you only (`chmod 600 .env`). The setup prints none of them, and the runner masks the values of `FACTORYDECK_RUNNER_TOKEN`, `GH_TOKEN`, `GITLAB_TOKEN`, `CLAUDE_CODE_OAUTH_TOKEN`, `ANTHROPIC_API_KEY` and `OPENAI_API_KEY` in the events it sends. The agent of each job gets the runner's environment, these variables included: that is how it pushes and opens pull requests.
