# FactoryDeck product documentation

What FactoryDeck does, what each page shows and what each figure means. It describes the product as it is on the main branch: a change of behaviour updates its page here in the same pull request.

For installing and running FactoryDeck, see [Getting started](../getting-started.md); for the big picture, [How FactoryDeck works](../how-it-works.md).
To host an instance for a team with the Docker image, see the [hosting guide](../deploy.md).

## Pages

| Page                                                | What it covers                                                                                               |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| [Data and collection](data.md)                      | Session logs (Claude Code, Codex), factory projects, the git host, what is stored and when.                  |
| [Roles and work items](roles-and-work-items.md)     | How each thread gets a role and an issue, the built-in rules and the rules each project adds.                |
| [Outcomes](outcomes.md)                             | Stages, serenity reports, help from a person, stops and rework.                                              |
| [Navigation and conventions](navigation.md)         | Sidebar, project select, periods, refresh, theme, banners, number formats, empty states.                     |
| [Overview](overview.md)                             | The home page: factory health, issues waiting for a person, the board by stage.                              |
| [Features and issues](features.md)                  | The list of issues and the story of one issue.                                                               |
| [Bugs](bugs.md)                                     | The bugs still open, being fixed and fixed in the period, with how each fix was reproduced.                  |
| [Stats](stats.md)                                   | Autonomy, quality, flow and cost figures, their trends and their definitions, and the Jobs view.             |
| [Frictions](frictions.md)                           | Tool errors and blocked stops, by category, tool, command, role and issue, with occurrences.                 |
| [Sessions](sessions.md)                             | Session states, the session list and the session page.                                                       |
| [Skills](skills.md)                                 | Skill launches and attribution, the Skills view of Stats and the skill page.                                 |
| [Accounts](accounts.md)                             | Roles, the setup code of a new instance, the first manager and the session cookie.                           |
| [Projects](projects.md)                             | The projects a manager adds by their git remote, and the admin routes.                                       |
| [Notifications](notifications.md)                   | The webhooks of a project (Slack, Discord, JSON), their messages, delivery, retries and admin routes.        |
| [Issue tracker connections](trackers.md)            | The Linear connections a manager declares for the instance, their check and their admin routes.              |
| [The CLI](cli.md)                                   | The `factorydeck` command, its login from the browser, its token, routes and connections.                    |
| [Runners and jobs](runners.md)                      | The runner of each connected machine, its heartbeat, the Runners page, and the stored jobs, runs and events. |
| [Runner and CLI conventions](runner-conventions.md) | The rules the runner and the CLI share: empty values, exit codes, run ends, failure reasons, secrets.        |
| [Jobs](jobs.md)                                     | The Jobs page: what is queued, what each runner is building now and how the last jobs ended.                 |
| [Interface](interface.md)                           | Design tokens, components, charts, accessibility and layout rules every page follows.                        |

## Glossary

- **Factory project**: a git repository with `docs/agents/factory.yml` at its root. The CLI sends the sessions of no other project ([Data](data.md#factory-projects-only)).
- **Session**: one conversation of a coding agent, with its **main thread** and its **sub-agents**. Each of them is a **thread**.
- **API call**: one model response, with its input, cache write, cache read and output tokens.
- **Role**: what a thread does in the factory (`builder`, `reviewer`, `main`…), from the added and built-in role rules ([Roles and work items](roles-and-work-items.md)).
- **Work item**: the issue a thread works on, named by its issue reference.
- **Issue reference**: how FactoryDeck names an issue ([Data](data.md#what-is-stored)): a git host issue number (`12`), shown `#12`, or a tracker key (`ENG-123`), shown as it is. Every page, link and filter takes either ([Navigation](navigation.md#issue-references)).
- **Stage**: where an issue stands, from its labels and pull requests ([Outcomes](outcomes.md#stages)).
- **Serenity report**: the comment `build-feature` writes on a pull request with its merge score, threshold, review rounds and gates.
- **Merged issue**: an issue at stage `Merged`, `Merged after a person` or `Merged by a person`; **merged without a person** means stage `Merged` only.
- **Stop**: a moment the factory handed an issue to a person: a spec question, or a serenity report that refused the merge.
- **Orchestration share**: the tokens of a main thread with no work item, shared among the issues of its sub-agents.
- **Friction**: a tool error or a blocked stop recorded from the session logs ([Frictions](frictions.md)).
- **Period**: `Today`, `Last 7 days`, `Last 30 days` or `All time`, in the browser's time zone.

## History

Each page sums up the feature specs FactoryDeck was built from (specs 001 to 050). They were removed from the repository once this documentation replaced them; each closed issue links its spec as it was, at commit [`cdd2d93`](https://github.com/CGSeb/factorydeck/tree/cdd2d93a9b88749872c3cff559cb204ac59d87e7/docs/specs). New features are specified in their issue.
