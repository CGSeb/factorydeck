# Concepts

## What FactoryDeck is

FactoryDeck is a self-hosted team dashboard for an AI agent software factory: [factorydeck-skills](https://github.com/CGSeb/factorydeck-skills), a plugin of agent skills that write specs, build features from issues, review them and merge them. It shows which issues move, which wait for a person, what each run cost, and where agents ran into trouble. A manager runs the instance and adds the team's projects; each developer connects their machine with the `factorydeck` CLI.

## Factory projects

FactoryDeck only shows projects where the factory is installed: those with a `docs/agents/factory.yml` file at their root. The CLI sends a project's sessions only when that file names your instance in `dashboard: url:`. Your other sessions never leave your machine.

- One person runs `/setup-factory` in the project, sets the dashboard address and commits the file. Whoever clones it afterwards has nothing to do, and earlier sessions still on your machine are sent at the next push.
- A manager adds each project by its git remote. A session belongs to the project of its repository's `origin` remote, whatever folder it was cloned in. Sessions from a remote no project has stay hidden until a manager adds it.

## How data reaches the dashboard

1. **Your machine.** `factorydeck push` reads the Claude Code and Codex session logs on your machine, sub-agents included, and sends their figures to the instance. It only sends what is new; `factorydeck hooks install` runs it after each agent turn. The server reads no session log.
2. **The git host.** Every few minutes, the instance reads each project's issues, pull or merge requests, labels, checks and `factory.yml` from GitHub or GitLab, with the project's token. The refresh button of the sidebar starts a collection at once.
3. **Issue trackers.** A project can take its issues from Linear or Jira instead; its pull requests still come from the git host. Statuses that `factory.yml` maps to flow states count as the matching labels.

FactoryDeck stores figures and labels, not conversations: tokens, models, times, session titles, sub-agent descriptions, branches, skills launched and friction details. No prompt or file content is stored.

FactoryDeck writes to the git host or tracker only what people ask for from the site (answers to spec questions, merges, requests for changes), plus one cleanup after a merge: it removes the flow labels the issue still carries or, with Linear or Jira, moves the ticket to its done status.

## Roles and work items

FactoryDeck gives every thread a **role** (what it does) and a **work item** (the issue it works on), so every token lands on one role and at most one issue.

- **Role.** The main thread is `main`. A sub-agent takes the role of the first rule matching its description or agent type, such as `builder`, `reviewer`, `shipper`, `reworker`, `spec-checker`, `debugger` or `bug-checker` for the agents factorydeck-skills starts. With no match, its role is its agent type, or `unassigned`. A Codex sub-agent's description is the last part of its task name, read the way factorydeck-skills names it: `worker_for_12`, `review_12`, `ship_12`, `debug_12`, `check_spec_12` and `check_bug_12` read as `Worker for #12`, `Review #12`, `Ship #12`, `Debug #12`, `check-spec #12` and `check-bug #12`, and `review_eng_12` as `Review ENG-12`. `worker_12` reads as `worker_for_12`, and a number or a few words after the issue (`review_12_2`, `ship_12_rebase`) change nothing. A job's output names its steps the same way, and takes the job's issue for a name that gives only the role, such as `review`. Any other name is shown as Codex records it.
- **Work item.** The issue comes from a `Work item: #88` line an agent writes when it finishes, from `#<n>` in a sub-agent's description or the session title, or from a tracker key such as `ENG-123` on a Linear or Jira project. A sub-agent with no match takes its main thread's issue. A Codex session a runner job started, with no `Work item:` line, works on the job's issue, sub-agents included unless their description names another issue.
- **Added rules.** A manager can add role and work item rules on a project's settings page, for its own agents and conventions (a branch pattern such as `feat/52-export`, for example). They are tried before the built-in rules, and a change applies at once to past sessions too.
- **Unassigned.** Data that matches no rule is still counted, never dropped. A main thread with no work item shares its tokens among its sub-agents' issues; otherwise they show under `No work item`.

## Stages and outcomes

Each issue has one **stage**, the first that applies:

1. A pull request closing it merged: `Merged by a person` when the factory refused the merge, `Merged after a person` when a person helped, else `Merged`.
2. The issue is closed: `Closed without merge`.
3. By its label, from `issues.labels` in `factory.yml`: `Blocked`, `Needs spec`, `In review`, `Working`, then `Ready` (the factory can take it now).
4. Otherwise `Open`.

Boards group stages into `Backlog` (`Needs spec`, `Blocked`, `Open`), `Ready`, `Working`, `In review` and `Merged`.

- **Serenity report.** The comment `build-feature` writes on a pull request: a merge score out of 100, its threshold, review rounds and gates. It **refuses the merge** when the score is below the threshold, a gate failed, or the project turns off `build.auto_merge`.
- **Stop.** A moment the factory handed the issue to a person: a needs-spec episode, or a refusing report until the next report, the merge or the close. A stop with an end is answered; otherwise it is still waiting.
- **Help from a person.** Before the merge, a report refused it for its score or gates, or the issue carried the needs-spec label. Who clicked merge is unknown: agents use the person's own account.
- **Rework.** More than one pull request closes the issue, or it was reopened.
- **Kinds.** An issue carrying the project's `bugs.label` is a `bug`; every other one is a `feature`. Each reopening of a bug starts a new version on the bug pages.

## Using the dashboard

- **Sidebar.** Links to every page, plus `Team`, `Projects` and `Issue trackers` for a manager. Badges count ready features and bugs, running jobs, and issues waiting for you. The account menu holds your CLI connections and `Sign out`.
- **Project select.** One project or `All projects`, for every page. The choice lives in the address, so a link or a reload keeps it; list pages also remember it in your browser.
- **Period.** `Today`, `Last 7 days` (default), `Last 30 days` or `All time`, in your browser's time zone. Trends compare with the previous period of the same length.
- **Refresh.** Figures reload on their own every few seconds. New sessions appear once a CLI sends them, new issues after the next collection.
- **Theme.** `System`, `Light` or `Dark`.
- **Banners.** A warning lists projects whose collection failed and, for a manager, projects with no git host token.
- **Issue references.** A number shows as `#12`, a tracker key as it is, `ENG-123`. Links and filters take either.
- **Figures.** Tokens sum input, cache write, cache read and output, shown compact (`12.4K`); hover for the split. Cost is an estimate at API list prices in US dollars (`~$1.20`). A missing value shows `—`. For the same project and period, every page's token totals agree.

## Glossary

- **Factory project**: a repository with `docs/agents/factory.yml` at its root.
- **Session**: one conversation of a coding agent; its main thread and each sub-agent are **threads**.
- **API call**: one model response, with its tokens.
- **Role**: what a thread does in the factory.
- **Work item**: the issue a thread works on.
- **Stage**: where an issue stands, from its labels and pull requests.
- **Merged without a person**: stage `Merged` only.
- **Orchestration share**: a main thread's tokens with no work item, shared among its sub-agents' issues.
- **Friction**: a tool error or a blocked stop found in the session logs.

## See also

[Install](install.md), [The CLI](cli.md), [Overview](pages/overview.md), [Projects](admin/projects.md).
