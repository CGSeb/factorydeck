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
  <img src="https://img.shields.io/badge/local--first-yes-0f766e" alt="Local-first" />
</p>

<p align="center">
  <a href="#what-you-get">What you get</a> ·
  <a href="docs/getting-started.md">Getting started</a> ·
  <a href="docs/deploy.md">Hosting</a> ·
  <a href="docs/how-it-works.md">How it works</a> ·
  <a href="CONTRIBUTING.md">Contributing</a>
</p>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/loop-dark.svg" />
  <img src="docs/assets/loop-light.svg" alt="The improvement loop: the factory runs, FactoryDeck shows it, you spot blockers and frictions, you tune the factory; each turn, the share of issues merged without a person grows" width="100%" />
</picture>

FactoryDeck is the dashboard of [**factorydeck-skills**](https://github.com/CGSeb/factorydeck-skills), an AI software factory you install in your projects: agent skills that write specs, build features from issues, review them and merge them.

Once the factory runs, **FactoryDeck shows you how it runs**, so you can make it better, retro after retro, until it runs on its own:

- **Follow the flow**: every issue from ready to merged, what is building now, what waits in review and what is blocked.
- **See where it stalls**: where a person had to step in, and why: a spec question, a score below the threshold, failed checks.
- **Find the frictions**: tool errors, permission denials, blocked stops and failed commands, by role, tool and day.
- **Measure the progress**: the share of issues merged without a person, right the first time, review rounds, and what each step costs.

Each turn of the loop should leave fewer issues waiting for a person and fewer frictions per run. FactoryDeck tells you whether it did.

FactoryDeck shows only the projects where the factory is installed. Session logs stay on each developer's machine: [the CLI](docs/product/cli.md) sends your own instance their figures, labels and [friction details](docs/how-it-works.md#what-is-stored).

## What you get

|                      |                                                                                                               |
| -------------------- | ------------------------------------------------------------------------------------------------------------- |
| 📈 **Stats**         | Autonomy, quality and flow over time: merged without a person, why a person stepped in, right the first time. |
| 🗂️ **Overview**      | The factory at a glance: its health, the issues waiting for you, and issues from ready to merged.             |
| 🧭 **Issue story**   | How one issue got merged: each agent thread, each review verdict, and the moment a person had to step in.     |
| ⚠️ **Frictions**     | Tool errors, permission denials, blocked stops and failed commands, to fix the ones that come back.           |
| 🧩 **Features**      | Every issue with its sessions, review rounds, score and cost, split by role.                                  |
| 🧵 **Sessions**      | Every session and sub-agent, with its model, its tokens and the issue it worked on.                           |
| ⚡ **Skills, roles** | Which skills and roles your factory launches, how often, and what each one costs.                             |

<table>
  <tr>
    <td width="50%">
      <a href="docs/assets/screenshots/overview-light.png">
        <picture>
          <source media="(prefers-color-scheme: dark)" srcset="docs/assets/screenshots/overview-dark.png" />
          <img src="docs/assets/screenshots/overview-light.png" alt="Overview page: issues by state, from ready to merged, with their review round and score" />
        </picture>
      </a>
      <p align="center"><b>Overview</b>: the factory at a glance</p>
    </td>
    <td width="50%">
      <a href="docs/assets/screenshots/issue-light.png">
        <picture>
          <source media="(prefers-color-scheme: dark)" srcset="docs/assets/screenshots/issue-dark.png" />
          <img src="docs/assets/screenshots/issue-light.png" alt="Issue page: how issue 28 got merged, from the builder through a refused review, a rework and a second review to the shipper" />
        </picture>
      </a>
      <p align="center"><b>Issue</b>: how it got merged</p>
    </td>
  </tr>
  <tr>
    <td width="50%">
      <a href="docs/assets/screenshots/frictions-light.png">
        <picture>
          <source media="(prefers-color-scheme: dark)" srcset="docs/assets/screenshots/frictions-dark.png" />
          <img src="docs/assets/screenshots/frictions-light.png" alt="Frictions page: frictions per 100 API calls by day, by category and by tool" />
        </picture>
      </a>
      <p align="center"><b>Frictions</b>: what slows your agents down</p>
    </td>
    <td width="50%">
      <a href="docs/assets/screenshots/features-light.png">
        <picture>
          <source media="(prefers-color-scheme: dark)" srcset="docs/assets/screenshots/features-dark.png" />
          <img src="docs/assets/screenshots/features-light.png" alt="Features page: issues grouped by state, with sessions, rounds, score and cost split by role" />
        </picture>
      </a>
      <p align="center"><b>Features</b>: every issue, its rounds and its cost</p>
    </td>
  </tr>
</table>

<sub>Screenshots show the synthetic data of <code>pnpm demo</code>. Click one to see it full size.</sub>

## Get started

1. Install the factory in your projects: follow the [factorydeck-skills install steps](https://github.com/CGSeb/factorydeck-skills#install), then run `/setup-factory`.
2. Run FactoryDeck from source: see [Getting started](docs/getting-started.md) for the setup and the configuration. The server brings its database schema up to date at each start, so upgrading is updating it and restarting it. To host an instance for a team with the Docker image and Docker Compose, follow the [hosting guide](docs/deploy.md).
3. Connect your machine to your team's FactoryDeck with the CLI, in four steps, with your instance's address in place of `https://deck.example.test`:
   1. Install the CLI (Node 22 or later):

      ```sh
      npm install -g factorydeck
      ```

   2. Log in to the instance, then approve the login in the browser page it opens:

      ```sh
      factorydeck login https://deck.example.test
      ```

   3. Name the instance in `docs/agents/factory.yml` of each project. Only the projects that have it are sent. The file is committed in the repository: one person adds the block with `/setup-factory` (dashboard option) and commits it; whoever clones the project afterwards has nothing to do.

      ```yaml
      dashboard:
        url: https://deck.example.test
      ```

   4. Install the agents' hooks:

      ```sh
      factorydeck hooks install
      ```

   Sessions are then sent as your agent works. [The CLI](docs/product/cli.md) describes its commands. The instance's `CLI connections` page shows the same steps with its own address.

4. Adjust how sessions get their roles and issues, if your workflow differs from factorydeck-skills: a manager edits each project's role rules and work item rules on its settings page (`Projects`, then the project). They live in the database, with no configuration file to keep in sync ([Roles and work items](docs/product/roles-and-work-items.md)).

> [!NOTE]
> FactoryDeck is in early development. There is no release yet. Want to look around first? `pnpm demo` serves synthetic data.

## Contributing

Development setup, checks and conventions are in [CONTRIBUTING.md](CONTRIBUTING.md). What each page shows and what each figure means is in the [product documentation](docs/product/README.md).

## License

[MIT](LICENSE)
