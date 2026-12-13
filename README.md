<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/banner-dark.svg" />
    <img src="docs/assets/banner-light.svg" alt="FactoryDeck: watch your AI software factory run, and fix what blocks it until it runs on its own" width="100%" />
  </picture>
</p>

<p align="center">
  <a href="https://github.com/CGSeb/factorydeck/actions/workflows/ci.yml"><img src="https://github.com/CGSeb/factorydeck/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-0f766e" alt="MIT license" /></a>
  <a href="https://github.com/CGSeb/factorydeck-skills"><img src="https://img.shields.io/badge/factory-factorydeck--skills-0f766e" alt="Built for factorydeck-skills" /></a>
  <img src="https://img.shields.io/badge/self--hosted-yes-0f766e" alt="Self-hosted" />
</p>

<p align="center">
  <a href="#what-you-get">What you get</a> ·
  <a href="#get-started">Get started</a> ·
  <a href="docs/setup.md">Setup</a> ·
  <a href="docs/deploy.md">Hosting</a> ·
  <a href="docs/how-it-works.md">How it works</a> ·
  <a href="CONTRIBUTING.md">Contributing</a>
</p>

https://github.com/user-attachments/assets/d2f2deaa-ae12-4bb6-bf94-581b3859ade2

FactoryDeck is the dashboard of [**factorydeck-skills**](https://github.com/CGSeb/factorydeck-skills), an AI software factory you install in your projects. It shows how the factory runs: where it stalls, what slows the agents and how autonomous it gets, so you can tune it, retro after retro, until it runs on its own.

It is one dashboard for the whole team, on an instance you host, fed by a CLI on each machine and by your git host or issue tracker. The session logs stay on the machine: [How it works](docs/how-it-works.md) says what is sent.

## What you get

|                         |                                                                                                                                          |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| 📈 **Stats**            | Autonomy, quality, flow and tokens over time: merged without a person, why a person stepped in, right the first time.                    |
| 🗂️ **Overview**         | The factory at a glance: the issues by stage with the chosen stage's list, your move on the issues waiting for a person, and its health. |
| 🧭 **Issue story**      | How one issue got merged: each agent thread, each review score, and where the factory stopped for a person.                              |
| ⚠️ **Frictions**        | Tool errors and blocked stops, with their occurrences and a report you can hand to an agent to fix them.                                 |
| 🧩 **Features, bugs**   | Every feature and bug with its sessions, review rounds, score and tokens split by role; for a bug, whether its test failed first.        |
| ⚙️ **Jobs and runners** | Queue a build or a fix from the site, follow each job, and see the jobs each runner is running.                                          |
| 🔗 **Issue trackers**   | Issues on Linear or Jira, code on GitHub or GitLab.                                                                                      |
| 🧵 **Sessions**         | Every session and sub-agent, with its model, its tokens and the issue it worked on.                                                      |
| ⚡ **Skills, roles**    | Which skills your factory launches and how often, and where the tokens go by skill and role.                                             |
| 👥 **Team**             | Manager and developer accounts, invitation links, and the machines connected to the instance.                                            |

## Get started

Try it first: in a [source checkout](docs/getting-started.md#install), `pnpm build && pnpm demo` serves synthetic data on `http://127.0.0.1:4318`.

1. **Run an instance** with Docker Compose behind your HTTPS proxy ([hosting guide](docs/deploy.md)), or [from source](docs/getting-started.md).
2. **Set it up**: create the first manager account, add your projects with a git host token, invite your team.
3. **Name the instance in each project**, in `docs/agents/factory.yml`, with `/setup-factory`.
4. **Connect each machine**: `npm install -g factorydeck`, then `factorydeck login <url>` and `factorydeck hooks install`.
5. **Add a runner** (optional) to build issues from the site: [Running a runner in Docker](docs/runner.md).

[Setting up FactoryDeck](docs/setup.md) gives each step in detail.

## Contributing

Development setup, checks and conventions are in [CONTRIBUTING.md](CONTRIBUTING.md). What each page shows and what each figure means is in the [product documentation](docs/product/README.md).

## License

[MIT](LICENSE)
