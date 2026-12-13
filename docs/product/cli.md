# The CLI

The FactoryDeck CLI runs on a developer's machine and sends their sessions to the instance under their account. It connects once, by asking the instance for a login that the developer approves in their browser: nobody copies a token.

## The command

The CLI is the `factorydeck` command, in the `cli/` package of the repository (a pnpm workspace package named `factorydeck`; the root package, private, is `factorydeck-app`). It has no runtime dependency and uses only Node 22 APIs.

### Installing

The CLI is published on npm as `factorydeck`. Four steps connect a machine, with the address of your instance in place of `https://deck.example.test`:

1. Install the CLI (Node 22 or later):

   ```sh
   npm install -g factorydeck
   ```

2. Log in to the instance, then approve the login in your browser:

   ```sh
   factorydeck login https://deck.example.test
   ```

3. Name the instance in `docs/agents/factory.yml` of each project. Only the projects that have it are sent. The file is committed in the repository: one person adds the block with `/setup-factory` (dashboard option) and commits it; whoever clones the project afterwards has nothing to do.

   ```yaml
   dashboard:
     url: https://deck.example.test
   ```

   When the address must not be committed (a private instance and a public repository, or an instance of your own for a shared project), run [`factorydeck dashboard set <url>`](#factorydeck-dashboard) inside the project instead: it is kept on this machine only, and replaces `dashboard.url` there.

4. Install the agents' hooks ([`factorydeck hooks install`](#factorydeck-hooks-install)):

   ```sh
   factorydeck hooks install
   ```

Sessions are then sent as your agent works.

`npm i -g factorydeck@latest` upgrades it. `factorydeck --version` (or `-v`) prints `factorydeck <version>`, then `parser <n>`, the version of the log parser it sends sessions with, on stdout with exit 0. A usage error still wins over it, as over `--help`.

The published package holds one bundled file, `dist/main.js`, with the shared modules of `src/` it imports and the code of the libraries it uses (today `zod`, `yaml` and `smol-toml`), so it installs no dependency; plus its `README.md` and `LICENSE`. No test, story or source map is published.

### Installing for development

From a clone of the repository, `pnpm install`, then `pnpm cli <command>` runs `factorydeck <command>` from the TypeScript sources (`node cli/src/main.ts`), which needs Node 22.18 or later; `--version` then reads the version of `cli/package.json`. Its tests run with the others in `pnpm check`. `pnpm --filter factorydeck build` bundles it into `cli/dist/main.js` (a Vite library build for Node 22, without source maps).

### Releasing

`cli/package.json` holds the version. The `Release CLI` workflow (`.github/workflows/release-cli.yml`) publishes the package when a tag `cli-v<version>` is pushed: it runs `pnpm check`, runs the pack test on Node 22, then publishes with `npm publish --provenance` through npm Trusted Publishing, with no token: the trusted publisher set in the npm settings of `factorydeck` names this repository and `release-cli.yml`, and allows `npm publish`. A version with a `-` (`1.3.0-beta.1`) goes to the `next` dist-tag, any other to `latest`.

- It fails when the tag is not `cli-v` followed by the version of `cli/package.json`, and when that version is already on npm.
- A dry run (`npm publish --dry-run`) runs on every pull request that touches `cli/` or `src/cli-ingest/`, and from the Actions tab (`workflow_dispatch`, whose `dry-run` input defaults to true). A real publish needs a `cli-v<version>` tag; a dry run checks the tag too when it runs on one. When the version is already on npm, which is the usual case on a pull request since the version is raised only at release time, the dry run warns and packs the package with `npm pack --dry-run` instead, since npm refuses even a dry-run publish over a published version.

Its `Runner image` job then builds the [runner image](runners.md#the-runner-image) from `Dockerfile.runner` for `linux/amd64` and `linux/arm64`, with the CLI packed at the same commit, and publishes it to `ghcr.io/<owner>/<repository>-runner` in lower case, tagged `<version>`, `<major>.<minor>` and `latest` for a stable version, `<version>` only for a version holding `-`. It refuses a tag that is not `cli-v<version>` of `cli/package.json` and a version holding `+`, which a Docker tag cannot hold. A pull request that touches the workflow's paths (also `Dockerfile.runner`, `.dockerignore` and `deploy/runner/`) and a dry-run dispatch build the image for both platforms without publishing it. A new ghcr package is private: after its first publish, make `factorydeck-runner` public and link it to the repository in its package settings.

To release: raise the version in `cli/package.json`, merge it, then push the tag, for example `git tag cli-v1.2.0 && git push origin cli-v1.2.0`.

`--server <url>` on any command overrides the server it uses, for example `pnpm cli status --server http://127.0.0.1:4317` against a local instance. `--server` and a different `<url>` argument together are a usage error.

### Servers

A server is named by its **origin**: `<url>` is trimmed and needs `http://` or `https://`; its path, query and trailing `/` are dropped, its host is compared without letter case (and in punycode), and a default port is dropped. So `https://Deck.example.test/team/` and `https://deck.example.test:443` are the same server, `https://deck.example.test`. A URL without `http://` or `https://`, or with a user name or password, prints `Invalid server URL: <url>. It needs http:// or https://.` and exits with code 2.

### factorydeck login \<url\>

Runs the [login flow](#connecting-the-cli) against the server, under the machine's host name (trimmed, cut to 80 characters, `unknown` when empty):

1. It prints `Open <verificationUrl> and check the code <XXXX-XXXX>.` and opens that URL in the browser when it can: with `open` on macOS, `cmd /c start` on Windows, `wslview` (else `explorer.exe`) under WSL, `xdg-open` on Linux with a display; on Linux without `DISPLAY` or `WAYLAND_DISPLAY`, or when the opener fails, the URL is only printed.
2. It polls every `interval` seconds the server gives (never less than 5), until `expiresIn`. A `429` waits one more interval; a network error or a `503` keeps polling.
3. Once the login is approved, it prints `Logged in to <origin> as <name> (<email>).` and saves the token.

Logging in again to a server keeps the old token until the new one arrives, then logs the old connection out (`POST /api/cli/logout`) and replaces it.

Errors, all with exit code 1:

| Case                                              | Message                                                             |
| ------------------------------------------------- | ------------------------------------------------------------------- |
| The login is cancelled in the browser, or expires | `Login cancelled or expired. Run factorydeck login <origin> again.` |
| No answer, or none within 10 seconds              | `Could not reach <origin>.`                                         |
| `404` to the login request                        | `<origin> is not a FactoryDeck server with CLI login.`              |
| `503` to the login request                        | the server's error, e.g. `Too many pending logins, try again later` |
| A redirect (never followed) or another answer     | `Unexpected answer from <origin> (HTTP <status>).`                  |

### factorydeck logout \<url\>

Calls `POST /api/cli/logout` with the server's token, then forgets the token on this machine whatever the answer:

- `204` or `401` (the token was already refused): `Logged out of <origin>.`, exit 0.
- Anything else, or no answer: `Logged out of <origin> on this machine; could not reach it to end the connection.`, exit 1. The connection then stays on the server until it expires or is disconnected from the [CLI connections page](#the-cli-connections-page).
- Without a token for that server: `Not logged in to <origin>.`, exit 0.

A logout deletes the connection, and the machine's [runner](runners.md) goes with it.

### factorydeck status

Checks every server that has a token, in parallel, with `GET /api/cli/me`, and prints one line per server, sorted by origin:

```
https://deck.example.test  Ada ada@example.test  ada-laptop  ok
Hooks: Claude Code, Codex
Schedule: every 10 minutes
Last push: 2026-03-12 10:30, ok
```

The line is the origin, the account's name and email, the machine name, and the result: `ok`, `token refused` (`401`), `unreachable` (no answer within 10 seconds, or `503`) or `unexpected answer (HTTP <n>)`. Columns are padded only on a terminal. The account and the machine come from the credentials file, so they show even when the server cannot be reached. `status` never rewrites the file: a refused token stays until `logout` or the next `login`.

When the origin of `FACTORYDECK_URL` is reached through a [runner token](#runner-tokens) (`FACTORYDECK_RUNNER_TOKEN` is set and no login is stored for that origin), its line, sorted with the others, is `<origin>  runner token <token name>  <runner name>  ok`, with the token's name from `GET /api/cli/me` and the [runner name](#runner-tokens) it sends in `X-FactoryDeck-Runner`; when the server cannot be reached or refuses the token, it is `<origin>  runner token  <runner name>  <result>`, with the results above. A refused runner-token setup prints its message (see [Runner tokens](#runner-tokens)) on stderr and adds no line.

- It exits with code 1 when a server is not `ok`, 0 otherwise.
- With no token: `Not logged in. Run factorydeck login <url>.` (exit 0).
- With `--server <url>`, it checks only that server, or prints `Not logged in to <origin>.` (exit 0).
- Then it prints the agents whose [hooks](#factorydeck-hooks-install) are installed, Claude Code first, then Codex: `Hooks: Claude Code, Codex`, or `Hooks: none`. An agent whose recorded command names a path that is gone (the Node or the CLI entry file, after an upgrade or a move) shows `Claude Code (command missing: <path>)`: run `factorydeck hooks install` again. Only paths are checked: for Claude Code the quoted parts of the command, for Codex the parts of `notify` with a `/` or `\`, so a hand-written `factorydeck push --hook` shows as installed. A settings file that cannot be read counts as no hook, without changing the exit code.
- Then it prints whether the [schedule](#factorydeck-schedule-install) is installed: `Schedule: every 10 minutes`, or `Schedule: none`. On Linux it is installed when the crontab holds the marked line, not commented out; on macOS when the LaunchAgent's file exists; on Windows when the task exists. A scheduler that cannot be read counts as no schedule, without changing the exit code. It does not say whether the cron daemon runs, whether the LaunchAgent or the Windows task has been disabled, or whether the paths of the task still exist.
- Last, it prints the last push of this machine, from `lastPush` of [`state.json`](#files), even with no server logged in and without changing the exit code: `Last push: <YYYY-MM-DD HH:MM>, <result>`, the local time it started, where `<result>` is `ok` (exit code 0), `running` (not finished, and `push.lock` is held by a live process), or `failed (see <CLI folder>/push.log)` (another exit code, or not finished with no live lock). With no push yet: `Last push: never`.

### factorydeck push

Sends what is new in the developer's factory sessions to the dashboard each project names, as [batches](#sending-sessions): the logs themselves never leave the machine.

**Which sessions.** It reads the Claude Code session logs (`CLAUDE_PROJECTS_DIR`, default `~/.claude/projects`) and the Codex rollouts (`CODEX_SESSIONS_DIR`, default `~/.codex/sessions`), finds each session's [root](data.md#factory-projects-only), and keeps the sessions of the roots whose `docs/agents/factory.yml` has a `dashboard.url`:

```yaml
dashboard:
  url: https://deck.example.test
```

- `dashboard.url` follows the [server rules](#servers): its origin names the server. Missing or empty, the project is skipped silently; not a string, not an `http://` or `https://` URL, or a `factory.yml` that is not valid YAML prints `Invalid dashboard.url in <root>` on stderr, and the project is skipped (exit 0).
- A [setting of this machine](#factorydeck-dashboard) for the root's normalised `origin` remote replaces `dashboard.url`: the root is sent to the setting's origin, whatever its `factory.yml` says (another `dashboard.url`, none, an invalid one, or a file that is not valid YAML), with no `Invalid dashboard.url in <root>` line, and nothing of it goes to the committed address. A root without `docs/agents/factory.yml` stays skipped, setting or not.
- A root without `docs/agents/factory.yml` is skipped, even when it was sent before. A root whose folder is gone follows the setting of the remote recorded at its last push on this machine; without one, the `dashboard.url` origin recorded then (never the address a setting gave), and it is not sent when its file had none. Never pushed from here, its sessions are skipped.
- A root whose `origin` remote changed or was removed since its last push, when the recorded remote has a setting and the current one has none, is not sent at all: `push` prints `<root>: its origin remote changed from <old> to <new>, so nothing is sent. Run factorydeck dashboard set <url> or factorydeck dashboard unset in it.` on stderr (without an `origin` remote, `<new>` is `none` and the line ends with `Run factorydeck dashboard unset in it.`, since `set` needs an `origin` remote), still sends the other projects, and exits 1 (a hook push writes the line to `push.log`). Its record in `state.json` is kept until `dashboard set` or `dashboard unset` in it settles it. This line is printed with `--server` too. When nothing else is sent, `No factory project has a dashboard.url.` is not printed.
- Once a project has a `dashboard.url` or a setting, every session of it still on the machine is sent, older ones included; a server it is newly sent to gets them all, from that server's own offsets, and the server it was sent to before keeps what it has. Nothing is sent for the other projects.
- The settings are read once, at the start of each push. When `dashboards.json` cannot be read or is not valid, the push sends nothing to any server, prints `Could not read <path>.` and exits 1 (a hook push exits 0 with no output and writes the line to `push.log`); an unreadable `credentials.json` is reported first.
- Under WSL, it also reads the Claude Code and Codex folders of the Windows home (`cmd.exe /c echo %USERPROFILE%`, converted with `wslpath`), and a Windows working directory `X:\a\b` counts as `/mnt/x/a/b`. A missing folder is skipped silently. A log found in both homes under one file key is sent from the larger file.
- A session of a [runner's clone](runners.md#how-a-runner-runs-a-job) (any folder under `<CLI home>/runner/<instance>/<project slug>/`, the worktrees beside `repo` included, gone or not) goes to the instance of that runner, whatever the project's `dashboard.url` says: the logged-in server whose origin gives that `<instance>` folder, with the remote of the clone's `repo`. A folder under `<project slug>/slot-<k>/` (`k` from 2 to 16) follows `slot-<k>/repo` (its remote and its `factory.yml`); any other folder under `<project slug>/` keeps using `repo`. The CLI home is also recognised through a symbolic link. As for any root, a clone whose `repo` has no `docs/agents/factory.yml` is skipped, and a gone `repo` keeps the remote of its last push on this machine (never pushed from here, its sessions are skipped). With no such login, or with several (`http://` and `https://` of one host and port), its sessions are skipped and sent nowhere else. A `dashboard.url` keeps naming the server of every other project of the machine. A setting of this machine does not change where a runner's clone goes.
- `--server <url>` sends only the projects sent to that origin: the setting's origin for a project that has one.

**What is sent.** Each server gets its projects' sessions with its own token from `credentials.json`. When `FACTORYDECK_RUNNER_TOKEN` is set and no login is stored for the origin of `FACTORYDECK_URL`, that origin gets them with the [runner token](#runner-tokens) instead, with the runner name in `X-FactoryDeck-Runner`, and counts as a logged-in server for the runner's clones; no other origin ever gets the token, so a project whose `dashboard.url` names another origin still needs a login there. A `401` on the runner token prints `Runner token refused by <origin>: create a new one on the Runners page.` instead of the line of the table below. A refused runner-token setup (`FACTORYDECK_URL` missing or invalid, or an invalid `FACTORYDECK_RUNNER_NAME`; see [Runner tokens](#runner-tokens)) prints its message on stderr, in `push.log` too, and the push goes on without the token. Each thread carries the `origin` remote of its root, in the normalised form of [Remotes](projects.md#remotes) written `https://<host>/<path>`, so no user name or password leaves the machine; a root without `origin`, or whose `origin` is not a git remote, sends `null`. Nothing but the batch fields is sent.

**How.** For each server, sorted by origin:

1. It asks the server's parser version with `GET /api/cli/version` (10 seconds to answer), once per push. A server whose version is below the CLI's `PARSER_VERSION`, or that answers `404` (a server from before resending), gets nothing: see [Errors](#factorydeck-push). A server above the CLI's is sent to as usual.
2. It picks the logs it has no local entry for, whose size changed, or whose local `parserVersion` is below the CLI's; an unchanged log is not sent. It asks their [offsets](#offsets) 500 keys a request, 5000 logs at a time. The server's answer always wins over the local state.
3. Each log is read from the server's `readTo` with its reader state; a log never sent, or shorter than its `readTo` (rewritten), is read from `0`. A log the server stored at a `parserVersion` below the CLI's is **resent**: read again from `0` and sent with `from: 0`, which [replaces its records](#parser-versions-and-resending) on the server.
4. Threads go in batches within the limits of the [answers table](#answers): a log too big for one batch is split into threads with consecutive `from` and `readTo`, sent in consecutive batches. A single line over 20 MB is skipped: a thread moves `readTo` past it with no record. A log that grew without a whole record still sends a thread, so `readTo` moves on. Each batch is gzip-compressed and has 60 seconds to be answered.
5. The local state is saved after each accepted batch.

**Resending after a parser upgrade.** A CLI with a higher `PARSER_VERSION` corrects what an older one sent, for every log still on the machine. Resent logs count toward the batch limits like any others, so a large resend takes several batches; a resend cut short continues next time from the server's `readTo`, at the new version. An offset mismatch during a resend is retried once, from the server's offset when the server already holds the new version, else from `0`. A log no longer on the machine is not resent, and its data on the server stays as it was.

**Output.** One line per server, on stdout, once its sending ends: `<origin>: <s> sessions, <c> API calls, <f> frictions sent.` or `<origin>: nothing new.`, where `<s>` counts distinct sessions with an accepted thread, `<c>` adds the `apiCalls` of the accepted batches' answers and `<f>` their frictions. When logs were resent, the line ends with `, <r> logs resent.` (`, 1 log resent.`), where `<r>` counts the logs resent because of their parser version whose first batch was accepted; their API calls and frictions also count in `<c>` and `<f>`. When the push skipped lines over 20 MB (step 4 above), the line ends, after its final period, with ` (<n> lines over 20 MB skipped)` (` (1 line over 20 MB skipped)`), as in `<origin>: 1 sessions, 4 API calls, 0 frictions sent. (2 lines over 20 MB skipped)`. `<n>` counts the skipped lines of all the server's projects in this push, each once, from when the batch that moves `readTo` past it is accepted; with none, the line has no such end. Lines about skipped projects and servers come first, on stderr. There is no progress line. With no project left: `No factory project has a dashboard.url.` (with `--server`: `No factory project has a dashboard.url on <origin>.`), exit 0.

**Errors.** Each one stops that server only, keeps what it accepted, and makes the exit code 1; the other servers send as usual. A failure part-way prints the summary of what was accepted, then the error on stderr.

| Case                                                                        | Message                                                                                    |
| --------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| No token for the server                                                     | `Not logged in to <origin>: run factorydeck login <origin>.`                               |
| `401`                                                                       | `Token refused by <origin>: run factorydeck login <origin>.`                               |
| No answer within 60 seconds (10 for the version), or `503`                  | `Could not reach <origin>, will send next time.`                                           |
| `409 Offset mismatch` a second time for one batch                           | `Offset mismatch on <origin>, will send next time.`                                        |
| A version below the CLI's, `404` to the version, or `409 Update the server` | `<origin> runs an older FactoryDeck: sending with this CLI is paused until it is updated.` |
| `409 Parser too old, update the CLI`                                        | `<origin> has data from a newer parser. Update the CLI: npm i -g factorydeck`              |
| Any other answer (`400`, `404`, `413`, `415`, `429`, another `409`…)        | `<origin> refused the data: <error> (<status>).`                                           |

A first `409 Offset mismatch` asks the offsets of the listed logs again and sends them from the server's offset. `<error>` is the answer's `error`, or `Unexpected answer` without one. A refused log is not skipped: it fails again next time.

**One at a time.** A push holds `push.lock` in the CLI folder while it runs. A second push prints `Another push is running.` and exits with code 0; a lock is taken over when its process is gone, or when the lock was written before that process started (the process id now belongs to another process, as after a runner container restart). Once it holds the lock, a push writes `lastPush.startedAt` to `state.json` and clears `pendingSince`. A manual push that ends with a `pendingSince` (a hook came while it ran) starts a [background push](#from-an-agents-hook), which sends it after the window.

#### From an agent's hook

`factorydeck push --hook` is made for the hooks of a coding agent (a `Stop` hook, Codex `notify`…), which [`factorydeck hooks install`](#factorydeck-hooks-install) adds: it starts the push in a detached background process and exits at once with code 0, printing nothing, whatever happens, so sending never slows down or breaks the agent.

- Under `--hook`, everything exits 0 with no output, usage errors included, and extra arguments are ignored (Codex `notify` appends a JSON argument). Only the command and `--server` are read: a command other than `push`, or an invalid `--server`, starts nothing. `--server <url>` is passed on to the background push. In a runner, the hooks send the sessions of its clones to its instance, as above.
- What the agent writes on standard input is read and ignored: drained for at most 1 second or 1 MB, and not read at all on a terminal.
- The background push is started with the same Node and entry file as the hook, in the user's home folder, with its own output ignored; the CLI folder and the log folders are passed on as absolute paths. A failed start appends `<time> Could not start the push: <error>` to `push.log` and still exits 0.
- Under WSL with a minimal `PATH`, it finds `cmd.exe` at `/mnt/c/Windows/System32/cmd.exe` (and converts the Windows home itself when `wslpath` is missing); a missing Windows home is skipped.

**The 30-second window.** A background push that finds the last push (`lastPush.startedAt`, manual pushes included) started less than 30 seconds ago does not send at once: it records `pendingSince` in `state.json`, waits until the 30 seconds are over, then sends. A start time in the future (a clock change) does not wait. A background push that finds another push running records `pendingSince` and ends at once. A push that ends with a `pendingSince` recorded since it started runs once more after its window, so a burst of hook calls sends once, then once more with everything that came during it, and the end of a session always goes.

**The log.** Every push writes its errors to `push.log` in the CLI folder, so the reason of a failure that [`status`](#factorydeck-status) points to is there; the background push also writes its summary there, while a manual push prints its summary on the terminal only. A manual push still prints its errors on stderr, and logs each line it prints there, `Invalid dashboard.url in <root>` included, as well as the message of an unexpected error. One line each: `<ISO 8601 UTC time> <line>`, errors prefixed `error:`, for example:

```
2026-03-12T09:30:04.000Z https://deck.example.test: 2 sessions, 41 API calls, 3 frictions sent.
2026-03-12T09:31:10.000Z error: Could not reach https://deck.example.test, will send next time.
```

Usage errors and skips (the window, a running push, a manual push's `Another push is running.`) are not logged, and a manual push stopped with Ctrl+C writes no reason for it. Only the push that holds `push.lock`, manual or in the background, trims the log, at the end of each run, failed or not, by an atomic rewrite to its last 1000 lines; a failed start appends a single line. A `push.log` that cannot be written changes neither what a push prints nor its exit code.

### factorydeck dashboard

Sets, on this machine only, where a project's sessions are [pushed](#factorydeck-push), so the repository says nothing about it. A setting replaces the project's `dashboard.url` on this machine, or stands in for it when there is none; the project still needs `docs/agents/factory.yml`.

- `factorydeck dashboard set <url>`, run anywhere inside a project (its main checkout, a subfolder or a worktree), stores the origin of `<url>` (the [server rules](#servers) apply) for the normalised `origin` remote of the main checkout ([Remotes](projects.md#remotes), written `<host>/<path>`), replacing a setting already stored for it, and prints `<remote>: sessions are now sent to <origin>.`, exit 0. It sends no request, so the server need not answer. When this machine has no login for `<origin>` (no entry in `credentials.json`, and no [runner token](#runner-tokens) for it), a second line follows: `Run factorydeck login <origin>.`. Setting the origin already stored, or the one `factory.yml` names, stores it and prints the same line.
- `factorydeck dashboard unset`, run inside a project, removes the setting of its remote and prints `<remote>: the setting of this machine is removed.`, or `<remote>: no setting on this machine.` when it had none; both exit 0. It does not need `factory.yml`. In a root whose `origin` remote changed since its last push, it also removes the setting of the remote recorded then (in `state.json`), with its own line, after the line of the current remote; it works there even when `origin` is gone.
- `factorydeck dashboard`, from any folder, prints one line per setting, `<remote>  <origin>`, sorted by remote, the remote column padded only on a terminal; with none, `No dashboard set on this machine.`. Exit 0.

Errors of `set`, the first that applies: a usage error (another word after `dashboard`, `set` without a URL, an extra argument, or `--server`; exit 2); `Invalid server URL: <url>. It needs http:// or https://.` (exit 2); `Not in a git repository.`; `No docs/agents/factory.yml in <root>.`; `No origin remote in <root>.` when the main checkout has no `origin` remote or one that is not a git remote; then the errors of [`dashboards.json`](#files); then `Could not read <path>.` for a `credentials.json` that cannot be read. Each one but the usage errors exits 1, and none stores anything. `unset` has the same errors but the `factory.yml` one and the `credentials.json` one, and its `No origin remote in <root>.` applies only when no remote was recorded for the root either. `factorydeck dashboard` has only those of `dashboards.json`.

A setting applies from the next push, hooks and the schedule included, with nothing to reinstall; after `unset`, the next push follows `factory.yml` again. It changes only where sessions are sent: the server still reads `factory.yml` from the project's default branch for everything else. Settings are kept per machine and per CLI folder: under WSL, the Linux CLI's settings also apply to the logs of the Windows home it reads, and a CLI run natively on Windows has its own.

### factorydeck hooks install

Adds, in the user settings of each coding agent found on the machine, a hook that runs [`factorydeck push --hook`](#from-an-agents-hook), so every turn sends the sessions without anyone thinking of it. The project's own settings are never touched.

| Agent       | Folder (found when it exists)               | File            | Hook                                                                  |
| ----------- | ------------------------------------------- | --------------- | --------------------------------------------------------------------- |
| Claude Code | `CLAUDE_CONFIG_DIR`, by default `~/.claude` | `settings.json` | a `command` hook on `Stop` and on `SessionEnd`, each in its own group |
| Codex       | `CODEX_HOME`, by default `~/.codex`         | `config.toml`   | the `notify` program                                                  |

`CLAUDE_CONFIG_DIR` and `CODEX_HOME` follow the rules of `FACTORYDECK_CLI_HOME`: empty counts as unset, `~` and `~/` are expanded, a relative path is resolved from the current folder.

The hook command is `"<node path>" "<real path of the CLI's entry file>" push --hook`, quoted, so it works without `factorydeck` or `node` on the agent's `PATH`. For Claude Code it is the `command` of a `{ "type": "command" }` hook, in a group with no `matcher`:

```json
{
  "hooks": {
    "Stop": [
      {
        "hooks": [
          {
            "type": "command",
            "command": "\"/usr/local/bin/node\" \"/usr/local/lib/node_modules/factorydeck/dist/main.js\" push --hook"
          }
        ]
      }
    ],
    "SessionEnd": [{ "hooks": [{ "type": "command", "command": "…same…" }] }]
  }
}
```

For Codex it is the top-level `notify` array, with each path written as a TOML literal string:

```toml
notify = ['/usr/local/bin/node', '/usr/local/lib/node_modules/factorydeck/dist/main.js', 'push', '--hook']
```

It prints one line per agent, Claude Code first, then Codex:

| Line                                                                                  | When                                                                                 |
| ------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| `Claude Code: hooks installed.` / `Codex: notify installed.`                          | a hook was added (for Claude Code, on at least one of the two events)                |
| `Claude Code: hooks updated.` / `Codex: notify updated.`                              | a hook of FactoryDeck with another path was replaced                                 |
| `<agent>: already installed.`                                                         | nothing to change: the file is not rewritten                                         |
| `Codex: notify already used by <program>; add factorydeck push --hook to it by hand.` | Codex already runs another `notify` program, left as it is                           |
| `<agent>: not found.`                                                                 | the agent's folder does not exist                                                    |
| `<agent>: could not read <path>.` (stderr)                                            | the file does not parse, or is valid JSON or TOML of the wrong shape                 |
| `<agent>: could not write <path>.` (stderr)                                           | the file cannot be written, or a `config.toml` change would alter more than `notify` |

- **Which entries are FactoryDeck's.** An entry is FactoryDeck's when its command ends with `push --hook` and contains `factorydeck`; for Codex, the `notify` array read as one command. One with another path (a new Node, a moved install) is replaced, never added twice; a duplicate is removed.
- **Everything else stays.** Every other setting and hook of the files stays as it is. `settings.json` keeps its key order and is written back as JSON indented with 2 spaces, ending with a newline; only the missing event is added. In `config.toml`, only the top-level `notify` changes, so comments and the rest of the file stay as they are: a new `notify` line goes before the first table header (and the comment lines right above it), followed by a blank line; an existing one is replaced over the whole span it covers, even over several lines. The new text is parsed before it is written: when its top-level `notify` is not the hook, or any other value differs, nothing is written.
- **Files.** A missing `settings.json` or `config.toml` in an existing folder is created; an empty one counts as empty settings. A file that is a symbolic link is written next to its target, atomically, keeping its mode; any file is written through a temporary file and a rename, read right before.
- **Each agent on its own.** A file that cannot be read or written stops that agent only. The exit code is 1 when an agent could not be read or written, 0 otherwise (`not found`, `already installed` and the `notify already used` notice included).
- **From an npx cache.** Run with `npx` (an entry file whose path contains `_npx`), the hook would point to a cache npm may delete: it prints `Install globally first: npm i -g factorydeck` and exits 1, writing nothing.
- **Under WSL**, it writes the Linux home only and prints `Claude Code (Windows): run factorydeck hooks install from Windows.` after the Claude Code line.

### factorydeck hooks uninstall

Removes only what `install` added: the entries of FactoryDeck on `Stop` and `SessionEnd`, then any group, event array or `hooks` object they leave empty; and a `notify` of FactoryDeck, with the blank line `install` added after it (a blank line right after `notify`, when a table header or a comment follows it, or when `notify` starts the file or follows a blank line), checked the same way before it is written. A `notify` of another program stays. It prints one line per agent: `Claude Code: hooks removed.`, `Codex: notify removed.`, `<agent>: not installed.` (the file, when it exists, is not rewritten) or `<agent>: not found.`, with the same `could not read` and `could not write` errors and exit codes as `install`.

`factorydeck hooks` without `install` or `uninstall`, with another word, an extra argument or `--server` is a usage error (exit 2).

### factorydeck schedule install

Adds a task to the system's scheduler that runs [`factorydeck push --hook`](#from-an-agents-hook) every 10 minutes, so the sessions of an agent with no hook, or whose hook was not installed, still reach the dashboard. The interval cannot be changed. It prints `Scheduled every 10 minutes.` (exit 0).

| System  | Scheduler                        | The task of FactoryDeck                                                | Its marker                                  |
| ------- | -------------------------------- | ---------------------------------------------------------------------- | ------------------------------------------- |
| Linux   | the user's crontab (`crontab`)   | one line                                                               | the line ends with `# factorydeck-schedule` |
| macOS   | a user LaunchAgent (`launchctl`) | `~/Library/LaunchAgents/com.factorydeck.push.plist`, every 600 seconds | the label `com.factorydeck.push`            |
| Windows | Task Scheduler (`schtasks`)      | a task that repeats every 10 minutes                                   | the task name `FactoryDeck push`            |

On Linux the line is, with the same Node and CLI entry file as the [hook command](#factorydeck-hooks-install), so it works with the short `PATH` of cron:

```
*/10 * * * * '/usr/local/bin/node' '/usr/local/lib/node_modules/factorydeck/dist/main.js' push --hook # factorydeck-schedule
```

- **Only its own task.** No other task of the scheduler is added, changed or removed. In a crontab, every other line is written back byte for byte (a last line gets the newline it lacked), and nothing is written when the crontab cannot be read; a user with no crontab gets one holding only the line of FactoryDeck.
- **Twice.** Installing again replaces its own task, with the paths of this run (after a Node upgrade or a move); in a crontab, the new line goes last and any duplicate of it goes.
- **The task's environment.** It runs with the environment of the scheduler, not of your shell: `FACTORYDECK_CLI_HOME`, `CLAUDE_PROJECTS_DIR` and `CODEX_SESSIONS_DIR` set in your shell do not reach it, so it uses the default folders. It sends as any [background push](#from-an-agents-hook) does, with the same 30-second window and `push.log`.
- **When it runs.** Cron and Task Scheduler skip the runs missed while the machine is off.
- **On Windows**, the task runs every 10 minutes while you are logged in, on mains power or on battery: it also starts on battery, and is not stopped when the machine goes on battery. A run shows no console window: the task runs the hook command through `%SystemRoot%\System32\conhost.exe --headless`, with no script of FactoryDeck in between. Installing asks for no password and no administrator rights. `install` gives `schtasks /Create /XML` the definition of the task, in `schedule-task.xml` in the [CLI folder](#files), and removes that file as soon as `schtasks` has answered; `uninstall` removes one that an interrupted install left there. A task created by an earlier version of the CLI keeps running as before (not on battery power, and a console window can show) until you run `schedule install` again; `uninstall` and `status` work with it too.
- **Under WSL**, it uses the Linux crontab, and also prints `WSL runs cron only while a WSL session is open.`
- **From an npx cache**, as for the hooks, it prints `Install globally first: npm i -g factorydeck` and exits 1, writing nothing.
- **When the scheduler cannot be reached** (no `crontab` command, a user not allowed to use it, `launchctl` or `schtasks` failing…), it prints `Could not install the schedule: <reason>.` on stderr and exits with code 1. The reason is the first line the command wrote on stderr, else its exit code; `the <command> command was not found` or `<command> did not answer` (10 seconds); or the file that could not be read or written. On macOS, a LaunchAgent that `launchctl` refuses leaves the LaunchAgents folder with the file it had before, if any, and an earlier agent that was loaded is loaded again (when `launchctl` refuses that too, it loads at the next login, and `status` still shows the schedule).

### factorydeck schedule uninstall

Removes only the task of FactoryDeck and prints `Schedule removed.`, or `No schedule installed.` when there is none (both exit 0). A crontab left with no line is removed. When the scheduler cannot be reached, it prints `Could not remove the schedule: <reason>.` and exits with code 1; on macOS, without a LaunchAgent file, it prints `No schedule installed.`

`factorydeck schedule` without `install` or `uninstall`, with another word, an extra argument or `--server` is a usage error (exit 2).

### factorydeck runner start [\<url\>]

Starts a [runner](runners.md) on this machine: it tells the instance at `<url>` that this machine can run coding agents, then takes the jobs of the queue and builds them with Claude Code in the foreground, as [How a runner runs a job](runners.md#how-a-runner-runs-a-job) describes. It uses the CLI login of that instance on this machine, or a [runner token](#runner-tokens); `--server <url>` works as on the other commands.

> A runner lets coding agents run every command without asking for permission. Run it only in a container or a virtual machine.

**Which instance.** Without `<url>` or `--server`, it uses the only instance of `credentials.json`. With none, it prints `Not logged in. Run factorydeck login <url>.` and exits 1; with several, it prints `Several instances: run factorydeck runner start <url>.`, then one origin per line, sorted, and exits 2. With a `<url>` this machine has no login for, it prints `Not logged in to <origin>. Run factorydeck login <origin>.` and exits 1. A `credentials.json` that cannot be read prints `Could not read <path>.` and exits 1. The login is read once, at start: a later `logout` or `login` on this machine is not picked up, and the next refused token stops the runner. Without `<url>` or `--server`, a set `FACTORYDECK_URL` names the instance in their place (an invalid one prints `Invalid server URL: <value>. It needs http:// or https://.`, exit 2).

**With a runner token.** When `FACTORYDECK_RUNNER_TOKEN` is set and the instance's origin is the one of `FACTORYDECK_URL`, the runner uses the token in place of the stored login for that origin, needs no `credentials.json` entry, and sends `X-FactoryDeck-Runner` with its runner name on every request; it prints that name in `Runner <name> connected to <origin>`. `FACTORYDECK_RUNNER_TOKEN` without `FACTORYDECK_URL` stops it with `Set FACTORYDECK_URL with FACTORYDECK_RUNNER_TOKEN.`, an invalid `FACTORYDECK_RUNNER_NAME` with `FACTORYDECK_RUNNER_NAME must be 1 to 64 letters, digits, ., _ or -` (both exit 2, before reading any file). A `401` to a heartbeat or a claim stops it with `Runner token refused by <origin>: create a new one on the Runners page.` (exit 1). The runner passes `FACTORYDECK_URL` (the instance's origin), `FACTORYDECK_RUNNER_TOKEN` and `FACTORYDECK_RUNNER_NAME` to its agents, so their hooks can push.

**Windows.** Runners run on Linux or macOS. On Windows, after the usage errors and before reading any file, it prints `Runners run on Linux or macOS: use WSL, a container or a virtual machine.` and exits 2.

**Options.** Other commands refuse them as an unknown option (exit 2).

- `--slots <n>`: how many jobs it runs at once, from 1 to 16, default 1. Only decimal digits after trimming (leading zeros allowed); anything else (`1.5`, `+2`, `0x2`, an empty or missing value) prints `--slots must be a whole number from 1 to 16`, and `--slots` given twice prints `--slots can be given once`, both usage errors (exit 2).
- `--label <name>`, repeatable: a label of this runner, stored by the instance. Each label is trimmed and lower-cased, then must start with a letter or digit, followed by at most 39 letters, digits, `.`, `_` or `-`; else it prints `--label must start with a letter or digit, then letters, digits, ., _ or -, at most 40` (exit 2). A label given twice is kept once, and the labels are sorted. More than 20 distinct labels prints `--label can be given at most 20 times` (exit 2).
- `--agent <name>`, repeatable: offer only this agent, `claude-code` or `codex`, whether or not it is on the `PATH`; `--agent none` offers no agent. Each value is trimmed and lower-cased, and an agent given twice is kept once. Any other value, or no value, prints `--agent must be claude-code, codex or none`, and `none` with another agent prints `--agent none cannot be given with another agent` (both exit 2). The [runner image](runners.md#the-runners-environment) passes the agents its setup found usable.

**Agents.** Without `--agent`, at start, it looks for `claude` and `codex` on its `PATH` the way the shell does: empty entries are ignored, a relative entry is read from the current folder, and only a regular file with the execute bit counts (a folder, a broken link or a file that cannot be executed counts as not found, and the search goes on). Found, the runner reports the agent `claude-code` for `claude` and `codex` for `codex`, in that order (`Agents: claude-code, codex`). It reports no other agent: only those the CLI has an adapter for. The agents are looked for once: installing one needs a restart of the runner. With no agent (none found, or `--agent none`) it still connects, with `Agents: none`, and takes no job.

**Start.** Once the usage errors and the credentials are checked, it prints the warning above on stderr. When exactly one of `JIRA_EMAIL` and `JIRA_API_TOKEN` is set (not empty once trimmed), it prints right after it on stderr `JIRA_EMAIL is set without JIRA_API_TOKEN: this runner takes no Jira jobs.` or `JIRA_API_TOKEN is set without JIRA_EMAIL: this runner takes no Jira jobs.`, once, and starts as usual. Then it sends its first [heartbeat](runners.md#the-heartbeat) at once, with a random `instance` id made at start (24 characters, base64url), the CLI version, the agents, the labels, the trackers (`jira` when `JIRA_EMAIL` and `JIRA_API_TOKEN` are both set and `linear` when `LINEAR_API_KEY` is set, each not empty once trimmed, sorted: `["jira"]`, `["linear"]`, `["jira", "linear"]` or `[]`) and the slots. Its heartbeats carry `"start": true` until the first one that answers `200`, retries included; the later ones carry no `start`. After the first `200` it prints on stdout:

```
Runner ada-laptop connected to https://deck.example.test
Agents: claude-code · Slots: 1 · Labels: arm64, gpu
Waiting for jobs.
```

`ada-laptop` is the machine of the login in `credentials.json`, or the runner name with a runner token. The second line reads `Agents: none` when it found no agent, and has no `· Labels: …` without labels; several agents or labels are separated by `, `. With trackers, it ends with `· Trackers: ` and their names after the labels (`Agents: claude-code · Slots: 1 · Trackers: linear`, `Agents: claude-code · Slots: 1 · Labels: gpu · Trackers: jira, linear`), and has nothing of it without any. A `200` whose body cannot be read still counts as connected.

**Next heartbeats.** Each next heartbeat goes `heartbeatSeconds` of the last answer after that answer arrived (an integer from 5 to 300; anything else counts as 30). It never sends one while another waits for its answer, and gives each request 15 seconds. Each heartbeat lists in `runs` the runs it is executing or whose completion it has not yet seen accepted; it stops the runs the answer lists in `cancel` and `drop`.

**Claims.** Once a heartbeat answered `200`, a runner with at least one agent and a free slot [claims a job](runners.md#claiming-a-job) every 5 seconds, and at once after one of its runs ends, whatever the projects of the runs it holds (its claim sends no `exclude`; the route still accepts it from an older CLI). After a rejection of an agent's `five_hour` or `seven_day` usage limit with a `resetsAt`, and until that `resetsAt` + 30 seconds, its claims carry `"skipAgents": ["claude-code"]`, and after a Codex usage limit that is not per-model, until its reset + 30 seconds, `"skipAgents": ["codex"]`; it keeps claiming meanwhile, even when every one of its agents is listed, and a restart forgets it ([Usage limits](runners.md#how-a-runner-runs-a-job)):

| Answer                                                         | What it does                                                                                                |
| -------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `200` with a job                                               | starts the job                                                                                              |
| `200` whose body is not a job                                  | starts nothing, prints `Could not read the job sent by <origin>.` on stderr once per runner start           |
| `204`                                                          | waits for the next claim                                                                                    |
| `409` `Send a heartbeat first` (removed from the Runners page) | claims nothing until the next heartbeat succeeds                                                            |
| `409` `This runner was restarted elsewhere` or `401`           | stops its agents as on a `drop`, prints the line of the refusals below and exits 1                          |
| no answer, a network error, a `408`, a `429` or a `5xx`        | skips that claim, under the single `Could not reach <origin>, retrying.` of the outage                      |
| any other answer                                               | skips that claim, prints `Unexpected answer from <origin> (HTTP <status>).` on stderr once per runner start |

A body is not a job when `run` is missing, its `id`, `jobId` or `attempt` is not a positive whole number, its `project` has no `slug` or `remote`, its `agent` is empty, or its `kind` is there and not a string. The other checks of a job (its [kind and what it acts on](runners.md#kinds-of-jobs)) complete its run `failed` instead.

**Jobs.** For each job it prints on stdout `#<n> <slug> (<kind>): started`, then `#<n> <slug> (<kind>): succeeded`, `failed: <failure>`, `cancelled` or `idle`, where `#<n>` is the job's reference as shown on screen (`#12`, or `ENG-123` for a key: `ENG-123 acme (build): started`), `<slug>` the project and `<kind>` the job's kind (`build` for a claim without `kind`; an unknown kind shown as in [its failure](runners.md#kinds-of-jobs)).

A job whose agent stopped on a usage limit is paused, not ended, as [Usage limits](runners.md#how-a-runner-runs-a-job) describes: the runner prints `#<n> <slug> (<kind>): paused until <YYYY-MM-DD HH:MM UTC>` (the time it resumes, the limit's reset + 30 seconds, cut to the minute), keeps the run, its slot, its clone and its test stack, sends the pause time to the instance, then at that time prints `#<n> <slug> (<kind>): resumed` and starts the agent again with `--resume <session id>` (Codex: `resume <thread id>`), in the same run. A cancel during the pause prints `cancelled`, a stop of the runner `failed: The runner was stopped`, and a drop nothing; a restarted runner does not resume it.

A job whose project has a [test stack](runners.md#how-a-runner-runs-a-job) prints `#<n> <slug> (<kind>): could not remove the test stack: <reason>` on stderr when the stack's `down` fails. Before its first claim, a runner started without `DOCKER_HOST` removes the `fd-run-<n>` Compose projects an earlier runner left on its Docker daemon, and prints `fd-run-<n>: could not remove the test stack: <reason>` on stderr for each one whose `down` fails or does not end within 2 minutes (`<reason>` is then `down did not end within 2 min`).

**Refusals.** On these answers to a heartbeat, the runner stops its agents as on a `drop`, prints the line on stderr and exits 1, at start as later:

| Answer                                                                                         | Line                                                                                                                               |
| ---------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `401`                                                                                          | `Run factorydeck login <origin>`, or with a runner token `Runner token refused by <origin>: create a new one on the Runners page.` |
| `409` (another `runner start` with the same login took over) or `400`, with an `error` message | the server's message, such as `This runner was restarted elsewhere`                                                                |
| `404`                                                                                          | `<origin> does not accept runners. Update the instance.`                                                                           |
| any other answer, or a `400` or `409` without an `error` message or with a blank one           | `Unexpected answer from <origin> (HTTP <status>).`                                                                                 |

**Outages.** No answer within 15 seconds, a network error, a `408`, a `429` or a `5xx` never stops the runner: it prints `Could not reach <origin>, retrying.` on stderr once per outage (a heartbeat or a claim that gets no answer), and tries again after 5, 10, 20, 40 then 60 seconds, 60 from then on. When a heartbeat succeeds again, it prints `Connected again.` on stdout, or the connected lines above when it had never connected; the next outage starts again from 5 seconds.

**Stopping.** Ctrl-C, `SIGTERM` or `SIGHUP` (its terminal closed) stops it, also before the first heartbeat (even while `credentials.json` is still being read): a heartbeat or a claim still waiting for its answer is abandoned. It stops its agents, prints `#<n> <slug> (<kind>): failed: The runner was stopped` for each, sends their pending events and completes their runs `failed` (each request tried once, within 10 seconds), then prints `Runner stopped.` on stdout and exits 0. Without a job, nothing is sent to the server. A second signal exits at once with code 130: it sends `SIGTERM` to the process group of each agent still running, without sending their events or completing their runs, which the instance ends as `lost` when their lease passes (10 minutes). The instance shows the runner as not responding 90 seconds after its last heartbeat.

Each completion carries the id of the agent's main session (`sessionId`) once the agent printed one, as [runners](runners.md#how-a-runner-runs-a-job) describes: it is what ties a run to the session the [push](#factorydeck-push) stores. Its lines carry no timestamp (Docker and the system journal add their own). Apart from its own clones under the CLI home, it reads and writes nothing in a project folder.

`factorydeck runner` without an action prints `Missing runner action: start.`, and another word prints `Unknown runner action: <word>.`; both are usage errors (exit 2).

### Help and exit codes

`factorydeck --help` prints `Usage: factorydeck <command> [options]` and one line per command and for `--server`; `factorydeck <command> --help` describes the command. Both go to stdout with exit 0.

Exit codes: 0 success, 1 failure, 2 usage error. A usage error (an unknown command or option, a missing or extra argument, an invalid URL) is checked first, before any file or server is read, and wins over `--help`: `factorydeck login not-a-url --help` is a usage error, while `factorydeck login --help` without a URL prints the help. An unknown command prints the help, and no command at all prints the help on stderr, both with exit 2. Ctrl-C exits with code 130 and saves nothing, except on a [runner](#factorydeck-runner-start-url), which it stops.

Errors go to stderr and everything else to stdout, with no colour and no spinner, the same with or without a terminal.

### Files

The CLI keeps its state in the folder `FACTORYDECK_CLI_HOME`, by default `~/.config/factorydeck` (`%APPDATA%\factorydeck` on Windows; under WSL, the Linux home). An empty `FACTORYDECK_CLI_HOME` counts as unset, `~/` is expanded, a relative path is resolved from the current folder, and `XDG_CONFIG_HOME` is not read. The folder is created with mode `700`.

The tokens live in `credentials.json` there, and nowhere else: one entry per server origin, readable only by the user (mode `600` where the file system has modes; on Windows, the rights of the profile apply). It is UTF-8 JSON indented with 2 spaces:

```json
{
  "version": 1,
  "servers": {
    "https://deck.example.test": {
      "token": "fdk_…",
      "account": {
        "id": 7,
        "email": "ada@example.test",
        "name": "Ada",
        "role": "dev"
      },
      "machine": "ada-laptop",
      "loggedInAt": "2026-03-02T09:30:00.000Z"
    }
  }
}
```

`push.log` there holds the errors of [every push](#from-an-agents-hook) and the summaries of the background ones, kept to the last 1000 lines.

`state.json` there holds what [`push`](#factorydeck-push) last had accepted, written atomically the same way:

```json
{
  "version": 1,
  "servers": {
    "https://deck.example.test": {
      "claude-code/4f1c…/main": {
        "readTo": 18342,
        "readerState": { "v": 1 },
        "parserVersion": 1,
        "size": 18342
      }
    }
  },
  "projects": {
    "/home/dev/shop": {
      "dashboardOrigin": "https://deck.example.test",
      "remote": "github.com/acme/shop"
    }
  },
  "lastPush": {
    "startedAt": "2026-03-12T09:30:00.000Z",
    "finishedAt": "2026-03-12T09:30:04.000Z",
    "exitCode": 0
  },
  "pendingSince": null
}
```

- Per server origin and file key: the `readTo` and reader state last accepted, the parser version the server keeps for that key (the batch's after a thread sent from `0`, the stored one after a later thread), and the log's `size` when it was all sent (the `readTo` while a split log is still being sent).
- `projects`: the `dashboard.url` origin and normalised remote of each root last pushed, used once its folder is gone, and to tell that its `origin` remote changed. A root that has `factory.yml` and either a valid `dashboard.url` or a [setting](#factorydeck-dashboard) is recorded; its `dashboardOrigin` is always the origin of its `factory.yml` (the instance of a runner's clone), never the setting's, and `null` when the file has none or an invalid one. An older CLI reading a `null` there counts the whole state as missing and uses the server's offsets.
- `lastPush`: when the last push started and ended, and its exit code; `finishedAt` and `exitCode` are `null` while it runs.
- `pendingSince`: when a hook push was first skipped by the window or by a running push since the last push started, or `null`; a missing `pendingSince` counts as `null`.
- A missing or unreadable `state.json` counts as no state: the server's offsets are used.

`credentials.json` is written atomically (a temporary file with mode `600`, then a rename), and read again right before each write, so two logins at once keep both servers. A missing or empty file holds no server. A file that cannot be read or is not valid prints `Could not read <path>.`, exits with code 1, and is left as it is; one that cannot be written prints `Could not write <path>.` with exit 1.

`dashboards.json` there holds the [settings of this machine](#factorydeck-dashboard): one entry per normalised remote, the same form as the remotes sent with sessions, so every clone and worktree of a repository shares one setting. Each value is an origin (path, query and trailing `/` dropped):

```json
{
  "version": 1,
  "projects": {
    "github.com/acme/shop": "https://deck.example.test"
  }
}
```

It is written atomically with mode `600`, and read again right before each write. A missing or empty file holds no setting. It is valid when `version` is `1` and `projects` maps non-empty remotes to values that are already origins; one bad entry makes the whole file invalid, and unknown top-level fields are dropped at the next write. Keys are compared exactly with the normalised remote. A file that cannot be read or is not valid prints `Could not read <path>.`, exits with code 1, and is left as it is; one that cannot be written prints `Could not write <path>.` with exit 1.

## Connecting the CLI

1. The CLI sends `POST /api/cli/login` with `{ "machine": "<name of the machine>" }`, without a session. The instance answers:

   ```json
   {
     "deviceCode": "<32 random bytes, base64url>",
     "userCode": "WDJB-MJHT",
     "verificationUrl": "https://deck.example.test/cli?code=WDJB-MJHT",
     "expiresIn": 600,
     "interval": 5
   }
   ```

2. The CLI shows the code and the URL. The developer opens the URL in their browser and approves the login on the [Connect page](#the-connect-page).
3. Meanwhile the CLI polls `POST /api/cli/login/poll` with `{ "deviceCode": "…" }` every 5 seconds. It answers `202` `{ "status": "pending" }` until the login is approved, then `200` `{ "token": "fdk_…", "account": { "id", "email", "name", "role" } }`, once.
4. The CLI keeps the token and sends it as `Authorization: Bearer <token>`.

### The login request

- `machine` is trimmed, then 1 to 80 characters; otherwise `400` with `{ "error": "Machine is required" }`, `{ "error": "Machine must be at most 80 characters" }` or `{ "error": "Machine holds a NUL character" }` and `"field": "machine"`. Unknown fields are ignored.
- Like every JSON route, a body that is not `application/json` answers `415` with `{ "error": "JSON body expected" }`, and a body over 1 MB answers `413` (see [Without a session](accounts.md#without-a-session)).
- `userCode` is 8 characters from `ABCDEFGHJKLMNPQRSTUVWXYZ23456789` (no `0`, `O`, `1` or `I`), shown `XXXX-XXXX`. The instance reads a code without letter case, dashes and spaces, so `wdjb mjht` is the same code.
- `verificationUrl` is `<origin>/cli?code=<userCode>`. `<origin>` is `FACTORYDECK_PUBLIC_URL` when it is set, whatever the request's `Host`. Otherwise it is the origin of the CLI's request: its `Host`, and `https` when the request came over HTTPS directly or with `X-Forwarded-Proto: https`.
- A login request lives 10 minutes: at 10 minutes or more it is expired. Pending requests live in the server's memory, so a restart cancels them. At most 1000 are pending at once; beyond, `POST /api/cli/login` answers `503` with `{ "error": "Too many pending logins, try again later" }`.

### Polling

The poll checks, in this order:

1. The body: without a `deviceCode` string, `400` with `{ "error": "Device code is required", "field": "deviceCode" }`.
2. The rate: a poll less than 5 seconds after the previous poll of the same login answers `429` with `{ "error": "Slow down" }`. The first poll may come at any time, and a refused poll does not count as the previous one.
3. The code: a cancelled, expired, unknown or already used login answers `410` with `{ "error": "This login is no longer valid. Run factorydeck login again." }`. So does an approved login whose account was deactivated before the poll.

The token is given once, to the first poll after the approval; the next poll answers `410`.

## The Connect page

`/cli?code=<userCode>` opens the Connect page for a signed-in account; signed out, it opens the [sign-in screen](accounts.md#the-sign-in-screen), which comes back to it once signed in. The page shows, without the sidebar, the card of the [sign-in screen](accounts.md#the-sign-in-screen) (centred on the page background, rising in once on its first paint) with the FactoryDeck logo tile and name and the title `Connect the FactoryDeck CLI`.

- With a code that is waiting for approval, it shows the line `<machine> asks to send sessions as <name> (<email>).`, with the name and email of the signed-in account, the code, and the buttons `Connect` and `Cancel`. Both are disabled while the choice is sent.
- `Connect` approves the login for the signed-in account and shows `Connected. You can go back to your terminal.` The CLI's next poll gets the token.
- `Cancel` cancels the login and shows `Cancelled.` The CLI's next poll answers `410`.
- While the code of the URL is read, the page shows nothing, so the card appears whole; while a typed code is read, the form stays in place with `Continue` disabled.
- Without a code, the page asks for it: a field `Code from your terminal` and a button `Continue`.
- An unknown or expired code, or one approved or cancelled already, shows `This code is not valid or has expired.` under the field, so another code can be typed.
- When the choice cannot be sent (the database or the server does not answer), the message shows under the buttons and both stay.

The page uses `POST /api/auth/cli` (read a login by its `code`), `POST /api/auth/cli/approve` and `POST /api/auth/cli/cancel`, all with `{ "code": "…" }` and a session. Each answers `410` with `{ "error": "This code is not valid or has expired." }` for a code that is not waiting for approval.

## CLI connections

Each approved login creates a **CLI connection**: the account, the machine name, a SHA-256 hash of the token, its creation time and its last use time. The token is `fdk_` followed by 32 random bytes in base64url; the instance never stores it, only its hash. A developer may have several connections, one per machine or more.

- A connection expires 30 days after its last use: at 30 days or more without use, its token is refused and the connection is deleted when it is seen.
- Each request with the token moves its last use, written at most once a minute.
- A manager sees the connections of every account on the [Team page](accounts.md#cli-connections-of-the-team), and can disconnect any of them there.
- [Deactivating an account](accounts.md#deactivating-an-account) deletes all its CLI connections, as it deletes its sign-in sessions. Their tokens stay refused after a reactivation: the developer runs `factorydeck login` again.
- A machine's [runner](runners.md) goes with its connection: a logout, a disconnect from the Team page or this page, a deactivation, or an expiry deletes it. A runner whose connection is past its 30 days counts as deleted from then on, even before the connection is seen and deleted.

## The CLI connections page

`CLI connections` in the [account menu](navigation.md#sidebar) opens `/account/cli`, with the sidebar, for any signed-in account. It lists the connections of the signed-in account only: a manager sees their own here, not the team's.

- **Header**: `CLI connections`, with the summary `<n> machines` (`1 machine`). The page has no period pills; the project select stays in the sidebar and changes nothing here.
- **Table**: in a card under the header, the columns `Machine`, `Connected` (the day the connection was made, `2 Mar 2026`) and `Last used` (`just now`, `3 min ago`, `2 h ago`, `5 d ago`), each with the exact date and time in a tooltip, and a `Disconnect` button at the end of each row. Rows are sorted by last use, most recent first. An expired connection is not listed.
- **Empty**: with no machine connected, the [install guide](#the-install-guide) takes the place of the table, fading in (`fade`, 320 ms) with no fold; after the last `Disconnect` it does so once that row has faded out.
- **Connect another machine**: with at least one machine connected, this button under the table, in the same card, opens and closes the [install guide](#the-install-guide) under it. The guide unfolds in 360 ms and folds in 280 ms, as the [fold of a group](interface.md#moments), and the chevron before the label turns from -90° (closed) to 0° (open) at the same pace; nothing moves under reduced motion. Inside the card the guide is a raised block. The guide is closed when the page opens; it keeps its open state across reloads. When the first machine appears while the guide is shown, the table shows and the guide stays open under it, until the person closes it or leaves the page.
- **Disconnect** asks `Disconnect <machine>?` with `Its CLI stops sending until you log in again.`, and the buttons `Cancel` and `Disconnect` (in the danger colour). Confirming deletes the connection: the row fades out in 320 ms, inert and hidden from assistive technology from the moment the answer lands, the rows below close the gap once the fade ends, the summary follows at once, and its token is refused from the next request. The focus moves to the `Disconnect` button of the row that took its place (the new last row when it was the last), or to the page when no machine is left. While it runs, the button reads `Disconnecting…` and the dialog cannot be closed. A connection that was already gone (disconnected from another tab, expired) counts as disconnected. When the database or the server does not answer, the dialog stays open with `Database unreachable. Try again in a moment.` or `Could not reach the server`, so the person can try again.

Until the list first answers, the page shows its first-load [skeleton](interface.md#motion): a bar in place of the header's summary, and a card with the machines table's column headers over three skeleton rows, at the column widths of the loaded table, so the headers do not move when the rows arrive, with neither the guide nor the button. It reloads every `refreshSeconds`, keeping its data on screen. A `503` shows the unreachable message. While the list loads, or when the server does not answer at load, neither the guide nor the button shows. A `503` also hides both on a later reload; they come back, with the guide as it was, once the list loads again. A later reload that gets no answer keeps what is on screen, the guide and the button included.

### The install guide

Titled `Connect a machine`, it gives four numbered steps, where `<address>` is the address of the page (`https://deck.example.test`):

1. `Install the CLI (Node 22 or later):` `npm install -g factorydeck`
2. `Log in to this instance, then approve the login in your browser:` `factorydeck login <address>`
3. `Name this instance in docs/agents/factory.yml of each project. Only the projects that have it are sent.`, the block below, then `The file is committed in the repository: one person adds the block with /setup-factory (dashboard option) and commits it; whoever clones the project afterwards has nothing to do.`

   ```yaml
   dashboard:
     url: <address>
   ```

4. `Install the agents' hooks:` `factorydeck hooks install`

After the last step: `Sessions are then sent as your agent works.`

Each command and the `dashboard:` block has its own `Copy` button, which puts exactly that text in the clipboard. The button then reads `Copied` for 2 seconds, or `Could not copy` for 4 seconds when the clipboard refuses; the text to copy is then selected.

### Routes of the page

Both need the session cookie: a CLI token counts for nothing there (`401` with `{ "error": "Not signed in" }`).

| Route                                      | Answer                                                                                                                                                                                               |
| ------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /api/account/cli-connections`         | `200` `{ "status": "ok", "refreshSeconds": <n>, "connections": [{ "id", "machine", "createdAt", "lastUsedAt" }] }`: the account's connections that have not expired, by last use, most recent first. |
| `DELETE /api/account/cli-connections/<id>` | `204` once the connection is deleted. A connection of another account, an unknown id or one already deleted answers `404` with `{ "error": "Connection not found" }`, and nothing is deleted.        |

While the database is unreachable, both answer `503` with the usual unreachable body.

## Runner tokens

A [runner token](runners.md#runner-tokens), created by a manager, connects runners without `factorydeck login`. The CLI reads it from three environment variables; an empty or blank value counts as unset, and values are trimmed:

- `FACTORYDECK_URL`: the instance the token belongs to. The CLI sends the token only to that origin, never to another one.
- `FACTORYDECK_RUNNER_TOKEN`: the token, `fdr_…`. It is a secret: the CLI never prints it, and the runner masks it in the events it sends, like the other known secrets.
- `FACTORYDECK_RUNNER_NAME`: the runner's name, 1 to 64 characters from `A-Z a-z 0-9 . _ -`. Unset, the name is the machine name with every character outside those turned into `-`, cut to 64 characters (`unknown` for an empty one). Runners of one token need distinct names: two machines running at once under one name take each other over.

[`runner start`](#factorydeck-runner-start-url), [`push`](#factorydeck-push), the hooks' background push and [`status`](#factorydeck-status) use them as their sections say.

## Routes with a token

The token is checked on the whole `/api/cli/` prefix, before any route, except `POST /api/cli/login` and `POST /api/cli/login/poll`. It is either the token of a CLI connection or a [runner token](runners.md#runner-tokens) (`fdr_…`). A request with `Authorization: Bearer <token>` of an active connection is signed in as its account on the routes under `/api/cli/`, and nowhere else: on every other route, the token counts for nothing and the session cookie is needed. On the routes under `/api/cli/`, the cookie counts for nothing. A missing, wrong, disconnected or expired token, or the token of a deactivated account, answers `401` with `{ "error": "Run factorydeck login" }`.

| Route                            | Answer                                                                                                                                                                                                                                                        |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /api/cli/me`                | `200` `{ "account": { "id", "email", "name", "role" }, "machine": "<machine name>", "runnerToken": null }`; with a runner token, `account` is the token's creator, `machine` the `X-FactoryDeck-Runner` name or `null`, and `runnerToken` `{ "id", "name" }`. |
| `POST /api/cli/logout`           | Deletes the connection of the token and answers `204`; the token is refused afterwards.                                                                                                                                                                       |
| `POST /api/cli/ingest`           | Stores a batch of session figures: see [Sending sessions](#sending-sessions).                                                                                                                                                                                 |
| `POST /api/cli/ingest/offsets`   | Gives the stored offset of each log: see [Offsets](#offsets).                                                                                                                                                                                                 |
| `POST /api/cli/runner/heartbeat` | Records the machine's runner: see [The heartbeat](runners.md#the-heartbeat).                                                                                                                                                                                  |

A runner token is accepted on `GET /api/cli/me`, `GET /api/cli/version`, `POST /api/cli/ingest`, `POST /api/cli/ingest/offsets` and every route under `/api/cli/runner/`; on any other route under `/api/cli/` (`POST /api/cli/logout` included) it answers `403` `{ "error": "Runner tokens only run runners" }`. A wrong or deleted runner token, or one whose creator is deactivated, answers `401` `{ "error": "Run factorydeck login" }`. Under `/api/cli/runner/`, a runner token needs the `X-FactoryDeck-Runner` header (see [The runner protocol](runners.md#the-runner-protocol)); on the other routes it is optional and names the machine, but when it is there with a name that is not 1 to 64 characters from `A-Z a-z 0-9 . _ -` the route answers the same `400` `{ "error": "Runner name is required", "field": "X-FactoryDeck-Runner" }` before checking the body (a route refused with `403` keeps its `403`). Each accepted request moves the token's `last_used_at`.

`POST /api/cli/login` and `POST /api/cli/login/poll` need no token. An unknown route under `/api/cli/` answers `401` with `{ "error": "Run factorydeck login" }` without a valid token, and `404` with one. While the database is unreachable, a route that reads the connections answers `503` with the usual unreachable body.

## Sending sessions

The CLI reads the session logs on the developer's machine and sends their figures with `POST /api/cli/ingest`; the logs themselves never leave the machine. A batch holds what the database stores for sessions, sub-agents, API calls, skill launches, prompts, closing lines and frictions, and nothing more: no prompt text or file content. The plain types of the batch and `PARSER_VERSION` live in `src/cli-ingest/batch.ts`, which imports nothing; its zod schema lives in `src/cli-ingest/batch-schema.ts`, which imports nothing from the server or the database. The CLI imports both.

### The parser

The log readers of `src/ingest/readers/` turn a log into threads of the batch, without the database or the file system, so the CLI and `pnpm demo` share one parser and give the same [figures](data.md#session-logs). A reader takes `{ bytes, from, readerState, home }` and the log's identity (and a Claude Code sub-agent's `meta.json` fields), and gives back the thread without `remote` and `frictions`, its frictions apart (with no file key yet), `readTo` (`from` plus the bytes of the complete lines read), the new **reader state** and the counts of lines skipped and records without a time. The reader state is a JSON value of at most 16 KB that holds what the reader needs to continue the log in the middle; a missing or unknown state reads the log from `0`. A reader answers `restart` when the log must be read again from `0`, as when a Codex rollout switches to usage records. An oxlint rule keeps the database, drizzle, the server and `node:fs` out of that folder.

The readers give each tool error and each stop block its [`details`](#frictions), masked. To give details to a call whose result comes in a later part of the log, the reader state keeps the input of each tool call still waiting for its result, already masked and cut to 2000 characters (a Codex custom tool call such as `apply_patch` included). When the state would pass 16 KB, the inputs of pending calls are dropped first, oldest first, and only then whole calls; a call that lost its input keeps its program and command hash, and its friction gets `details: null`. A reader state written before the details holds no input: its pending calls count as without input.

**For contributors:** a change of the parser that changes the records of a log already read raises `PARSER_VERSION` (`src/cli-ingest/batch.ts`), a positive whole number, which the batch carries as `parserVersion`.

### The batch

```json
{
  "parserVersion": 1,
  "threads": [
    {
      "fileKey": "claude-code/4f1c…/main",
      "agent": "claude-code",
      "sessionId": "4f1c…",
      "subAgentId": null,
      "remote": "git@github.com:acme/shop.git",
      "from": 0,
      "readTo": 18342,
      "readerState": null,
      "session": {
        "cwd": "/home/dev/shop",
        "gitBranch": "feat/12-cart",
        "gitBranches": ["main", "feat/12-cart"],
        "title": "Build the cart",
        "firstAt": "2026-03-12T09:00:00.000Z",
        "lastAt": "2026-03-12T09:30:00.000Z",
        "turnEnded": true
      },
      "apiCalls": [
        {
          "requestKey": "req_011",
          "at": "2026-03-12T09:01:00.000Z",
          "model": "claude-sonnet-4-5",
          "inputTokens": 100,
          "cacheWriteTokens": 10,
          "cacheReadTokens": 1000,
          "outputTokens": 50
        }
      ],
      "skillLaunches": [
        {
          "recordId": "9b2e…",
          "at": "2026-03-12T09:00:30.000Z",
          "skill": "build-feature",
          "subAgentId": null
        }
      ],
      "prompts": [
        {
          "recordId": "9b2e…",
          "at": "2026-03-12T09:00:30.000Z",
          "promptId": "c41a…",
          "command": "build-feature"
        }
      ],
      "closingLines": [
        {
          "recordId": "e07d…",
          "at": "2026-03-12T09:29:00.000Z",
          "position": 17904,
          "line": "Work item: #12 (builder)"
        }
      ],
      "frictions": [
        {
          "kind": "tool-error",
          "recordId": "9b2e…",
          "position": 0,
          "at": "2026-03-12T09:02:00.000Z",
          "tool": "Bash",
          "category": "command-failed",
          "program": "pnpm",
          "exitCode": 1,
          "commandHash": "3f5a…"
        }
      ]
    }
  ]
}
```

- A **thread** is one session log (`subAgentId: null`, with its `session` fields) or one sub-agent log (`subAgentId` set, with its `subAgent` fields: `toolUseId`, `agentType`, `description`, `model`, `cwd`, `gitBranch`, `firstAt`, `lastAt`). `apiCalls` may be empty or left out.
- `fileKey` is `<agent>/<session id>/<main | sub-agent id>`. It is the source of the thread's records, in place of a path on the machine, so the same session sent from two machines, or stored by the [local ingestion of an earlier version](data.md#data-stored-by-earlier-versions) and sent by a CLI, is one session and counts once.
- `from` and `readTo` are the byte offsets of the log, as the CLI reads it, that the thread starts at and reads up to; `readTo` may equal `from`, for a thread that only moves its reader state. The instance keeps, per file key, the last `readTo` and `readerState` received, whoever sent them, and the `parserVersion` of the last read from `0`, and checks `from` against them: see [Offsets](#offsets). A thread with `from: 0` replaces what its key stored: see [Parser versions and resending](#parser-versions-and-resending).
- `readerState` is required on each thread: any JSON value, `null` included, of at most 16 KB (16,384 bytes, the UTF-8 length of its `JSON.stringify`). It is what the CLI's reader needs to continue the log in the middle; the instance stores it with `readTo` and gives it back as an equal JSON value, never reading it. Like the rest of the batch, it holds no prompt text or file content, and no tool output: only a friction's [`details`](#frictions) do.
- A thread carries the fields of its thread up to `readTo`; they replace the stored ones, except `firstAt`, which keeps the earlier of the two (a thread sent from `0` sets it anew). When a session's main log has no working directory, the session takes the one of its earliest sub-agent, as the [root rules](data.md#factory-projects-only) say.
- Unknown fields are ignored, so a newer CLI is accepted by an older instance.

### Skill launches, prompts and closing lines

A thread may carry three more arrays, each empty or left out when it has none. They hold the [records of a log](data.md#session-logs): the [Skills view](skills.md) counts the launches, and the closing lines give a thread its [work item and role](roles-and-work-items.md) on every page, including the issue story.

- `skillLaunches`: each skill launched, by a `Skill` tool call or by a typed slash command: `recordId` (the log record's id), `at`, `skill` (at most 200 characters) and `subAgentId`, which is the thread's own (`null` on a session log) and may be left out. One record can launch several skills. A slash command whose skill instructions come in a later batch is resolved by the CLI, which keeps the pending command and sends the launch once resolved, on the session log.
- `prompts`: each prompt the developer typed, on a session log only: `recordId`, `at`, `promptId` (a string of at most 200 characters, or `null`) and `command`, the slash command's name without the `/`, or `null` for a plain prompt. **The text of a prompt is never sent**, only the name of the command it typed.
- `closingLines`: the last line of the assistant's reply that closes a turn, on a session log only: `recordId`, `at`, `position` (the record's byte offset in the log) and `line`, at most 200 characters.
- A `recordId` is the record's `uuid`, or `offset:<n>` for a record without one; at most 200 characters.
- A skill launch is known by its file key, record id and skill; a prompt and a closing line by their file key and record id. A marker is read when the pages are read, with the rules of the session's project, so a session whose project is added later shows its work item without being sent again.

### Frictions

A thread may hold `frictions`, the tool errors, stop blocks and compactions of its log, as the [log readers](data.md#session-logs) give them; they show on the [Frictions page](frictions.md), its report and its tags, as the ones [stored by earlier versions](data.md#data-stored-by-earlier-versions) do. `frictions` may be empty or left out. Each friction has:

- `kind`: `tool-error`, `stop-blocked` or `compaction`;
- `recordId`: the id of the log record it was read from (its `uuid`, or `offset:<n>` for a record without one), 1 to 200 characters;
- `position`: a whole number from 0 that tells apart several errors of one record;
- `at`: the record's time, ISO 8601 with an offset;
- for a `tool-error`: `tool` (`unknown` when the call is not found), `category` (`permission-denied`, `hook-blocked`, `tool-misuse`, `command-failed` or `other`), and `program`, `exitCode` and `commandHash` (the SHA-256 of the trimmed command, 64 lower-case hex characters), each `null` or left out when unknown;
- for a `stop-blocked`: `hookCommand`, the command of the refusing hook, with the home folder written `~`, or an empty string when the log's hook entry names no command;
- for a `compaction`: `trigger` (`auto`, `manual` or `null`), `preTokens` and `postTokens` (whole numbers or `null`).

A `tool-error` or a `stop-blocked` may also hold `details`, the texts its occurrences show, as the CLI cleaned them; the server stores them with the friction in `friction_detail` and keeps them as long as the friction. `details` left out or `null` stores no details.

- for a `tool-error`: `{ "shell", "input", "output", "outputHead" }`. `shell` is `true` for a shell command; `input` is its command, or the call's input as compact JSON (a plain-text input as is); `output` is the full output `Show full output` opens; `outputHead` is the first 20 non-empty lines of the output cut at 2000 characters, as the report shows them, or `null` for a shell command.
- for a `stop-blocked`: `{ "message", "messageHead" }`: the hook's message, and its first 20 non-empty lines cut at 2000 characters.
- Every field is required once `details` is there, and an unknown field is ignored. `input`, `outputHead` and `messageHead` hold at most 2001 characters, `output` and `message` at most 20,100 (UTF-16 code units, JavaScript's `.length`). An empty text is valid and means an empty output. A text over its limit, holding the NUL character, of the wrong type or missing answers `400` at its path (`threads.0.frictions.2.details.output`), with a message that never quotes the text, and stores nothing of the batch. The server stores the texts as sent: it cleans and masks nothing.
- The details count toward the body limits (5 MB sent, 20 MB decompressed), never toward the 20,000 records. `factorydeck push` splits a log into more threads, and a round into more batches, when the details would pass them.

The CLI builds the details from the log with this cleaning: colour codes, the `<tool_use_error>` tag, the `Exit code` line, Codex's output header and a last `Shell cwd was reset to <path>` line are removed, the home folder is written `~`, and the NUL character is removed. A tool error whose input is unknown gets `details: null`: a result whose call was never seen (`tool: "unknown"`), a call without an input (a Codex `patch_apply_end` whose patch is not in the log), or a call whose input left the reader state.

Before any cleaning and any cut, the CLI masks the known secrets of each text, replacing them with `[secret]`. For a non-shell input it masks the compact JSON or the plain text.

In the compact JSON, the secrets are looked for in two ways, and every character either one hides is hidden:

- **In the written text.** Each string, keys included, is decoded and masked with the rules below, so the quotes, backslashes and tabs are those of the written text. A line end (a line feed or a carriage return) ends a secret value, and no rule of 2 to 5 goes past it, so the other lines of a written file are kept; nor does a value go past the end of its string.
- **In the JSON as it is encoded.** The rules also run over the compact JSON itself, cut at its escaped line ends (`\n`, `\r`). There a value can take the letters of an escape (the `\t` of a tab) or run from a string into the ones after it (`{"old_string":"token='","new_string":"…"}`, a PEM block split over several strings). It can hide JSON punctuation too, so the result is not always valid JSON; it is only shown as text. This way never hides backslashes alone, nor the backslash that only encodes a character that stays.

Where this page says nothing of a case in the compact JSON, masking hides more rather than less:

- **`curl`.** In a JSON that holds `curl` anywhere, `-u` and `--user` credentials are masked in every string, at the start of a string and on each of its lines (`{"command":"curl","args":"-u user:password"}`).
- **A value apart from what announces it.** When a string or a key stops where a secret value would start, the next value is masked whole, whatever it holds: after a `--name` flag of rule 5 at its end, an assignment of rule 5 followed by nothing or by an opening quote, `Bearer` or `Basic` at its end, the `scheme://user:` of a URL, or, with `curl`, `-u` or `--user`, with or without the user and `:` (`["--token","value"]`, `["API_KEY=","value"]`).
- **A quote that may not end its value.** A quoted value (`"…"`, `'…'` or `\"…\"`) ends at its closing quote only when a space, the end of the line or one of `,;)]}<>&|` comes right after it (and, for `\"`, no backslash right before it); otherwise the rest of the line is masked (`API_KEY="a""b"`, `API_KEY="a"+"b"`). The same goes for a quoted value behind a prefix: backslashes, `$`, `@`, `u8` or one or two letters (`f"…"`, `$'…'`, `\'…\'`). With `curl`, `-u` or `--user` credentials that hold or touch a quote are masked up to the end of the line, when a `:` follows the flag, unless they are `"user:password"` or `'user:password'` ending at its quote in the same way (`-u user:"password"`, `-u "user":password`, `-u "user:pa\"ss"`); so are unquoted credentials ending in a backslash before a space.

A compact JSON that cannot be read as JSON is masked as plain text, and in the second way. The rules, in this order:

1. a PEM private key block, from `-----BEGIN … PRIVATE KEY-----` to its `-----END … PRIVATE KEY-----`, or to the end of the text when the end line is missing;
2. a token by its prefix, followed by at least 20 characters of `[A-Za-z0-9_-]`: `ghp_`, `gho_`, `ghu_`, `ghs_`, `ghr_`, `github_pat_`, `glpat-`, `sk-ant-`, `sk-`, `xoxb-`, `xoxp-`; and `AKIA` followed by 16 characters of `[0-9A-Z]`. A prefix counts only at the start of the text or after a character outside `[A-Za-z0-9_-]`, so `risk-assessment-…` is kept;
3. the value of `Bearer <value>` and `Basic <value>`, letter case ignored;
4. the credentials of a URL (`https://user:pass@host` becomes `https://[secret]@host`), and those of `curl -u <user>:<password>`, `curl --user <user>:<password>` and `curl --user=<user>:<password>`, unquoted or between `"` or `'`, which keep the flag and the quotes (`curl -u "[secret]"`);
5. the value of an assignment whose name, letter case ignored, ends with `TOKEN`, `SECRET` or `KEY`, or contains `PASSWORD` or `PASSWD`: `NAME=value`, `NAME: value`, `"NAME": "value"`, `--name value` and `--name=value`, with or without spaces around `=` and `:`. The forms with escaped quotes that the text itself holds, `\"NAME\": \"value\"` and `NAME=\"value\"`, match too, and their value becomes `\"[secret]\"`. An unquoted value runs up to the next space, quote, `&`, `;`, `,`, `}` or line end; a quoted one to its matching quote or the line end, and keeps its quotes (`DB_PASSWORD="[secret]"`). A value already `[secret]`, empty, or a `$VAR` or `${VAR}` reference is kept. In the compact JSON of a non-shell input, a field whose key matches these names (the whole key, ignoring any characters other than letters and digits at its end: `password`, `x api key`, `"token"?`) has its value masked: a string with all its lines, a number, `true`, `false` and `null` (written `"[secret]"`), and, in an array or an object, every value and every key, nested ones included. There, only an empty value, `[secret]`, `$VAR` and `${VAR}`, with `VAR` a variable name, are kept.

Masking leans toward too much (`primaryKey`, `sortKey`, `hotkey` or a JSON `"key"` are masked too), runs in a time linear in the text's length, and is limited to these forms: a secret in another format is sent as written. The command hash, program, exit code and category stay those of the unmasked command, so groups and repeated failures do not change; `hookCommand` and `program` are sent unmasked.

A friction is known by its file key, `recordId`, `kind` and `position`: the first one stored wins, and the same batch sent twice stores it once. A field of another kind set to a value other than `null` (a `hookCommand` on a tool error), an unknown `kind` or `category`, a missing `tool`, `category`, `hookCommand` or `at`, a `null` `hookCommand` on a `stop-blocked`, or an empty `tool` answers `400` with its path (`threads.0.frictions.2.kind`); so does `details` set to a value other than `null` on a `compaction`. A friction sent again keeps the details of the first one stored, and within one batch the first in batch order wins; a thread resent from `0` replaces them with its other records. Deleting a friction, with its session, sub-agent or project or by a resend from `0`, deletes its details. The details are never written to the server's output: when a batch cannot be stored, the server writes the one line `Could not store a CLI batch (<PostgreSQL error code>)` and answers `500` `{ "error": "Could not store the batch" }`. Opening the [occurrences](frictions.md#occurrences) of a sent friction shows its stored details, and `No details were sent for this friction.` for one sent without details.

### Project and sender

- `remote` is the `origin` remote of the thread's working directory, stored in the normalised form of [Remotes](projects.md#remotes). A remote that is not a git remote (a path, a `file://` URL) counts as `null`, never as an error.
- A session belongs to the project of its main log's remote; a sub-agent's remote gives the project only while the main log has none. A session whose remote is no project's is stored and shows once a project with that remote is added; a session with no remote is stored with none.
- Each session records the account and the machine (the CLI connection's name) that sent it first. Sent with a [runner token](runners.md#runner-tokens), the account is the token's creator and the machine the `X-FactoryDeck-Runner` name, or the token's name when the request has none (an invalid one is refused with `400`). A session sent later by another account keeps its first sender; the records of the second are added like any other. A session stored by the local ingestion of an earlier version gets the first CLI sender that sends it. `GET /api/sessions/<id>` gives it as `sentBy: { "name": "<the account's current name>", "machine": "<machine>" }`, or `null` for a session never sent by a CLI.
- Sending the same batch twice stores nothing twice (a thread sent from `0` replaces its key's records): a session, a sub-agent and an API call are known by their session id, sub-agent id and record key, a skill launch, a prompt and a closing line by their file key and record id, never by the machine.
- The instance never deletes a session or a record because a CLI stopped sending it.

### Answers

`200` with `{ "sessions": <n>, "threads": <n>, "apiCalls": <n> }`: the distinct sessions of the batch, the threads received, and the API calls this batch stored (a call already stored is not counted; one a thread sent from `0` replaces is). `threads: []` answers zeros.

The body is JSON, gzip-compressed or not (`Content-Encoding: gzip`). A batch is stored in one transaction, under the ingestion lock, or not at all. The checks run in this order:

| Answer | When                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `401`  | The token is refused: `{ "error": "Run factorydeck login" }`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `415`  | The body is not `application/json` (`{ "error": "JSON body expected" }`), or its `Content-Encoding` is not `gzip`, `x-gzip` or `identity`, read without letter case (`{ "error": "Content-Encoding must be gzip" }`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `413`  | The body is above 5 MB as sent: `{ "error": "Batch too large", "limit": "body" }`. This route has its own limits in place of the 1 MB of the other routes.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `413`  | The body is above 20 MB once decompressed: `limit` `decompressed`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `409`  | `parserVersion` reads as a whole number above the instance's `PARSER_VERSION`: `{ "error": "Update the server", "parserVersion": <the instance's> }`. See [Parser versions and resending](#parser-versions-and-resending).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `400`  | The body is not valid gzip or JSON (`{ "error": "Body is not valid gzip", "path": "" }`, `Body is not valid JSON`), or does not match the schema: `{ "error": "<message>", "path": "threads.3.apiCalls.12.at" }`, for the first problem only. So are a `fileKey` not derived from `agent`, `sessionId` and `subAgentId`, or sent twice; an id empty, over 200 characters or containing `/`; an `agent` other than `claude-code` or `codex`; a `parserVersion` that is not a whole number from 1 to 2,147,483,647; `readTo` below `from`; a `readerState` left out, above 16 KB or nested too deeply to serialise (`threads.2.readerState`); a negative or fractional offset, position or token count; a time that is not ISO 8601 with an offset; a `recordId` empty or over 200 characters; a `requestKey`, `skill` or `promptId` over 200 characters; a NUL character (`\u0000`) in any text, an item of `gitBranches` or a key or text inside `readerState` included (`Text holds a NUL character`, at the field's path, `threads.2.readerState` for anything inside it; the message never quotes the text), since PostgreSQL cannot store it; a lone UTF-16 surrogate (`\ud800`) in a key or text inside `readerState` (`Text is not valid Unicode`, at `threads.2.readerState`), which PostgreSQL's `jsonb` refuses; an empty `skill`, `command` or `line`, or a `line` over 200 characters; a skill launch whose `subAgentId` is not its thread's; prompts or closing lines on a sub-agent log (`threads.4.prompts`); a friction of an unknown `kind`, with a field of another kind or a missing field (see [Frictions](#frictions)). |
| `413`  | More than 2000 threads (`limit` `threads`) or 20 000 records in all, API calls, skill launches, prompts, closing lines and frictions together (`limit` `records`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `503`  | `{ "error": "Busy, try again" }` after waiting 30 seconds for the ingestion lock, held by a git host collection, a project deletion or another batch.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `409`  | A thread's key was stored at a newer `parserVersion` than the batch's: `{ "error": "Parser too old, update the CLI", "fileKey": "<key>", "parserVersion": <stored> }`, for the first such thread of the batch.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `409`  | A thread's `from` is not the stored `readTo` of its file key: `{ "error": "Offset mismatch", "mismatches": [{ "fileKey": "<key>", "readTo": <stored> }] }`, listing every mismatching thread of the batch. See [Offsets](#offsets).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `500`  | The database refused to store the batch: `{ "error": "Could not store the batch" }`. Nothing of the batch is stored, and the server writes only `Could not store a CLI batch (<PostgreSQL error code>)`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |

1 MB is 1,048,576 bytes; 5 MB and 20 MB the same way. 2000 threads and 20 000 records are accepted; one more is refused. While the database is unreachable, the route answers `503` with the usual unreachable body and stores nothing.

### Offsets

The offsets live on the instance, not on the machine: a CLI with no local state (a new machine, a formatted disk) asks for them and sends only what is new. A log gone from the machine is simply not sent again; its data stays as it was. The request and its answers are described in `src/cli-ingest/offsets-schema.ts`, which, like the batch schema, imports nothing from the server or the database.

`POST /api/cli/ingest/offsets` takes `{ "fileKeys": ["claude-code/4f1c…/main", …] }` and answers `200` with each key as last stored, or `null` for a key never sent:

```json
{
  "offsets": {
    "claude-code/4f1c…/main": {
      "readTo": 18342,
      "parserVersion": 1,
      "readerState": null
    },
    "claude-code/4f1c…/a1": null
  }
}
```

- Offsets are kept per file key, whoever sent it: any CLI token reads the offsets and reader state of any key, so a log copied to another machine continues from the same point. Keys are session ids nobody guesses.
- A key that is not a well-formed file key answers `null`, so a newer CLI stays accepted. Duplicates collapse; `"fileKeys": []` answers `{ "offsets": {} }`.
- The route reads without waiting for the ingestion lock. A stale answer ends in a `409` of the next batch, and the CLI asks again.
- A key's offset does not change when its thread's `remote` changes. Offsets are deleted with their session, when its project is removed; a removed session does not come back, and its threads are ignored whatever their `from`.

The checks of the route run in this order:

| Answer | When                                                                                                                                           |
| ------ | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `413`  | The body is above 1 MB, like any `/api` route: `{ "error": "Body too large" }`.                                                                |
| `415`  | The body is not `application/json`: `{ "error": "JSON body expected" }`.                                                                       |
| `401`  | The token is refused: `{ "error": "Run factorydeck login" }`.                                                                                  |
| `503`  | The database is unreachable, which the token check finds first: the usual unreachable body.                                                    |
| `400`  | The body is not valid JSON, `fileKeys` is missing or not an array, or a key is not a string: `{ "error": "<message>", "path": "fileKeys.3" }`. |
| `413`  | More than 500 keys, counted as sent: `{ "error": "Too many file keys", "limit": "fileKeys" }`. 500 keys are accepted.                          |

A batch checks each thread's `from` against these offsets, after taking the ingestion lock:

- A thread whose `from` is the stored `readTo` of its key is stored, and its `readTo` and `readerState` replace the stored ones; the stored `parserVersion` stays, even when the batch's is newer.
- A thread whose `from` is not the stored `readTo` refuses the whole batch with `409`, listing every mismatching thread with the stored `readTo`; nothing of the batch is stored. A key never stored counts as `readTo: 0`, so a thread of a new key with `from` above 0 is a mismatch.
- A thread with `from: 0` is always accepted: it reads its log again from the start and replaces what its key stored. The CLI sends a log from `0` when the log is shorter than its stored `readTo` (rewritten), or after a parser upgrade.

### Parser versions and resending

When the parser improves, the figures of past sessions are corrected by sending their logs again, from `0`, with the new parser, for every log still on a machine.

- `GET /api/cli/version`, with a CLI token of any role, answers `200` `{ "parserVersion": <n> }`: the instance's `PARSER_VERSION` (`src/cli-ingest/batch.ts`), the latest parser version it knows. It reads nothing beyond the token. Another method answers `404`.
- The instance keeps a `parserVersion` per file key only, never per session; the API shows it nowhere but in the [offsets](#offsets).
- A thread sent with `from: 0` replaces, in its batch's transaction, every record of its file key (API calls, skill launches, prompts, closing lines, frictions) and its thread's fields, then stores the new ones, and its key takes the batch's `parserVersion`. A main log resets its session's fields (its `firstAt` included) and takes the project of its resent `remote`, or keeps the stored one when the resent `remote` is `null`; a sub-agent log resets only its sub-agent's row. The sender of the session is always kept. Two resends from `0` at the same version leave the last one.
- Replacing works per file key: a session whose main log is sent again while its sub-agent logs are gone keeps the sub-agents' records. A key no CLI sends again keeps its records and its older `parserVersion`; the instance deletes nothing for want of a resend.
- A batch whose `parserVersion` is above the instance's answers `409 Update the server`, before the schema is checked, and stores nothing.
- A batch with a thread whose key was stored at a newer `parserVersion` answers `409 Parser too old, update the CLI` with that key and its stored version, and stores nothing. The stored versions are read under the ingestion lock, after the removed sessions are set aside and before the offsets are checked. A key never sent by a CLI but stored by the local ingestion of an earlier version counts as stored at the instance's `PARSER_VERSION`.
- A thread with `from` above `0` and a `parserVersion` above the stored one is accepted and keeps the stored version, so the CLI still sends that log again from `0`.
- Each batch of a resend is its own transaction: until the last one, the pages show the part sent again so far, and a push cut short resumes from the stored `readTo`. Two machines sending one key are served one after the other; the second gets a `409` when its batch no longer fits.
- How a CLI decides to send a log again, and what it keeps on the machine, belongs to the CLI: see [factorydeck push](#factorydeck-push).
