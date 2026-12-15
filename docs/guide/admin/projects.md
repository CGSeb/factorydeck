# Projects

A manager adds each project by its git remote, gives FactoryDeck access to its git host, and sets it up on its settings page. Every session in a clone of that remote belongs to the project. Only managers see this page.

## What you see

- The header reads `<n> projects`, followed by `· <m> remotes not added` when some are waiting, with an `Add project` button.
- The table lists every project by name, with `Name` (a link to its settings), `Remote`, `Git host`, `Slug`, `Added` and a `Remove` button.
- `Default tokens`: one token for `github.com` and one for `gitlab.com`, for every project without its own.
- `GitHub App`: the instance's own GitHub App, when you create one.
- `Remotes not added yet`: the remotes your team has sessions of but no project for, so no work goes unseen.

## What you can do

### Add a project

1. Click `Add project`, or `Add` on a line of `Remotes not added yet`.
2. Paste the `Git remote`: `git@github.com:owner/repo.git`, `ssh://…` and `https://…` forms all work. Two spellings of the same remote are the same project.
3. Leave `Name` empty to use the repository name, or type one, then click `Add project`.

FactoryDeck does not check that the remote exists. The slug, used in addresses, never changes.

### Give FactoryDeck access to the git host

The server reads each project's issues and pull requests with a git host token, and writes with it for answers, merges and change requests sent from the dashboard, and to remove flow labels from merged issues. A project uses, in this order:

1. its own token, set in its settings (`Integrations` tab);
2. on `github.com`, the GitHub App, when the app is installed on that repository;
3. on `github.com` or `gitlab.com`, the default token of that host;
4. otherwise none: a manager sees `No git host token for <project>` in the banner, and the project's data stops updating.

A project on another host (GitHub Enterprise Server, a self-hosted GitLab) needs its own token: choose `GitHub` or `GitLab` when you save it.

| Git host | Token                                                                                                                                                          |
| -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GitHub   | A fine-grained token with Contents, Issues and Pull requests read and write, and Metadata read, with access to the repository; or a classic token with `repo`. |
| GitLab   | A token with the `api` scope.                                                                                                                                  |

With read rights only, answers, merges and label cleanup are refused. The `Create a token on …` link under each `Token` field opens the host's form with these rights filled in. A default token of `github.com` is a classic token: a fine-grained one covers only one owner.

`Save token` checks the token first: a project token must read the repository and its `docs/agents/factory.yml` on the default branch; a default token must read its own account. A refused token shows why (`Bad token`, `No docs/agents/factory.yml on main`…); a read-only token is saved with a warning. Tokens are stored encrypted with the instance's secret key, `FACTORYDECK_SECRET_KEY`, and never shown again; without that key you cannot save one. `Remove token` makes the project fall back on the app or the default token.

### Use a GitHub App instead of a token

1. In `GitHub App`, type the GitHub organization that will own the app, or leave it empty for your own account, and click `Create GitHub App`.
2. Confirm on GitHub. You come back to `GitHub App created.`
3. Click `Install on GitHub` and choose the accounts and repositories it may use.

FactoryDeck then works on those repositories as the app's bot. `Forget app` sends its projects back to the default token; delete the app on GitHub too.

### Set up a project

The settings page has five tabs (a dot marks unsaved changes; a `1` badge on `Integrations`, no git host token at all):

- `General`: the name and the git remote.
- `Rules`: your own role and work item rules, tried before the built-in ones.
- `Integrations`: the git host token and the [issue tracker](trackers.md).
- `Automation`: see below.
- `Notifications`: the [webhooks](notifications.md).

**Changing the remote** keeps the slug, rules and settings. Sessions of the new remote join the project at once; those of the old one go back to `Remotes not added yet`. A remote on another host forgets the token. Queued jobs are cancelled and running ones stopped.

### Automate builds and fixes

In `Automation`:

- `Build ready features automatically` and `Fix ready bugs automatically` queue a job for each ready issue without anyone clicking.
- `Only this milestone` limits automatic builds to one milestone; bugs are fixed whatever their milestone.
- `Priority labels`: ready issues with these labels are queued first, highest first.
- `Jobs at once`: how many automatic jobs of the project run or wait at once (default: `build.parallel_workers` of its `factory.yml`, else 3).
- `Runner labels`: jobs only run on runners that have all these labels.
- `Model` and `Effort`: the agent's model and reasoning effort for the project's jobs.

When no online runner can take the project's jobs, the tab says so: they wait in the queue. A change applies to new jobs only.

### Remove a project

`Remove` deletes the project with its sessions and every figure from them, its issues, pull requests, jobs and webhooks. If someone works in the repository again, its remote comes back under `Remotes not added yet`, with only the new sessions.

## How to read the figures

| Figure                         | What it means                                                                                                                                    |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `Git host`                     | The host and where the project's token comes from: `token` (its own), `default token`, `GitHub App` or `no token`; `—` when the host is unknown. |
| `used by <n> projects`         | In `Default tokens`: the projects that use this default token now.                                                                               |
| `<n> sessions` (settings)      | Every session stored for the project, whatever the period.                                                                                       |
| `Sessions` (remotes not added) | Main sessions of that remote; `No remote` counts sessions in folders without one.                                                                |

## See also

- [Issue trackers](trackers.md)
- [Notifications](notifications.md)
- [Team and accounts](team-and-accounts.md)
- [Install and host FactoryDeck](../install.md)
- [Runners](../pages/runners.md)
- [Jobs](../pages/jobs.md)
