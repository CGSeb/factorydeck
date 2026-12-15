# The factorydeck command

`factorydeck` runs on each developer's machine and sends your agent sessions to your team's instance, under your account. The logs stay on the machine: only the figures are sent. On a runner, it also builds jobs.

## Install

The CLI needs Node 22 or later.

```bash
npm install -g factorydeck
factorydeck login https://deck.example.test
factorydeck hooks install
```

Upgrade with `npm install -g factorydeck@latest`. `factorydeck --version` prints the version of the CLI and of its log parser.

Only the projects that name the instance in `docs/agents/factory.yml` are sent:

```yaml
dashboard:
  url: https://deck.example.test
```

See [Install FactoryDeck](install.md#prepare-each-project).

## Commands

`--server <url>` works on every command: it limits the command to that instance. `factorydeck --help` lists the commands, and `factorydeck <command> --help` describes one.

| Command                            | What it does                                                                                         |
| ---------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `factorydeck login <url>`          | Opens the instance in your browser: check the code and approve.                                      |
| `factorydeck logout <url>`         | Ends the connection and forgets its token on this machine.                                           |
| `factorydeck status`               | Shows your instances and whether they answer, the installed hooks and schedule, and the last push.   |
| `factorydeck push`                 | Sends what is new in your sessions of the factory projects.                                          |
| `factorydeck dashboard set <url>`  | Inside a project: sends its sessions to `<url>` from this machine only, in place of `dashboard.url`. |
| `factorydeck dashboard unset`      | Inside a project: removes that setting.                                                              |
| `factorydeck dashboard`            | Lists the settings of this machine.                                                                  |
| `factorydeck hooks install`        | Makes Claude Code and Codex push after each turn, with a hook in their user settings.                |
| `factorydeck hooks uninstall`      | Removes only the hooks that `install` added.                                                         |
| `factorydeck schedule install`     | Also pushes every 10 minutes, with the system's scheduler.                                           |
| `factorydeck schedule uninstall`   | Removes that task, and no other.                                                                     |
| `factorydeck runner start [<url>]` | Makes this machine a runner. See [Run a runner](runner.md).                                          |

Install the CLI globally before `hooks install` or `schedule install`: from an `npx` cache, both refuse, since the cache can be deleted.

### Useful details

- **Hooks never slow the agent.** The hook runs `factorydeck push --hook`, which starts the push in the background and returns at once, printing nothing. Its summary and errors go to `push.log`.
- **Under WSL**, `push` also reads the Claude Code and Codex logs of the Windows home. Run `factorydeck hooks install` from Windows too for Claude Code there. Cron runs only while a WSL session is open.
- **An older instance.** Sending pauses until the instance is updated to the CLI's version.
- **Other log folders.** Set `CLAUDE_PROJECTS_DIR` and `CODEX_SESSIONS_DIR` when your logs are not in `~/.claude/projects` and `~/.codex/sessions`. The scheduled task does not see variables set in your shell.

### Runner options

`factorydeck runner start` takes these options:

| Option           | What it does                                                                      |
| ---------------- | --------------------------------------------------------------------------------- |
| `--slots <n>`    | How many jobs it runs at once, from 1 to 16. Default: 1.                          |
| `--label <name>` | A label of this runner, repeatable. Jobs that need a label go to runners with it. |
| `--agent <name>` | Offer only this agent, `claude-code` or `codex`, repeatable; `none` offers none.  |

Without `--agent`, it offers `claude` and `codex` when they are on the `PATH`. With `FACTORYDECK_RUNNER_TOKEN` set, it connects with that runner token instead of a login. Runners run on Linux or macOS.

Ctrl-C stops the runner: its running jobs end `failed` with `The runner was stopped`.

## Where its files live

The CLI keeps its files in `~/.config/factorydeck`, or `%APPDATA%\factorydeck` on Windows. Set `FACTORYDECK_CLI_HOME` to use another folder.

| File               | What it holds                                       |
| ------------------ | --------------------------------------------------- |
| `credentials.json` | Your token for each instance, readable by you only. |
| `dashboards.json`  | The settings of `factorydeck dashboard set`.        |
| `state.json`       | What each instance has already accepted.            |
| `push.log`         | The errors and background summaries of the pushes.  |

## Exit codes

| Code  | Meaning                                                   |
| ----- | --------------------------------------------------------- |
| `0`   | Success. `push --hook` always exits 0.                    |
| `1`   | Failure, such as an instance that does not answer.        |
| `2`   | Usage error, such as an unknown option or an invalid URL. |
| `130` | Stopped with Ctrl-C. Nothing is saved.                    |

Errors go to stderr, everything else to stdout, with no colour.
