# Hosting FactoryDeck

Run an instance for your team from the official Docker image, `ghcr.io/cgseb/factorydeck`, with Docker Compose: nothing to clone or build. To run it from source instead, see [Getting started](getting-started.md).

## Requirements

- A Linux machine (`amd64` or `arm64`) with [Docker Engine](https://docs.docker.com/engine/install/) and its Compose plugin.
- Outbound access to your git host: the server reads issues and pull or merge requests from it. The image ships `gh` and `glab`; no sign-in is needed, since the server uses each project's own token.
- To serve a team, a domain name and a reverse proxy on the same machine that serves HTTPS, such as [Caddy](https://caddyserver.com/).

## Fill the `.env`

Put [`docker-compose.yml`](../deploy/docker-compose.yml) and a copy of [`.env.example`](../deploy/.env.example), named `.env`, in a folder of their own:

```bash
mkdir factorydeck && cd factorydeck
curl -fsSLo docker-compose.yml https://raw.githubusercontent.com/CGSeb/factorydeck/main/deploy/docker-compose.yml
curl -fsSLo .env https://raw.githubusercontent.com/CGSeb/factorydeck/main/deploy/.env.example
chmod 600 .env
openssl rand -hex 24      # for POSTGRES_PASSWORD
openssl rand -base64 32   # for FACTORYDECK_SECRET_KEY
```

| Variable                               | Required | What it does                                                                                                                                                         |
| -------------------------------------- | -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POSTGRES_PASSWORD`                    | Yes      | The password of the database. It goes into `DATABASE_URL`, so it must be URL-safe: `openssl rand -hex 24` makes one.                                                 |
| `FACTORYDECK_SECRET_KEY`               | Yes      | The key that encrypts git host tokens: `openssl rand -base64 32` makes one.                                                                                          |
| `FACTORYDECK_PUBLIC_URL`               | No       | The URL people use to reach the instance, such as `https://deck.example.test`.                                                                                       |
| `FACTORYDECK_VERSION`                  | No       | The image version to run, such as `2.8.0`. Empty means `latest`.                                                                                                     |
| `FACTORYDECK_REFRESH_SECONDS`          | No       | How often pages reload their figures, in seconds (1 to 86,400; default 10).                                                                                          |
| `FACTORYDECK_COLLECT_INTERVAL_MINUTES` | No       | How often to collect from the git host, in minutes (default 5).                                                                                                      |
| `FACTORYDECK_INACTIVE_AFTER_MINUTES`   | No       | When a quiet session shows as inactive, in minutes (default 30).                                                                                                     |
| `FACTORYDECK_CLI_UPDATE_CHECK`         | No       | `off` stops asking npm for the [latest CLI version](product/runners.md#the-latest-cli-version); `on` or empty asks (default `on`).                                   |
| `FACTORYDECK_NPM_REGISTRY`             | No       | The npm registry to ask, read only when the check is on: an `http://` or `https://` URL, with no userinfo, query or fragment (default `https://registry.npmjs.org`). |

Compose refuses to start without `POSTGRES_PASSWORD` or `FACTORYDECK_SECRET_KEY`.

The instance asks the npm registry for the latest factorydeck CLI version when it starts, then every 6 hours (every hour after a failure), to tell which runner needs an update. Behind a proxy, add `NODE_USE_ENV_PROXY: 1` and `HTTPS_PROXY` (and `NO_PROXY` as needed) to the `environment` of the `app` service in `docker-compose.yml`: Node 24 then sends the request through the proxy. On an instance without internet access, set `FACTORYDECK_CLI_UPDATE_CHECK=off`, or point `FACTORYDECK_NPM_REGISTRY` at an internal mirror that needs no authentication.

Keep `FACTORYDECK_SECRET_KEY` the same across upgrades, and keep a copy of it away from the machine: with another key, the stored [git host tokens](product/projects.md#git-host-token) can no longer be read, and each one must be set again. The database takes `POSTGRES_PASSWORD` when it is first created: changing it in `.env` afterwards does not change the database's password, and the app can no longer connect.

## Start

```bash
docker compose up -d
docker compose logs app
```

The database keeps its data in a named volume and publishes no port. The app starts once the database is healthy, applies its migrations, then writes a setup code to its log:

```
No account yet. Setup code: K7MQ2XRD
```

Open the instance and use the code to create the first account, a manager: see [Accounts](product/accounts.md#the-first-manager). A restart prints a new code until the first account exists.

The app is published on `127.0.0.1:4317`, so only this machine and its reverse proxy reach it. To use another local port, add `FACTORYDECK_PORT=<port>` to `.env`.

In a clone of the repository, the same files are in `deploy/`: fill `deploy/.env`, then run `docker compose -f deploy/docker-compose.yml up -d`. A fork publishes its own image, `ghcr.io/<owner>/<repository>` in lower case: change the `image` line of the compose file to run it.

## HTTPS

FactoryDeck does not serve HTTPS itself: the reverse proxy does. With [Caddy](https://caddyserver.com/docs/quick-starts/reverse-proxy) installed on the same machine, this `Caddyfile` gets a certificate for your domain and forwards to the app:

```
deck.example.test {
	reverse_proxy 127.0.0.1:4317
}
```

Then set the proxy's URL in `.env` and run `docker compose up -d` again:

```bash
FACTORYDECK_PUBLIC_URL=https://deck.example.test
```

Sign-in and git host tokens need HTTPS outside a private network: over plain HTTP, passwords, session cookies and tokens can be read on the way.

The links the instance gives out (the CLI login URL, password reset links) then point to this URL, and the session cookie is `Secure`.

## Upgrade

[Back up](#back-up-and-restore) first, then:

```bash
docker compose pull && docker compose up -d
```

The server applies its pending migrations at start; until then its pages show `Database unreachable`. A migration that fails stops the app with `Migration failed: <message>`, and none of the pending migrations stays applied; Docker restarts the app, which fails again until the cause is fixed, so read `docker compose logs app`.

Set `FACTORYDECK_VERSION` in `.env` to pin a version, and raise it when you want to upgrade. Without it, each pull takes the latest stable release.

## Back up and restore

Back up the database:

```bash
docker compose exec -T db pg_dump -U factorydeck factorydeck > backup.sql
```

The backup holds your team's data: keep it as safe as the `.env`. It does not hold `FACTORYDECK_SECRET_KEY`, which its git host tokens need.

Restore it into an empty database, with the app stopped. This **deletes the current data**. On a new machine, fill `.env`, then run `docker compose up -d --wait db` before these commands:

```bash
docker compose stop app
docker compose exec -T db dropdb -U factorydeck --force factorydeck
docker compose exec -T db createdb -U factorydeck factorydeck
docker compose exec -T db psql -U factorydeck -v ON_ERROR_STOP=1 factorydeck < backup.sql
docker compose up -d
```

## Reset a password

A member who forgot their password asks a manager for a [reset link](product/accounts.md#reset-links). A manager cannot create their own from the Team page: when the only manager forgot theirs, create the link on the machine that hosts the instance, with the app running:

```bash
docker compose exec app node src/team/reset-link-cli.ts <email>
```

It prints the link alone. Open it and choose a new password: it replaces the old one, signs you in and closes the account's other sessions. The link works once, for 24 hours, and a new one replaces it. Anyone who has it can take over the account, so do not share it with anyone else.

The link starts with `FACTORYDECK_PUBLIC_URL`, as the running app has it: after changing `.env`, run `docker compose up -d` first. When it is empty, give the address you open the instance on with `--origin`, which also wins over `FACTORYDECK_PUBLIC_URL` when it is set:

```bash
docker compose exec app node src/team/reset-link-cli.ts <email> --origin http://127.0.0.1:4317
```

Without either, the command prints `Usage: pnpm account:reset-link <email> --origin <url>, or set FACTORYDECK_PUBLIC_URL in .env`: that is the command of a source checkout, so keep using `docker compose exec` here. An unknown or deactivated email prints `No active account with this email`.

In a clone of the repository, add `-f deploy/docker-compose.yml` after `docker compose`.

## Connect the developers

The server reads no session log: each developer sends their sessions with [the CLI](product/cli.md) (Node.js 22 or later):

```sh
npm i -g factorydeck
factorydeck login https://deck.example.test
```

Then each factory project names the instance, and `factorydeck push` or `factorydeck hooks install` sends the sessions: see [Send sessions](getting-started.md#send-sessions).
