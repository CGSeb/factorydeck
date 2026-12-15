# Issue trackers

When a project's tickets live in Linear or Jira Cloud rather than in its git host's issues, a manager adds a connection to that tracker once for the whole instance, then picks it as the project's issue tracker. Only managers see the `Issue trackers` page.

## What you see

- The header reads `<n> connections`, with an `Add a connection` button.
- The table has one row per connection: `Name`, `Kind` (`Linear` or `Jira`), `Site` (the Linear workspace or the Jira site), `Default team or project` (`ENG`, `ABC`) and `Key` (when the key was set and by whom). Keys and tokens are never shown.
- `Edit` and `Remove` on each row.
- Without `FACTORYDECK_SECRET_KEY` on the server, a line says so and you cannot add a connection.

## What you can do

### Add a Linear connection

1. Click `Add a connection` and keep `Linear`.
2. Create a personal Linear API key with Read and Write access (the link in the dialog opens Linear's `Settings › Security & access`).
3. Type a `Name`, the `Default team` key (such as `ENG`) and the `API key`, then click `Save`.

FactoryDeck checks the key with Linear and records its workspace. A key of another workspace is refused later: add another connection for another workspace.

### Add a Jira connection

Only Jira Cloud sites work: not Jira Data Center, custom domains or scoped tokens.

1. Click `Add a connection` and choose `Jira`.
2. Create a classic API token at id.atlassian.com › Security › API tokens (`Create API token`, not `Create API token with scopes`), signed in as the account FactoryDeck will act as.
3. Type a `Name`, the `Site` (`acme.atlassian.net`), the account's `Email`, the `Default project` key (such as `ABC`) and the `API token`, then click `Save`.

FactoryDeck checks that the account can read that project. Keys and tokens are stored encrypted with the instance's secret key.

### Edit or remove a connection

- `Edit` changes the name, the default team or project, the email (Jira) and the key; leave the key empty to keep it. The kind and the site never change.
- The default team cannot change while a project uses it without naming its own team.
- `Remove` is refused while a project uses the connection: switch those projects first.

## Set a project's tracker

A project reads its tickets from its git host until you choose otherwise. FactoryDeck must have collected the project once, and the project's `docs/agents/factory.yml` must say the same thing as your choice.

1. Open the project's settings, tab `Integrations`, section `Issue tracker`. It shows the current tracker and what `factory.yml` says (`Team`, `Label`, and the status of each flow state: `Ready → Todo`, `Working → In Progress`…).
2. Click `Use a tracker connection` (or `Edit`).
3. Choose the `Connection`, then the `Team` (`Jira project` for Jira), and a `Label` to narrow the tickets, or `Any`. Linear also offers a `Linear project` filter. For Linear you may give the project its `Own API key` instead of the connection's.
4. Each flow state shows `In ENG` or `Missing in ENG`. `Save` stays disabled while a status is missing or the form disagrees with `tracker.kind`, `tracker.team`, `tracker.project` or `tracker.label` of `factory.yml`: add the statuses to the tracker, or change `factory.yml`.
5. Click `Save` and confirm `Save and read again`.

A change of tracker removes the issues collected from the old tracker and reads the tickets again from the new one. It is refused while the project has queued or running jobs. `Use the git host` switches back.

## What changes for the team

- Tickets show on every page as issues do, with their key (`ENG-123`, `ABC-45`) as reference, their mapped status as flow state, their blockers, and their cycle (Linear) or fix version (Jira) as milestone.
- A pull request closes the tickets it names in its branch (`feat/ENG-123-export`) or after a closing keyword in its description (`Closes ENG-123`).
- After the merge, FactoryDeck moves each closed ticket to the done status (`tracker.done` of `factory.yml`, else the team's first completed status or a status of Jira's Done category). When a Jira workflow offers no transition to it, the `Issue tracker` section names those tickets so you can fix the workflow.
- Answering a spec question from the dashboard posts a comment on the ticket and moves it to the ready status.
- The project's jobs only go to runners that have a Linear API key or a Jira token (see [Runners](../pages/runners.md)).

## See also

- [Projects](projects.md)
- [Features](../pages/features.md)
- [Runners](../pages/runners.md)
- [Install and host FactoryDeck](../install.md)
