# How FactoryDeck works

```mermaid
flowchart LR
  subgraph machine["Each developer's machine"]
    direction LR
    logs["Claude Code logs<br/>~/.claude/projects"]
    codex["Codex logs<br/>~/.codex/sessions"]
    push(["factorydeck push"])
    logs --> push
    codex --> push
  end
  subgraph instance["Your FactoryDeck instance"]
    direction LR
    collect(["git host collection"])
    db[("PostgreSQL")]
    app["FactoryDeck<br/>127.0.0.1:4317 by default"]
    collect --> db
    db --> app
  end
  push -- "figures and labels" --> app
  host["GitHub or GitLab<br/>via gh or glab"] -- "issues, pull requests,<br/>labels, checks" --> collect
```

1. **Push**: the [CLI](product/cli.md#factorydeck-push) reads the Claude Code and Codex session logs on each developer's machine, sub-agents included, and sends their figures to the instance, which stores them in PostgreSQL. A second push only sends what is new. The server itself reads no session log.
2. **Collect** reads the factory settings, issues, pull or merge requests, labels and checks from the git host of each project that has a token, through the `gh` or `glab` CLI. FactoryDeck only reads the git host, it never writes to it.
3. **Link** matches each session to a role and a work item, then each work item to its outcome, so every run, error and intervention lands on the issue it belongs to:

```mermaid
flowchart LR
  session["Session<br/>and sub-agents"] -- "role rules" --> role["Role<br/>builder, reviewer…"]
  session -- "work item rules" --> issue["Issue #52"]
  issue --> pr["Pull request"]
  pr --> outcome["Outcome<br/>merged alone, after a person,<br/>rework, score"]
```

Sessions that match no rule still count, under an **unassigned** role, so the totals are always complete.

The server answers on `127.0.0.1` unless `FACTORYDECK_HOST` names another IP address. A team reaches it through a reverse proxy at the address `FACTORYDECK_PUBLIC_URL` declares, which the links it gives out (the CLI login URL, the reset link of `pnpm account:reset-link`) point to: see [Hosting for a team](getting-started.md#hosting-for-a-team).

## What is stored

Figures and labels, not conversations: token counts, models and times, session titles, sub-agent descriptions, branches, the skills and slash commands launched, the closing line of each turn, and for each friction its kind, tool, category, program, exit code, a hash of its command and the command of a refusing hook. No prompt or file content is stored. The details of a friction sent by a CLI are stored with it: the command or input and the output of a tool error, the message of a stop block, as the CLI cleaned them. For frictions stored by an earlier version, which read the logs on the server, opening a row of the Frictions page to read its latest occurrences reads their commands and error messages from those logs, when they are still there, and opening the full output of one occurrence reads that output again; each is read for that request only: they are never written to the database, a cache, a file or FactoryDeck's own output. The occurrences of a friction sent by a CLI from another machine show its stored details, read from the database and never from a log; one sent without details says `Details stay on the developer's machine.`

## Only factory projects

FactoryDeck only shows the projects where the factory is installed, that is with a `docs/agents/factory.yml` file at their root. The CLI sends the sessions of those whose file names your instance (`dashboard: url:`); your other sessions never leave your machine.

> [!TIP]
> FactoryDeck is the dashboard of [**factorydeck-skills**](https://github.com/CGSeb/factorydeck-skills), the factory itself: a plugin of agent skills that write specs, build features from issues, review them and merge them. Follow its [install steps](https://github.com/CGSeb/factorydeck-skills#install), then run `/setup-factory` in your project: once its `dashboard.url` is set, its earlier sessions are sent at the next push.

A manager adds each project by its git remote on the Projects page, under the name it shows. A session belongs to the project of its repository's `origin` remote, whatever folder it was cloned in; sessions of a remote no project has stay hidden until it is added. The project select of the sidebar shows one project, or all of them, on every page; the choice lives in the `project` URL parameter, the project's slug, so a link or a reload keeps it.

To install and configure FactoryDeck, see [Getting started](getting-started.md).
