# Running a runner in Docker

A [runner](product/runners.md) is a machine whose CLI takes jobs from your instance and builds each issue with a coding agent. The official runner image, `ghcr.io/cgseb/factorydeck-runner`, holds everything a runner needs: Node 24 with pnpm and yarn, `git`, `gh`, `glab`, the `docker` CLI with Compose, Claude Code, Codex and the `factorydeck` CLI. You bring the logins.

> [!WARNING]
> A runner lets coding agents run every command without asking for permission. Run it only in a container or a virtual machine, never on a workstation that holds your personal files.

## Requirements

- A Linux machine (`amd64` or `arm64`) with [Docker Engine](https://docs.docker.com/engine/install/) and its Compose plugin.
- A FactoryDeck instance and an account on it.
- Outbound access to the instance, to your git host and to the agents' APIs.

## Get the files

Put [`compose.yml`](../deploy/runner/compose.yml) and a copy of [`.env.example`](../deploy/runner/.env.example), named `.env`, in a folder of their own, then set `FACTORYDECK_URL` in `.env` to your instance's address. Compose names the container and the volume after that folder, so give each runner [its own folder](#several-runners):

```bash
mkdir factorydeck-runner && cd factorydeck-runner
curl -fsSLo compose.yml https://raw.githubusercontent.com/CGSeb/factorydeck/main/deploy/runner/compose.yml
curl -fsSLo .env https://raw.githubusercontent.com/CGSeb/factorydeck/main/deploy/runner/.env.example
```

| Variable                     | Required | What it does                                                                                             |
| ---------------------------- | -------- | -------------------------------------------------------------------------------------------------------- |
| `FACTORYDECK_URL`            | Yes      | The address of your instance, such as `https://deck.example.test`.                                       |
| `FACTORYDECK_RUNNER_NAME`    | No       | The container's hostname, hence the runner's name on the Runners page. Empty means `factorydeck-runner`. |
| `FACTORYDECK_RUNNER_VERSION` | No       | The image version to run, such as `2.2.0`. Empty means `latest`.                                         |

The image's tags are those of the CLI: `<version>`, `<major>.<minor>` and `latest` for a stable version, `<version>` only for a pre-release.

## First start: log in

Everything the runner needs to remember lives in its home, `/home/runner`, a named volume: the CLI's connection to the instance, the git host logins, the agents' logins, SSH keys, the git configuration, the installed skills and the hooks, and the clones the runner builds in. The image holds no token, and the volume survives a new container.

The image starts as root, so a shell opened in a running runner with `docker compose exec` or `docker exec` is root, with `/root` as its home: add `--user runner` there too (`docker compose exec --user runner runner bash`), or the logins land outside the volume.

Before any `docker compose up`, open a shell in the container once:

```bash
docker compose run --rm --user runner --entrypoint bash runner
```

Then, in that shell:

1. Connect the CLI to the instance. It prints a URL and a code: open the URL in a browser, sign in and approve the code.

   ```bash
   factorydeck login https://deck.example.test
   ```

2. Log in to your git host, so the runner can clone, push and open pull requests.
   - GitHub: log in with the scopes build-feature needs, then let git use that login for HTTPS clones and pushes:

     ```bash
     gh auth login --scopes repo,workflow
     gh auth setup-git
     ```

   - GitLab: log in, then make glab git's credential helper for your GitLab host. On a self-hosted GitLab, replace `gitlab.com` with its host, here and in `glab auth login --hostname <host>`:

     ```bash
     glab auth login
     git config --global credential.https://gitlab.com.helper '!glab auth git-credential'
     ```

   - SSH instead: put a key in `~/.ssh`, add its public key to your git host, trust the host, and have git use SSH for its HTTPS addresses (replace `github.com` with your git host):

     ```bash
     ssh-keygen -t ed25519 -N '' -f ~/.ssh/id_ed25519 && cat ~/.ssh/id_ed25519.pub
     ssh-keyscan github.com >> ~/.ssh/known_hosts
     git config --global url."git@github.com:".insteadOf "https://github.com/"
     ```

3. Name the author of the agents' commits:

   ```bash
   git config --global user.name "FactoryDeck runner"
   git config --global user.email "runner@example.test"
   ```

4. Log in to the coding agents you use. Claude Code: run `claude`, type `/login` and follow it, then `/exit`. Codex:

   ```bash
   codex login --device-auth
   ```

5. Install the factorydeck-skills for each agent, the way the [factorydeck-skills README](https://github.com/CGSeb/factorydeck-skills#install) says. Claude Code, in a `claude` session:

   ```text
   /plugin marketplace add CGSeb/factorydeck-skills
   /plugin install factorydeck-skills@factorydeck
   ```

   Codex:

   ```bash
   codex plugin marketplace add CGSeb/factorydeck-skills
   codex plugin add factorydeck-skills@factorydeck
   ```

   `build-feature` starts subagents, which Codex runs only once they are enabled in `~/.codex/config.toml` with `[features]` then `multi_agent = true`. In a new volume, that file has no `[features]` table yet:

   ```bash
   printf '\n[features]\nmulti_agent = true\n' >> ~/.codex/config.toml
   ```

6. Optionally, send the runner's own sessions to the instance, like a developer's machine:

   ```bash
   factorydeck hooks install
   ```

   `factorydeck schedule install` does not work in the container, which has no cron: the hooks are enough.

Leave the shell (`exit`), then start the runner:

```bash
docker compose up -d
docker compose logs -f runner
```

It prints `Runner <name> connected to <url>` with the agents it found, and shows online on the Runners page under `FACTORYDECK_RUNNER_NAME`. Started before the logins, the container stops with `Run factorydeck login` and restarts again and again until they are done.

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
    command:
      - '${FACTORYDECK_URL:?Set FACTORYDECK_URL in the .env next to compose.yml}'
    network_mode: service:dind
    environment:
      DOCKER_HOST: tcp://127.0.0.1:2375
    depends_on:
      - dind
    restart: unless-stopped
    stop_grace_period: 30s
    volumes:
      - runner-home:/home/runner

volumes:
  runner-home:
  dind-data:
```

- The runner shares the sidecar's network, so a port a project's Compose services publish on `127.0.0.1` reaches the runner, and the daemon, without TLS, listens only inside that network.
- The runner's volume is also mounted at `/home/runner` in the sidecar, so a bind mount from a clone finds the same files.
- The hostname now belongs to the sidecar: set `hostname: ${FACTORYDECK_RUNNER_NAME:-factorydeck-runner}` on `dind` to name the runner.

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

A stack needs a Docker daemon whose published ports reach the runner on `127.0.0.1`: the image's own daemon (above), or a sidecar that shares the runner's network, like the Docker-in-Docker one. Give each runner its own daemon: a runner without `DOCKER_HOST` removes, when it starts, every `fd-run-<n>` Compose project it does not hold, as stacks a stopped runner left behind, one after the other and up to 2 minutes each, before its first claim; each one it could not remove prints `fd-run-<n>: could not remove the test stack: <reason>` in the container's log. The host's Docker socket does not support stacks: its published ports are not on the container's `127.0.0.1`, and its daemon is shared.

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

Run one container per runner, each with its own volume, its own `FACTORYDECK_RUNNER_NAME` and its own `factorydeck login`: one folder per runner, each with a name of its own and its own `compose.yml` and `.env`. Compose names the project after its folder, and the container and the volume after the project, so two folders with the same name, or the same `-p` or `COMPOSE_PROJECT_NAME`, share one container and one volume. Then do the [first start](#first-start-log-in) in each folder:

```bash
for name in runner-a runner-b; do
  mkdir "$name"
  cp factorydeck-runner/compose.yml "$name"/
  sed "s/^FACTORYDECK_RUNNER_NAME=.*/FACTORYDECK_RUNNER_NAME=$name/" factorydeck-runner/.env > "$name"/.env
done
```

Never copy a volume: two containers would share one CLI connection and keep replacing each other's runner on the instance. Renaming a folder gives its runner a new, empty volume: run `factorydeck login` again there.

To run several jobs at once in one container, give it slots instead:

```yaml
command:
  - '${FACTORYDECK_URL:?Set FACTORYDECK_URL in the .env next to compose.yml}'
  - --slots
  - '2'
```

## Upgrading

```bash
docker compose pull && docker compose up -d
```

The new container takes over the runner at once. The jobs the old one was running end `failed` with `The runner was stopped`: run them again from the Jobs page.

The agents never update themselves in the image: a new image brings their new versions.

## With `docker run`

Always give the home a named volume:

```bash
docker run -it --rm -v factorydeck-runner:/home/runner --user runner --entrypoint bash ghcr.io/cgseb/factorydeck-runner
docker run -d --name factorydeck-runner --hostname factorydeck-runner --restart unless-stopped \
  --stop-timeout 30 -v factorydeck-runner:/home/runner ghcr.io/cgseb/factorydeck-runner https://deck.example.test
```

`--stop-timeout 30` gives the runner time to stop cleanly, which takes up to about 20 seconds: with Docker's default of 10 seconds, `docker stop` kills it first.

The options after the image go to `factorydeck runner start` (`--slots`, `--label`). Without `-v`, Docker makes an anonymous volume and the logins are lost with the container.

## Agent tokens

The agents also read their own token variables: `ANTHROPIC_API_KEY` or `CLAUDE_CODE_OAUTH_TOKEN` for Claude Code, `OPENAI_API_KEY` for Codex, `GH_TOKEN` for `gh`. Added under `environment:` in `compose.yml`, they reach the agents, and the runner masks their values in the events it sends. The example passes none: the logins in the volume are enough.
