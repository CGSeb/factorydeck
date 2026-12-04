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
