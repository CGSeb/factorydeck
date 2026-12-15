# Install FactoryDeck

You host one FactoryDeck instance for your team, from the official Docker image `ghcr.io/cgseb/factorydeck`. Then you prepare each project and connect each developer's machine.

## Requirements

- A Linux machine (`amd64` or `arm64`) with Docker Engine and its Compose plugin.
- Outbound access to your git host. The server reads issues and pull or merge requests with each project's own token; no sign-in on the machine is needed.
- To serve a team: a domain name and a reverse proxy on the same machine that serves HTTPS, such as Caddy.
- In each project: the [factorydeck-skills](https://github.com/CGSeb/factorydeck-skills) factory. FactoryDeck reads only the projects where it is installed.

## Fill in `.env`

Put `docker-compose.yml` and a copy of `.env.example`, named `.env`, in a folder of their own:

```bash
mkdir factorydeck && cd factorydeck
curl -fsSLo docker-compose.yml https://raw.githubusercontent.com/CGSeb/factorydeck/main/deploy/docker-compose.yml
curl -fsSLo .env https://raw.githubusercontent.com/CGSeb/factorydeck/main/deploy/.env.example
chmod 600 .env
openssl rand -hex 24      # for POSTGRES_PASSWORD
openssl rand -base64 32   # for FACTORYDECK_SECRET_KEY
```

| Variable                               | Required | What it does                                                                                  |
| -------------------------------------- | -------- | --------------------------------------------------------------------------------------------- |
| `POSTGRES_PASSWORD`                    | Yes      | The database password. It must be URL-safe: use `openssl rand -hex 24`.                       |
| `FACTORYDECK_SECRET_KEY`               | Yes      | The key that encrypts git host tokens: use `openssl rand -base64 32`.                         |
| `FACTORYDECK_PUBLIC_URL`               | No       | The URL people use to reach the instance, such as `https://deck.example.test`.                |
| `FACTORYDECK_VERSION`                  | No       | The image version to run, such as `3.1.1`. Empty means the latest release.                    |
| `FACTORYDECK_REFRESH_SECONDS`          | No       | How often pages reload their figures, in seconds (default 10).                                |
| `FACTORYDECK_COLLECT_INTERVAL_MINUTES` | No       | How often the server collects from the git host, in minutes (default 5).                      |
| `FACTORYDECK_INACTIVE_AFTER_MINUTES`   | No       | When a quiet session shows as inactive, in minutes (default 30).                              |
| `FACTORYDECK_CLI_UPDATE_CHECK`         | No       | `off` stops asking npm for the latest CLI version, used to tell which runner needs an update. |
| `FACTORYDECK_NPM_REGISTRY`             | No       | The npm registry to ask for that version (default `https://registry.npmjs.org`).              |

Keep `FACTORYDECK_SECRET_KEY` the same across upgrades, and keep a copy away from the machine. With another key, the stored git host tokens can no longer be read, and each one must be set again.

Do not change `POSTGRES_PASSWORD` once the database exists: the app could no longer connect.

On an instance without internet access, set `FACTORYDECK_CLI_UPDATE_CHECK=off`, or point `FACTORYDECK_NPM_REGISTRY` at an internal mirror.

## Start

```bash
docker compose up -d
docker compose logs app
```

The app applies its database migrations, then writes a setup code to its log:

```
No account yet. Setup code: K7MQ2XRD
```

The app listens on `127.0.0.1:4317`, so only this machine and its reverse proxy reach it.

## HTTPS

FactoryDeck does not serve HTTPS itself: the reverse proxy does. With Caddy on the same machine, this `Caddyfile` gets a certificate for your domain and forwards to the app:

```
deck.example.test {
	reverse_proxy 127.0.0.1:4317
}
```

Then set the public URL in `.env` and start again:

```bash
FACTORYDECK_PUBLIC_URL=https://deck.example.test
```

```bash
docker compose up -d
```

The links the instance gives out (the CLI login link, password reset links) then use this URL. Outside a private network, always use HTTPS: over plain HTTP, passwords, cookies and tokens can be read on the way.

## Create the first manager

Open the instance. While no account exists, it asks for the setup code from the log, then your name, email and password. This creates the first account, a manager. A restart prints a new code until that account exists.

Then, as the manager:

1. Add each project by its git remote on the `Projects` page. A project's sessions show only once it is added.
2. On each project's settings, set a git host token that can read the repository: a GitHub fine-grained token with read access to issues, pull requests, contents and metadata, or a GitLab token with `read_api`. Without it, no issue or pull request is collected.
3. Invite your team from the `Team` page.

FactoryDeck recognises what factorydeck-skills writes on its own. If a project has its own agents or conventions, add role and work item rules in its settings. See [Projects](admin/projects.md) and [Team and accounts](admin/team-and-accounts.md).

## Prepare each project

1. Install the factory: follow the factorydeck-skills install steps, then run `/setup-factory`.
2. Name your instance in `docs/agents/factory.yml`, with its address:

   ```yaml
   dashboard:
     url: https://deck.example.test
   ```

   One person adds this block (the dashboard option of `/setup-factory`) and commits it. Whoever clones the project later has nothing to do. Only the projects that have this block are sent.

When the address must not be committed, each developer runs `factorydeck dashboard set <url>` inside the project instead. It applies to that machine only.

## Connect each developer's machine

Each developer sends their own sessions with the CLI; the server reads no session log. The machine needs Node.js 22 or later.

```bash
npm install -g factorydeck
factorydeck login https://deck.example.test
factorydeck hooks install
```

`login` opens a browser page where you approve the machine. `hooks install` then sends sessions as your agent works, including the earlier ones still on the machine. `factorydeck schedule install` also sends them every 10 minutes. The instance's `CLI connections` page shows these steps with its own address. See [The factorydeck command](cli.md).

To build issues from the site, add a runner: see [Run a runner](runner.md).

## Upgrade

Back up first, then:

```bash
docker compose pull && docker compose up -d
```

The app applies its pending migrations at start. If one fails, the app stops with `Migration failed: <message>` in `docker compose logs app`, and none stays applied.

Set `FACTORYDECK_VERSION` in `.env` to pin a version, and raise it when you want to upgrade. Without it, each pull takes the latest stable release.

## Back up and restore

Back up the database:

```bash
docker compose exec -T db pg_dump -U factorydeck factorydeck > backup.sql
```

The backup holds your team's data: keep it as safe as `.env`. It does not hold `FACTORYDECK_SECRET_KEY`, which its git host tokens need.

Restore it with the app stopped. This **deletes the current data**. On a new machine, fill in `.env` and run `docker compose up -d --wait db` first.

```bash
docker compose stop app
docker compose exec -T db dropdb -U factorydeck --force factorydeck
docker compose exec -T db createdb -U factorydeck factorydeck
docker compose exec -T db psql -U factorydeck -v ON_ERROR_STOP=1 factorydeck < backup.sql
docker compose up -d
```

## Reset a password

A member who forgot their password asks a manager for a reset link from the `Team` page. When the only manager forgot theirs, create the link on the host, with the app running:

```bash
docker compose exec app node src/team/reset-link-cli.ts <email>
```

Open the link and choose a new password. It works once, for 24 hours. Anyone who has it can take over the account, so do not share it.

The link starts with `FACTORYDECK_PUBLIC_URL`. When that is empty, give the address you open the instance on:

```bash
docker compose exec app node src/team/reset-link-cli.ts <email> --origin http://127.0.0.1:4317
```

## Run it locally for development

To try FactoryDeck on synthetic data, run it from source, or work on it, see [CONTRIBUTING.md](../../CONTRIBUTING.md).
