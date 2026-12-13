# factorydeck

The command line of [FactoryDeck](https://github.com/CGSeb/factorydeck): it logs in to your team's FactoryDeck server and sends it your agent sessions.

## Install

FactoryDeck's CLI needs Node 22 or later.

```sh
npm i -g factorydeck
```

Upgrade with `npm i -g factorydeck@latest`. `factorydeck --version` prints the version of the CLI and of its parser.

## Log in

```sh
factorydeck login https://deck.example.test
```

It prints a code and opens a page of your FactoryDeck in your browser: check that the code matches and approve the login. `factorydeck status` shows the servers you are logged in to, and `factorydeck logout <url>` logs out. `factorydeck --help` lists every command.

## Send your sessions

Add the address of your team's FactoryDeck to `docs/agents/factory.yml` in each project:

```yaml
dashboard:
  url: https://deck.example.test
```

When the address must not be committed (a private instance and a public repository, say), run `factorydeck dashboard set <url>` inside the project instead: the setting is kept on your machine only, in `dashboards.json` in the CLI folder, and replaces `dashboard.url` there. `factorydeck dashboard` lists the settings, and `factorydeck dashboard unset` removes the project's.

Then `factorydeck push` sends what is new in your sessions of those projects. The logs themselves stay on your machine: only the figures of a batch are sent.

`factorydeck hooks install` makes Claude Code and Codex push after each turn: it adds a hook that runs `factorydeck push --hook` to their user settings, and `factorydeck hooks uninstall` removes it. That command starts the push in the background and returns at once, printing nothing, and the push writes its summary and errors to `push.log` in the CLI folder. `factorydeck status` shows the agents whose hooks are installed, whether the schedule is installed, and the time and result of the last push.

`factorydeck schedule install` also pushes every 10 minutes, for the sessions of an agent with no hook: it adds a task to your crontab on Linux, a LaunchAgent on macOS, or a task of Task Scheduler on Windows, and `factorydeck schedule uninstall` removes it. No other task is touched. Under WSL, cron runs only while a WSL session is open.

## Documentation

Commands, files and exit codes: [docs/product/cli.md](https://github.com/CGSeb/factorydeck/blob/main/docs/product/cli.md).

## License

[MIT](LICENSE)
