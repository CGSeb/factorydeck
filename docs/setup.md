# Setting up FactoryDeck

Once [an instance runs](deploy.md) (or [from source](getting-started.md)), four steps take a team from an empty instance to sessions, issues and jobs on the dashboard: the manager sets the instance up, each project names it, each developer connects their machine, and, if you want jobs built from the site, a runner joins.

## 1. Set it up, as a manager

1. Create the first account with the setup code the server writes to its log ([Accounts](product/accounts.md#the-first-manager)).
2. Add each project by its git remote on the `Projects` page. Its sessions show once its project is added.
3. On each project's settings page, set a [git host token](product/projects.md#git-host-token) that can read the repository. Without it, no issue or pull request is collected. From source, first set `FACTORYDECK_SECRET_KEY`, the key that encrypts the tokens ([Configuration](getting-started.md#configuration)).
4. Invite your team from the `Team` page.

What factorydeck-skills writes (its agent descriptions, its `Work item:` line, `#<n>` and your tracker team's keys) is recognised by built-in rules, on every project. If your project has its own agents or conventions, add role rules and work item rules on its settings page: they are tried before the built-in ones ([Roles and work items](product/roles-and-work-items.md)).

## 2. Prepare each project

1. Install the factory: follow the [factorydeck-skills install steps](https://github.com/CGSeb/factorydeck-skills#install), then run `/setup-factory`.
2. Name your instance in `docs/agents/factory.yml`, with its address in place of `https://deck.example.test`. Only the projects that have this block are sent. The file is committed in the repository: one person adds the block with `/setup-factory` (dashboard option) and commits it; whoever clones the project afterwards has nothing to do.

   ```yaml
   dashboard:
     url: https://deck.example.test
   ```

## 3. Connect each developer's machine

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

Sessions are then sent as your agent works, including the earlier ones still on the machine. `factorydeck schedule install` also sends them every 10 minutes. [The CLI](product/cli.md) describes every command, and the instance's `CLI connections` page shows the install steps with its own address.

## 4. Run a runner (optional)

A runner takes the jobs you queue on the instance and builds each issue with a coding agent, on its own machine. Run it in a container from the official image, `ghcr.io/cgseb/factorydeck-runner`, with Docker Compose: [Running a runner in Docker](runner.md) gives every command: copy two files, fill in the tokens, `docker compose up -d`.

> [!NOTE]
> **Coming from 1.0?** The server no longer reads session logs: each machine sends them with the CLI. `factorydeck.yml` is no longer read: the rules for factorydeck-skills are built in, and a project's own role and work item rules are added on its settings page. Projects are added by their git remote, and each needs its own git host token.
