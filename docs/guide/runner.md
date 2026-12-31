# Run a runner

A runner takes the jobs you queue on the instance and builds each issue with a coding agent. The official image, `ghcr.io/cgseb/factorydeck-runner`, holds everything it needs: git tools, Docker, Claude Code, Codex and the `factorydeck` CLI.

> [!WARNING]
> A runner lets coding agents run every command without asking. Run it only in a container or a virtual machine, never on a workstation that holds your personal files.

## What the machine needs

- A Linux machine (`amd64` or `arm64`) with Docker Engine and its Compose plugin.
- The right to run a privileged container, for the runner's own Docker daemon. It can reach the host: give runners their own machine.
- Outbound access to your instance, git host, the agents' APIs and package registries.

## Create a runner token

As a manager, on the `Runners` page, press `New token`, name it, choose its projects and copy it. One token connects any number of runners. See [Runners](pages/runners.md).

## Fill in `.env`

```bash
mkdir factorydeck-runner && cd factorydeck-runner
curl -fsSLo compose.yml https://raw.githubusercontent.com/CGSeb/factorydeck/main/deploy/runner/compose.yml
curl -fsSLo .env https://raw.githubusercontent.com/CGSeb/factorydeck/main/deploy/runner/.env.example
chmod 600 .env
```

Fill in the two required variables, a git host token and an agent's login:

```bash
FACTORYDECK_URL=https://deck.example.test
FACTORYDECK_RUNNER_TOKEN=fdr_…
GH_TOKEN=…
CLAUDE_CODE_OAUTH_TOKEN=…
```

Uncomment an optional variable to change its default. Each job's agent gets these variables; the runner masks the secrets in what it sends.

### Variables

| Variable                                       | Required | What it does                                           |
| ---------------------------------------------- | -------- | ------------------------------------------------------ |
| `FACTORYDECK_URL`                              | Yes      | The address of your instance.                          |
| `FACTORYDECK_RUNNER_TOKEN`                     | Yes      | A runner token of that instance.                       |
| `GH_TOKEN`, `GH_HOST`                          | No       | A GitHub token, and its host if not `github.com`.      |
| `GITLAB_TOKEN`, `GITLAB_HOST`                  | No       | A GitLab token, and its host if not `gitlab.com`.      |
| `GIT_USER_NAME`, `GIT_USER_EMAIL`              | No       | The commits' author.                                   |
| `LINEAR_API_KEY`                               | No       | A Linear API key, for jobs of Linear projects.         |
| `JIRA_EMAIL`, `JIRA_API_TOKEN`                 | No       | Both needed for jobs of Jira projects.                 |
| `CLAUDE_CODE_OAUTH_TOKEN`, `ANTHROPIC_API_KEY` | No       | Claude Code's login (`claude setup-token`) or API key. |
| `OPENAI_API_KEY`                               | No       | Codex's login.                                         |
| `FACTORYDECK_RUNNER_NAME`                      | No       | Its name. Default: the machine's.                      |
| `FACTORYDECK_RUNNER_SLOTS`                     | No       | Jobs at once, 1 to 16. Default: 1.                     |
| `FACTORYDECK_RUNNER_LABELS`                    | No       | Its labels, comma-separated.                           |
| `FACTORYDECK_RUNNER_VERSION`                   | No       | The image version. Default: `latest`.                  |
| `FACTORYDECK_DOCKER`                           | No       | `off`: no Docker daemon.                               |
| `FACTORYDECK_SKILLS_SOURCE`                    | No       | Where the skills come from.                            |

## Start the runner

```bash
docker compose up -d
docker compose logs -f runner
```

The log ends with `Runner <name> connected to <url>`. An agent without a login is left out.

### Agent updates

On every start or restart, before it connects, the runner checks npm once for the latest stable Claude Code and Codex. When one is newer than the version it has, it installs and checks it first, then the setup and every job use it. This adds a few seconds to the start, up to one minute per agent when npm is slow.

The log says, for each agent, before the runner summary:

- `Claude Code CLI updated from <old> to <new>.`, or `installed <new>.` when the image had no working copy;
- `Claude Code CLI unchanged at <version>.` when it is up to date;
- `Could not update Claude Code CLI (<reason>). Keeping <version>.` when npm cannot be reached, the version is invalid, or the install or its check fails: the runner keeps the version it had and starts normally.

When no working copy is left, the line ends with `Agent unavailable.` and the runner starts without that agent. A runner never moves an agent to an older version.

Updates live in the runner's home volume. The runner checks each new version again in its final location before selecting it. It removes the temporary npm cache after each attempt and clears interrupted attempts on the next start. A restart reuses installed versions without downloading them again. A newer image can supply newer versions. A fresh home starts from the image's versions.

## Check the Runners page

The runner shows `Online` on the `Runners` page. Queue a job: it takes it within seconds.

## Several runners

On many machines, copy the same two files to each one: each runner takes its machine's name. On one machine, give each runner its own folder and name:

```bash
for name in runner-a runner-b; do
  mkdir "$name"
  cp factorydeck-runner/compose.yml "$name"/
  (umask 077 && { grep -vE '^(# *)?FACTORYDECK_RUNNER_NAME=' factorydeck-runner/.env; echo "FACTORYDECK_RUNNER_NAME=$name"; } > "$name"/.env)
  (cd "$name" && docker compose up -d)
done
```

Or set `FACTORYDECK_RUNNER_SLOTS` to run several jobs in one runner.

## Upgrading

```bash
docker compose pull && docker compose up -d
```

Running jobs end `failed`: run them again. To free the disk space of the checks' images:

```bash
docker compose exec runner docker system prune -af
```

### One agent per role

A project can give its builder, reviewer and shipper their own coding agent with `agents.by_role` in `docs/agents/factory.yml`, for example Codex to build and Claude Code to review and ship. Such a job needs one runner that runs every agent its roles name. A runner with only one of them leaves the job to another one, and the job says which agent it waits for.

Before you add `agents.by_role`, upgrade in this order:

1. The factorydeck skills of the project, to a release that reads `agents.by_role`: older skills ignore it.
2. The instance, so that it stores the roles' agents and gives the job only to a runner that runs them all.
3. Each runner that should take these jobs: an older runner never takes them.

Then give that runner both logins in its `.env`: `OPENAI_API_KEY` for Codex, and `CLAUDE_CODE_OAUTH_TOKEN` or `ANTHROPIC_API_KEY` for Claude Code. Restart it and check that the `Runners` page lists both agents.

The job still takes one slot, one clone and one test stack. Its page shows the agent of the first entry of `agents.used`, which leads the job and starts the other roles' sessions. A job already queued keeps the agents it was queued with: after you change the roles, wait until the instance has read the new settings, then use `Run again`.

## The test stack of a project

A project whose checks need services describes them in a Compose file. The runner starts it before each job and removes it afterwards. In `docs/agents/factory.yml`:

```yaml
checks:
  services:
    stack: compose.test.yaml
    stack_env:
      DATABASE_URL: 'postgresql://checks:checks@${db:5432}/checks'
```

Give each service a healthcheck and publish ports without a host port (`'5432'`). `${<service>:<port>}` becomes that port's address. Put no secret there: it is committed.

## Other toolchains

The image holds Node only. For another toolchain, build on it and set `build: .` in `compose.yml`:

```dockerfile
FROM ghcr.io/cgseb/factorydeck-runner:2.9.0
RUN apt-get update \
    && apt-get install -y --no-install-recommends python3 python3-venv \
    && rm -rf /var/lib/apt/lists/*
```

Keep its user; install outside `/home/runner`.

## Without privileged mode

Remove `privileged: true` and the `docker-data` volume from `compose.yml`. The runner still takes jobs, but a project with a test stack fails there. Label the runners that have Docker `docker`, and add that label to the runner labels in each such project's settings. A project that only needs a database can use a shared server, set as `DATABASE_URL` under `environment:`; never the instance's own database.
