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
  <a href="docs/getting-started.md">Run from source</a> ·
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
- **See where it stalls**: where a person had to step in, and why: a spec question, a score below the threshold, failed gates, or auto-merge turned off.
- **Find the frictions**: tool errors (permission denials, failed commands, hook blocks…) and blocked stops, by role, tool, command and issue.
- **Measure the progress**: the share of issues merged without a person, right the first time, review rounds, and what each step costs.

Each turn of the loop should leave fewer issues waiting for a person and fewer frictions per run. FactoryDeck tells you whether it did.

FactoryDeck is one dashboard for the whole team, on an instance you host. [The CLI](docs/product/cli.md) on each developer's machine reads their Claude Code and Codex sessions and sends them to it, and the instance reads issues and pull or merge requests from GitHub or GitLab, or the issues as Linear or Jira tickets. Only the projects where the factory is installed, and that name your instance, are sent. The session logs stay on the machine: what is sent is their figures, labels and [friction details](docs/how-it-works.md#what-is-stored), which hold the failing commands and their output, with known secret formats masked.

## What you get

|                         |                                                                                                                                          |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| 📈 **Stats**            | Autonomy, quality, flow and tokens over time: merged without a person, why a person stepped in, right the first time.                    |
| 🗂️ **Overview**         | The factory at a glance: the issues by stage with the chosen stage's list, your move on the issues waiting for a person, and its health. |
| 🧭 **Issue story**      | How one issue got merged: each agent thread, each review score, and where the factory stopped for a person.                              |
| ⚠️ **Frictions**        | Tool errors and blocked stops, with their occurrences and a report you can hand to an agent to fix them.                                 |
| 🧩 **Features**         | Every feature with its sessions, review rounds, score and tokens split by role; bugs have their own page.                                |
| 🐞 **Bugs**             | Open, in progress and fixed bugs, and whether each fix's test failed on the main branch first.                                           |
| ⚙️ **Jobs and runners** | Queue a build or a fix from the site, follow each job, and see the jobs each runner is running.                                          |
| 🔗 **Issue trackers**   | Issues on Linear or Jira, code on GitHub or GitLab.                                                                                      |
| 🧵 **Sessions**         | Every session and sub-agent, with its model, its tokens and the issue it worked on.                                                      |
| ⚡ **Skills, roles**    | Which skills your factory launches and how often, and where the tokens go by skill and role.                                             |
| 👥 **Team**             | Manager and developer accounts, invitation links, and the machines connected to the instance.                                            |

Token amounts show their estimated cost at API list prices on hover.

<table>
  <tr>
    <td width="50%">
      <a href="docs/assets/screenshots/overview-light.png">
        <picture>
          <source media="(prefers-color-scheme: dark)" srcset="docs/assets/screenshots/overview-dark.png" />
          <img src="docs/assets/screenshots/overview-light.png" alt="Overview page: the issues by stage with the Ready list, Your move with the issues waiting for a person, and Health with the share of issues merged without a person and right the first time" />
        </picture>
      </a>
      <p align="center"><b>Overview</b>: the factory at a glance</p>
    </td>
    <td width="50%">
      <a href="docs/assets/screenshots/stats-light.png">
        <picture>
          <source media="(prefers-color-scheme: dark)" srcset="docs/assets/screenshots/stats-dark.png" />
          <img src="docs/assets/screenshots/stats-light.png" alt="Stats page: how the merges of the last 30 days happened, the autonomy and quality figures with their trend, and why a person stepped in" />
        </picture>
      </a>
      <p align="center"><b>Stats</b>: is it getting more autonomous?</p>
    </td>
  </tr>
  <tr>
    <td width="50%">
      <a href="docs/assets/screenshots/issue-light.png">
        <picture>
          <source media="(prefers-color-scheme: dark)" srcset="docs/assets/screenshots/issue-dark.png" />
          <img src="docs/assets/screenshots/issue-light.png" alt="Page of bug 41: its stages, how it got merged, from the bug check to the debugger, the reviewer, the shipper and a merge score of 88, with its root cause and tokens split by role" />
        </picture>
      </a>
      <p align="center"><b>Issue story</b>: how it got merged</p>
    </td>
    <td width="50%">
      <a href="docs/assets/screenshots/frictions-light.png">
        <picture>
          <source media="(prefers-color-scheme: dark)" srcset="docs/assets/screenshots/frictions-dark.png" />
          <img src="docs/assets/screenshots/frictions-light.png" alt="Frictions page: the frictions by kind and role, frictions per 100 API calls by day, and by category" />
        </picture>
      </a>
      <p align="center"><b>Frictions</b>: what slows your agents down</p>
    </td>
  </tr>
  <tr>
    <td width="50%">
      <a href="docs/assets/screenshots/features-light.png">
        <picture>
          <source media="(prefers-color-scheme: dark)" srcset="docs/assets/screenshots/features-dark.png" />
          <img src="docs/assets/screenshots/features-light.png" alt="Features page: the features by stage with their tokens, and one table per stage with each feature’s tokens split by role, review rounds, serenity score and job" />
        </picture>
      </a>
      <p align="center"><b>Features</b>: every feature, its rounds and its tokens</p>
    </td>
    <td width="50%">
      <a href="docs/assets/screenshots/bugs-light.png">
        <picture>
          <source media="(prefers-color-scheme: dark)" srcset="docs/assets/screenshots/bugs-dark.png" />
          <img src="docs/assets/screenshots/bugs-light.png" alt="Bugs page: open, fixing and fixed bugs, one table each, with their stage, age, whether the fix was reproduced on the main branch, serenity score and job" />
        </picture>
      </a>
      <p align="center"><b>Bugs</b>: what is still broken</p>
    </td>
  </tr>
</table>

<sub>Screenshots show the synthetic data of <code>pnpm demo</code>. Click one to see it full size.</sub>

## Get started

Want to look around first? In a [source checkout](docs/getting-started.md#install), `pnpm build && pnpm demo` serves synthetic data on `http://127.0.0.1:4318` and prints the email and password to sign in with.

### 1. Run an instance

- **For a team**: run the Docker image with Docker Compose, behind your HTTPS reverse proxy, by following the [hosting guide](docs/deploy.md).
- **From source** (Node 24.5+, pnpm and Docker): follow [Getting started](docs/getting-started.md).

The server brings its database schema up to date at each start, so upgrading is updating it and restarting it.

### 2. Set it up, as a manager

1. Create the first account with the setup code the server writes to its log ([Accounts](docs/product/accounts.md#the-first-manager)).
2. Add each project by its git remote on the `Projects` page. Its sessions show once its project is added.
3. On each project's settings page, set a [git host token](docs/product/projects.md#git-host-token) that can read the repository. Without it, no issue or pull request is collected. From source, first set `FACTORYDECK_SECRET_KEY`, the key that encrypts the tokens ([Configuration](docs/getting-started.md#configuration)).
4. Invite your team from the `Team` page.

What factorydeck-skills writes (its agent descriptions, its `Work item:` line, `#<n>` and your tracker team's keys) is recognised by built-in rules, on every project. If your project has its own agents or conventions, add role rules and work item rules on its settings page: they are tried before the built-in ones ([Roles and work items](docs/product/roles-and-work-items.md)).

### 3. Prepare each project

1. Install the factory: follow the [factorydeck-skills install steps](https://github.com/CGSeb/factorydeck-skills#install), then run `/setup-factory`.
2. Name your instance in `docs/agents/factory.yml`, with its address in place of `https://deck.example.test`. Only the projects that have this block are sent. The file is committed in the repository: one person adds the block with `/setup-factory` (dashboard option) and commits it; whoever clones the project afterwards has nothing to do.

   ```yaml
   dashboard:
     url: https://deck.example.test
   ```

### 4. Connect each developer's machine

1. Install the CLI (Node 22 or later):

   ```sh
   npm install -g factorydeck
   ```

2. Log in to the instance, then approve the login in the browser page it opens:

   ```sh
   factorydeck login https://deck.example.test
   ```

3. Install the agents' hooks:

   ```sh
   factorydeck hooks install
   ```

Sessions are then sent as your agent works, including the earlier ones still on the machine. `factorydeck schedule install` also sends them every 10 minutes. [The CLI](docs/product/cli.md) describes every command, and the instance's `CLI connections` page shows the install steps with its own address.

### 5. Run a runner (optional)

A runner takes the jobs you queue on the instance and builds each issue with a coding agent, on its own machine. Run it in a container from the official image, `ghcr.io/cgseb/factorydeck-runner`, with Docker Compose: [Running a runner in Docker](docs/runner.md) gives every command: copy two files, fill in the tokens, `docker compose up -d`.

> [!NOTE]
> **Coming from 1.0?** The server no longer reads session logs: each machine sends them with the CLI. `factorydeck.yml` is no longer read: the rules for factorydeck-skills are built in, and a project's own role and work item rules are added on its settings page. Projects are added by their git remote, and each needs its own git host token.

## Contributing

Development setup, checks and conventions are in [CONTRIBUTING.md](CONTRIBUTING.md). With Docker only, `docker compose up -d` runs the dev server and every development command: see [In Docker](CONTRIBUTING.md#in-docker). What each page shows and what each figure means is in the [product documentation](docs/product/README.md).

## License

[MIT](LICENSE)
