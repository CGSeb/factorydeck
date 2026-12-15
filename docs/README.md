# FactoryDeck documentation

FactoryDeck is a dashboard for a team whose code is built by AI agents: it shows what the agents built, what it cost and where they needed a person. Start with [Concepts](guide/concepts.md).

## Set it up

- [Install and host an instance](guide/install.md): the instance, each project, each developer's machine.
- [Run a runner](guide/runner.md): a machine that builds issues for you.
- [The `factorydeck` command](guide/cli.md): sends sessions and runs a runner.

## Use the dashboard

| Page                                  | What it answers                                              |
| ------------------------------------- | ------------------------------------------------------------ |
| [Overview](guide/pages/overview.md)   | Is the factory healthy? What waits for me?                   |
| [Features](guide/pages/features.md)   | Where does each issue stand, and what happened to it?        |
| [Bugs](guide/pages/bugs.md)           | Which bugs are open, being fixed or fixed?                   |
| [Stats](guide/pages/stats.md)         | How autonomous, how good, how fast and how costly?           |
| [Frictions](guide/pages/frictions.md) | Where do the agents stumble?                                 |
| [Sessions](guide/pages/sessions.md)   | What did each agent conversation do?                         |
| [Skills](guide/pages/skills.md)       | Which skills run, and what do they cost?                     |
| [Jobs](guide/pages/jobs.md)           | What is queued, what is building now, how did the last end?  |
| [Runners](guide/pages/runners.md)     | Which machines build, and which projects can each one build? |

## Administer it (managers)

- [Team and accounts](guide/admin/team-and-accounts.md)
- [Projects](guide/admin/projects.md)
- [Notifications](guide/admin/notifications.md)
- [Issue trackers](guide/admin/trackers.md)

## For contributors

- [Runner protocol](reference/runner-protocol.md): the contract between a runner and the server.
- [Architecture decisions](adr/README.md): the technical choices and why they were made.
- [Contributing](../CONTRIBUTING.md): development setup, checks and releases.
