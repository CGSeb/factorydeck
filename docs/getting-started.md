# Getting started

FactoryDeck shows the projects where the [factorydeck-skills](https://github.com/CGSeb/factorydeck-skills) factory is installed. Install the factory first: follow its [install steps](https://github.com/CGSeb/factorydeck-skills#install), then run `/setup-factory` in each project.

## Install

You need Node.js 24.5+, pnpm, and Docker (or any PostgreSQL 16+ server). To read issues and pull requests, install [`gh`](https://cli.github.com/) or [`glab`](https://gitlab.com/gitlab-org/cli) where the server runs; no sign-in is needed, since the server uses each project's own token.

```bash
git clone https://github.com/CGSeb/factorydeck.git
cd factorydeck
cp .env.example .env    # then set POSTGRES_PASSWORD and DATABASE_URL
pnpm install
pnpm db:up              # PostgreSQL 18 in Docker, on 127.0.0.1:5434
pnpm build
pnpm start              # http://127.0.0.1:4317
```

At each start, the server brings the database schema up to date: it applies the migrations of `drizzle/` it ships with, so upgrading is updating the code and restarting the server. While the database does not answer, the server listens anyway and retries every 5 seconds; its pages show `Database unreachable` until the migrations are applied. A migration that fails on a database that answers stops the server with `Migration failed: <message>`, and none of the pending migrations stays applied. A migration already applied under another folder name, as when a rebase regenerated a branch's migration, is not run again: when its `migration.sql` is unchanged, the server records its new name and logs `Migration <old name> was renamed <new name>; not applied again.`

While it runs, the server collects from the git host every few minutes; you can also run `pnpm collect` by hand. The server reads no session log: sessions come from [the CLI](product/cli.md) on each developer's machine.

To work on FactoryDeck itself with Docker only, without Node.js or pnpm on your machine, follow [In Docker](../CONTRIBUTING.md#in-docker) of the contributing guide: `docker compose up -d` runs the dev server, and every development command runs in its container.

## Send sessions

On each developer's machine (Node.js 22 or later):

1. In each factory project, name your instance in `docs/agents/factory.yml`:

   ```yaml
   dashboard:
     url: http://127.0.0.1:4317
   ```

   When the address must not be committed, run `factorydeck dashboard set <url>` inside the project instead, once the CLI is installed: the [setting of the machine](product/cli.md#factorydeck-dashboard) replaces `dashboard.url`, or stands in for it, on that machine only.

2. Install the CLI and connect it to the instance: `npm i -g factorydeck`, then `factorydeck login <url>`, once the instance has an account.
3. Run [`factorydeck push`](product/cli.md#factorydeck-push), or `factorydeck hooks install` to send sessions as your coding agent works.

A session shows once a manager has added its project, by its git remote, on the Projects page. The CLI reads `CLAUDE_PROJECTS_DIR` and `CODEX_SESSIONS_DIR` from its own environment when your logs are not in `~/.claude/projects` and `~/.codex/sessions`.

## First start

On its first start, while no account exists, the server writes a setup code to its log, once the migrations are applied:

```
FactoryDeck on http://127.0.0.1:4317
Database schema up to date (33 migrations applied).
No account yet. Setup code: K7MQ2XRD
```

Use it to create the first account, a manager: see [Accounts](product/accounts.md#the-first-manager). A restart prints a new code until the first account exists, then none.

**Just want to look around?** `pnpm build && pnpm demo` serves synthetic sessions and issues on `http://127.0.0.1:4318`, in a database of its own, with a manager account whose email and password it prints.

## Configuration

Everything goes in the root `.env`; [`.env.example`](../.env.example) documents each variable.

| Variable                               | Default                      | What it does                                                                                    |
| -------------------------------------- | ---------------------------- | ----------------------------------------------------------------------------------------------- |
| `DATABASE_URL`                         |                              | The PostgreSQL database to use.                                                                 |
| `FACTORYDECK_PORT`                     | `4317`                       | The port of the server.                                                                         |
| `FACTORYDECK_HOST`                     | `127.0.0.1`                  | The IP address the server listens on.                                                           |
| `FACTORYDECK_PUBLIC_URL`               |                              | The URL people use to reach the instance.                                                       |
| `FACTORYDECK_REFRESH_SECONDS`          | `10`                         | How often pages reload their figures, in seconds (1 to 86,400).                                 |
| `FACTORYDECK_COLLECT_INTERVAL_MINUTES` | `5`                          | How often to collect from the git host.                                                         |
| `FACTORYDECK_INACTIVE_AFTER_MINUTES`   | `30`                         | When a quiet session shows as inactive.                                                         |
| `FACTORYDECK_SECRET_KEY`               |                              | The key that encrypts git host tokens.                                                          |
| `FACTORYDECK_CLI_UPDATE_CHECK`         | `on`                         | `off` stops asking npm for the [latest CLI version](product/runners.md#the-latest-cli-version). |
| `FACTORYDECK_NPM_REGISTRY`             | `https://registry.npmjs.org` | The npm registry to ask, read only when the check is on; no userinfo, query or fragment.        |

`FACTORYDECK_SECRET_KEY` encrypts the [git host token](product/projects.md#git-host-token) of each project. Make one with `openssl rand -base64 32` and keep it: a key changed later makes the stored tokens unreadable, and each token must then be set again. Without it the server still starts, but no token can be saved or read, and nothing is collected from the git host, on a local install too.

The server collects a project's issues and pull requests only with its token: once the key is set, a manager opens the project's settings page (`/projects/<slug>`) and sets a token that can read the repository (a GitHub fine-grained token with read access to its issues, pull requests, contents and metadata, or a GitLab token with `read_api`). Until then the warning banner shows the manager `No git host token for <project>`. See [Data](product/data.md#git-host).

### Hosting for a team

By default the server listens on `127.0.0.1`, so only this machine reaches it. To serve a team, set `FACTORYDECK_HOST` to the IP address to listen on: `0.0.0.0` listens on every IPv4 address, `::` on every address. A host name is refused. An address that is not on the machine stops the server with `Address <host> is not available on this machine. Set FACTORYDECK_HOST in .env.` An IPv6 address on a machine without IPv6 stops it with `Address <host> needs IPv6, which is not available on this machine. Set FACTORYDECK_HOST in .env.`

Behind a reverse proxy, set `FACTORYDECK_PUBLIC_URL` to the URL people use, such as `https://deck.example.test`: `http://` or `https://`, with no path, query or credentials (a trailing `/` is fine). The server then starts with:

```
FactoryDeck on https://deck.example.test (listening on 0.0.0.0:4317)
```

The login URL the CLI prints and the link of `pnpm account:reset-link` point to it, whatever address a request came in on; requests on another address (a health check, `127.0.0.1`) are still served. An `https` public URL makes the session cookie `Secure`, so signing in then works only over https, or on `127.0.0.1` and `localhost`, which browsers treat as secure. FactoryDeck does not serve https itself: the reverse proxy does. `pnpm dev` and `pnpm demo` ignore both variables and stay on `127.0.0.1`.

## Your workflow, your vocabulary

Every team splits agent work differently. FactoryDeck reads your workflow from the rules of each project instead of guessing it:

- **Roles**: how to recognise a role (planner, builder, reviewer, shipper, or your own) from a sub-agent's description or type.
- **Work items**: how to find the issue or pull request a session works on, for example `#52` in a sub-agent description, or a branch name.
- **Outcomes**: which labels, checks or comments mean "merged", "needs rework" or a quality score.

Every project recognises the roles of the `build-feature` and `fix-bug` workflows of factorydeck-skills (builder, reviewer, shipper, reworker, spec-checker, debugger, bug-checker) with built-in role rules ([Roles and work items](product/roles-and-work-items.md#built-in-role-rules)), and finds work items with built-in work item rules ([work item rules](product/roles-and-work-items.md#built-in-work-item-rules)): from `Work item: #<number>` closing lines, then from `#<number>` (or a key of the project's tracker team) in sub-agent descriptions and session titles. The built-in rules live in the code and are never stored, so they always follow what factorydeck-skills writes. For your own agents and conventions, a manager adds rules in the `Role rules` and `Work item rules` sections of the project's settings page (`Projects`, then the project): they are tried before the built-in ones, and the change applies at once. There is no configuration file to keep in sync: the added rules live only in the database.

To see how sessions, issues and outcomes are linked, read [How FactoryDeck works](how-it-works.md).
