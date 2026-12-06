# Projects

A manager adds each project of the team by its git remote, so FactoryDeck knows which repositories it follows. Every session whose root has that remote belongs to the project, whatever folder it was cloned in ([Data](data.md#project-of-a-session)), and the project select lists the projects of this page under their names. A manager changes a project's name or remote on its [settings page](#project-settings), and can [remove a project](#removing-a-project) and its data.

## The Projects page

A manager sees a `Projects` link in the sidebar, right after `Team`; it opens `/projects`. It shows and hides with `Team`, from the same read of the account (see [The Team page](accounts.md#the-team-page)). A dev sees no such link, and `/projects` shows them `Only managers can manage projects.`

- **Header**: `Projects`, with the summary `<n> projects` (`1 project`), followed by ` · <m> remotes not added` (`1 remote not added`) when [Remotes not added yet](#remotes-not-added-yet) lists at least one remote; the `No remote` line is not counted. The page has no period pills; the project select stays in the sidebar and changes nothing here.
- **Table**: the columns `Name`, `Remote`, `Git host`, `Slug` and `Added`. Every project is listed, with no paging, sorted by name without letter case. Each name is a link to the project's [settings page](#project-settings). A last column holds a `Remove` button on each row (its accessible name is `Remove <name>`), separate from the link, which opens the [removal dialog](#removing-a-project). The remote shows in its normalised form (`github.com/owner/repo`). `Git host` reads the project's [git host](#git-host-of-a-project) and whether a [token](#git-host-token) is set, in one cell: `GitHub · token`, `GitLab · no token`, or `—` alone when the git host is unknown. `Added` is the date the project was added (`3 Feb 2026`), with the exact date and time in a tooltip. Long names and remotes wrap; a table wider than the page scrolls inside its box.
- **No project**: in place of the table, `No project yet. Add the first one with its git remote.`
- **Remotes not added yet**: a section under the projects, described [below](#remotes-not-added-yet).
- **Add project**: a button in the header, shown once the list has loaded (not while it loads, on the refusal or while the database is unreachable), opens the [add dialog](#adding-a-project).

The page loads like the others: the header keeps the place of its summary while the list loads, under it `Loading…`, and it reloads every `refreshSeconds`.

| Answer of `GET /api/admin/projects`        | The page shows                                                                          |
| ------------------------------------------ | --------------------------------------------------------------------------------------- |
| `200`                                      | The table, or the line for no project.                                                  |
| `403`                                      | `Only managers can manage projects.` in place of the table, the header with no summary. |
| `503`                                      | `Database unreachable. Try again in a moment.`                                          |
| `401`, a network error or any other answer | The last data (or `Loading…`), and it tries again every 10 s.                           |

## Remotes not added yet

Under the projects, the section `Remotes not added yet` lists the remotes the team has sessions of but no project for, so that no work goes unseen. It shows once the list has loaded, keeps its last data while the page reloads, and is hidden when it has no line.

- **Remote of a session**: the recorded remote of its root, else the remote a CLI sent with it ([Project of a session](data.md#project-of-a-session)): the main log's, or a sub-agent's while the main log has none; a CLI remote that is not a git remote counts as none. Main sessions only are counted, whatever the period. Sessions deleted with a [removed project](#removing-a-project) never count, so a removed project's remote comes back only with later sessions.
- **A line per remote**: the columns `Remote`, `Sessions`, `First session`, `Last session`, then an `Add` button. `Sessions` reads `<n> sessions` (`1 session`). `First session` and `Last session` are the earliest and latest session times of the remote, in the relative form of `Last sign-in` of the Team page (`20 min ago`, `3 d ago`), with the exact date and time in a tooltip, and `—` when no session has a time. Lines are sorted by last session, most recent first (a remote with no time last), then by remote. Every remote is listed, with no paging.
- **No remote**: the sessions with no remote show as one last line `No remote <k> folders` (`1 folder`), with their sessions, empty time columns and no `Add` button. The folders are the distinct roots; sessions with no root (`unassigned`, which includes those a CLI sent) count in the sessions, not in the folders.
- **Add**: opens the [add dialog](#adding-a-project) with `Git remote` filled with `https://<remote>` (which normalises back to the same remote) and `Name` empty, so the name defaults to the repository's last path segment in lower case. Once the API answers `201`, the line of the new project's remote goes at once and its sessions belong to the project; a remote edited in the dialog keeps its line until it has a project. Ignoring a remote without adding it is not possible.

## Adding a project

`Add project` opens a dialog with two fields: `Git remote` (placeholder `git@github.com:owner/repo.git`) and `Name`, then `Cancel` and `Add project`. The focus starts in `Git remote`; `Escape`, `Cancel` or a click outside closes the dialog without adding anything. While the request runs, the button reads `Adding…` and is disabled.

Once the API answers `201`, the dialog closes and the project shows in the table at once, in its place by name, and the summary counts it; the app also reads the [welcome screen](navigation.md#welcome-screen)'s state again at once. A refusal keeps the dialog open: the message shows under its field (`Git remote` for a remote that does not parse or is already added, `Name` for a name refused) and the focus moves to that field. Any other failure shows its message under the fields: `Database unreachable. Try again in a moment.` on a `503`, the API's message when it gives one, `Could not reach the server` otherwise.

### Remotes

A remote is accepted in these forms, with or without a trailing `.git` or `/`, after trimming its spaces, up to 500 characters:

- `git@<host>:<path>`
- `ssh://[user@]<host>[:port]/<path>`
- `https://<host>/<path>` or `http://<host>/<path>`

Its normalised form is `<host>/<path>`: the host in lower case without user or port, the path in lower case without `.git` nor trailing `/`, with at least two segments (`owner/repo`, or `group/subgroup/repo` on GitLab). Two remotes with the same normalised form are the same project: `https://GitHub.com/Owner/Repo.git` after `git@github.com:owner/repo.git` is refused as already added. A local path, a `file://` URL, a `~` path, a path with an empty, `.` or `..` segment, a query or a fragment are refused as `Not a git remote`. FactoryDeck does not check that the remote exists on its host.

### Name and slug

- **Name**: trimmed, 1 to 80 characters, counted in UTF-16 code units (an emoji counts as two). Left empty, it is the repository's last path segment as written (`FactoryDeck` for `git@github.com:owner/FactoryDeck.git`), cut to 80 characters. Two projects may share a name.
- **Slug**: made once, when the project is added, from the path's last segment: lower case, every run of characters outside `a-z0-9` turned into one `-`, trimmed of `-`, at most 40 characters (`My.Repo` gives `my-repo`); a segment with no letter or digit gives `project`. When the slug is taken, `-2`, `-3`… is added (`my-repo-2`), and the slug is first cut so that it stays at most 40 characters with its suffix (a 40-character `aaa…a` becomes 38 `a` then `-2`), dropping a `-` left at the cut. It never changes afterwards.

## Project settings

Each project has a settings page, `/projects/<slug>`, opened from its name in the table, for managers only like `/projects`: a dev sees `Only managers can manage projects.` The sidebar's `Projects` link stays current there. The page reads `GET /api/admin/projects` and finds its slug there, exact and case-sensitive.

- **Header**: a back link `← Projects` above the title, the project's name as the title, and the summary `<remote> · <sessions> sessions` (`1 session`): the normalised remote and the number of sessions stored for the project, whatever the period. While the list loads, the title is the slug of the address and the header keeps the place of its summary.
- **General**: the first section of the page. It holds `Name` and `Git remote`, filled with the project's name and normalised remote, and a `Save` button.
- **Role rules**: the project's [role rules](roles-and-work-items.md#role-rules-section), after `General`, saved with their own `Save rules` button.
- **Work item rules**: the project's [work item rules](roles-and-work-items.md#work-item-rules-section), after `Role rules`, saved with their own `Save rules` button.
- **Git host**: after `Work item rules`, the project's [git host token](#the-git-host-section), saved with its own `Save token` button.
- **Automation**: after `Git host`, whether ready features and ready bugs are [built on their own](#the-automation-section), saved with its own `Save automation` button.
- **Unknown slug**: `No project <slug>.` under the header, whose back link leads to `/projects`.

`Save` is disabled while no field differs from the project. While the request runs, it reads `Saving…` and is disabled; the fields stay enabled. Once saved, the header and the fields show the project as the API answered it (the remote in its normalised form), and `Saved` shows beside the button for 3 seconds, or until the next edit. A refusal keeps the edits: its message shows under its field (`Git remote` for a remote that does not parse or belongs to another project, `Name` for a name refused) and the focus moves to that field. If the project was removed meanwhile, `<name> is no longer in FactoryDeck.` shows under `Save`, keeping the edits. A `503` shows `Database unreachable. Try again in a moment.` under the fields; any other failure shows the API's message there, or `Could not reach the server`.

The page reloads the list every `refreshSeconds`: the header follows it, a field with unsaved edits keeps them, and a field without edits shows the new value. When two managers save at once, the last save wins.

### What changing the remote does

The slug never changes. Sessions are linked to a project by their remote when they are read ([Data](data.md#project-of-a-session)), so no stored session changes: once the remote is saved, the sessions of the new remote belong to the project, and those of the old one leave it at once and wait under remotes not added yet. Git host data and friction reports follow the remote, so they stay with the old remote, whose [git host collection](data.md#git-host) stops. Rules stay with the project. A new remote on another host (the part before the first `/` of the normalised remote) forgets the project's [git host token](#git-host-token) and its chosen git host; on the same host they stay. In the same save, the project's queued [jobs](runners.md#what-a-change-of-remote-does) are cancelled and its running ones are asked to stop, with `The project's remote changed`.

### The Git host section

The section `Git host` sets, checks and removes the project's [git host token](#git-host-token). It reads `secretKey`, `gitHost`, `tokenSet`, `tokenSetAt` and `tokenSetBy` from `GET /api/admin/projects`.

- **Host**: `GitHub` or `GitLab`, read-only for a remote on `github.com` or `gitlab.com` (by the host of the normalised remote, not by `gitHost`). For a remote on another host, a select with `GitHub` and `GitLab`, starting on the stored `gitHost`, or on an empty `Choose…` when it is unknown. The select is sent only with `Save token`: changing it with no token typed does nothing, and changing the host of a project that has a token means typing the token again.
- **Token state**: `Token set on <date> by <name>`, `Token set on <date>` once the account that set it is deleted, or `No token`. The date reads `3 Feb 2026`, with the time in a tooltip. A token that cannot be decrypted still reads `Token set on…` here; the [collection](data.md#git-host) reports it.
- **Token**: a password field, always empty when the page opens (`autocomplete="new-password"`). The token is never shown, even partly.
- **Buttons**: `Save token`, disabled while the trimmed field is empty, and `Remove token`, disabled with `No token`.

`Save token` sends [`PUT /api/admin/projects/<id>/git-host`](#admin-routes) with the trimmed token, and the select's value for a remote on another host. With the select on `Choose…`, nothing is sent: `Choose GitHub or GitLab` shows under the select, which takes the focus. While the check runs, `Save token` reads `Checking…`, both buttons are disabled, and the field and the select stay enabled. On success the field empties, the token state follows the answer, the list reloads, and `Token checked: <default branch> has docs/agents/factory.yml.` shows beside the buttons until the next edit or save. A refusal keeps the token: its message shows under its field (`Token` for a failed [check](#the-check), the select for `Choose GitHub or GitLab`) and the focus moves to that field. Other failures show under the buttons: `<name> is no longer in FactoryDeck.` on a `404`, `Database unreachable. Try again in a moment.` on the database's `503`, the API's message for the remote that changed during the check or the git host's CLI missing on the server, and `Could not reach the server` on a network error or a `401`. Saving the token leaves the edits of the other sections alone.

Without the secret key (`secretKey` is `false`, or `Save token` answers the `503` of the key), the section shows `Set FACTORYDECK_SECRET_KEY on the server to store tokens.` and `Save token` stays disabled; `Remove token` still works.

`Remove token` asks `Remove the git host token of <name>?`, `Its issues and pull requests stop updating.`, with `Cancel`, which has the focus, and `Remove token`, in the danger colour; `Escape`, `Cancel` or a click outside closes it. The dialog sends [`DELETE /api/admin/projects/<id>/git-host/token`](#admin-routes): the button reads `Removing…` and is disabled while it runs. On success the dialog closes, the section shows `No token`, the focus goes to `Token`, and the page reads the [warning banner](navigation.md#banners) again at once: the project's [last failure](data.md#collection) is gone and, without waiting for the next refresh, its no-token line shows, unless a [default token](#default-tokens) of its host is stored: the project then falls back on it at its next collection, and the dialog's `Its issues and pull requests stop updating.` does not hold for it. A failure stays in the dialog: `<name> is no longer in FactoryDeck.` on a `404`, `Database unreachable. Try again in a moment.` on a `503`, `Could not reach the server` otherwise.

The page's refresh never empties a typed token nor resets a changed select. A typed token or a changed select counts as an unsaved change: leaving the page then asks `Leave without saving the token?` (an in-app link, and the browser's own prompt on closing or reloading the tab), with `Stay` and `Leave`. The page asks once: when the [role rules](roles-and-work-items.md#role-rules-section) or the [work item rules](roles-and-work-items.md#work-item-rules-section) have unsaved changes too, it asks `Leave without saving the rules?` instead, and when the [automation](#the-automation-section) has unsaved changes, `Leave without saving the automation?`.

### The Automation section

The section `Automation` sets the project's [automation settings](#how-a-project-is-stored): whether the automatic dispatch queues ready features and ready bugs on its own, for which milestone, in which order of priority, how many jobs at once and on which runners. It reads `automation` and `milestones` from `GET /api/admin/projects`. In this order:

- a checkbox `Build ready features automatically` and a checkbox `Fix ready bugs automatically`, each with its label on its right;
- under the checkboxes, when the saved `Build ready features automatically` or `Fix ready bugs automatically` is on and `automation.waitingFor` is not `null`, the warning line `No online runner can take this project's jobs now: they wait in the queue.` (also when it is that no online runner reporting the agent is [allowed](runners.md#allowed-projects) the project, `waitingFor.project` being `true`). It follows the saved settings and the list refresh, not unsaved edits;
- a select `Only this milestone`, for features only: `Any milestone` (the default), then the project's `milestones` in their order, an open one as `<title>`, a closed one as `<title> · closed`. A saved title that is not among them shows right after `Any milestone` as `<title> (not found)`, for example after a change of remote. The select stays enabled while `Build ready features automatically` is off. Hint: `Bugs are fixed whatever their milestone.`;
- a text field `Priority labels`, git host labels separated by commas, highest priority first, showing the saved labels joined by `, `. A label may hold spaces. The field stays enabled while both checkboxes are off. Hint: `Highest priority first, separated by commas. Ready issues with one of these labels are queued first, the others after them by title.` It sets the [order of the automatic dispatch](jobs.md#the-automatic-dispatch);
- a text field `Jobs at once` (numeric keyboard), empty meaning the default. Hint: `Default: <n>, from build.parallel_workers` when the remote's factory settings give `parallelWorkers`, else `Default: 3`;
- a text field `Runner labels`, labels separated by commas or spaces, showing the saved labels joined by `, `. Hint: `Jobs of this project only run on runners that have all these labels.`;
- a `Save automation` button, with `Saved` beside it.

`Save automation` is disabled while nothing differs from the saved automation. It compares parsed values: `Priority labels` split on commas only, each piece trimmed, empty pieces dropped and a label equal to an earlier one without letter case dropped, compared in order and with letter case (so a reordered or re-cased priority list is a change); `Runner labels` split on commas and whitespace, empty pieces dropped, lower-cased, kept once and sorted, and `Jobs at once` as a number or empty, so a reordered or re-cased runner label list is no change. It sends [`PUT /api/admin/projects/<id>/automation`](#admin-routes) with the six settings, and `model` and `effort` as last saved (the section has no field for them): `Jobs at once` empty as `null`, a whole number as that number; anything else shows `Jobs at once must be a whole number from 1 to 32` under the field, which takes the focus, and sends nothing. `Runner labels` is sent as the list of its non-empty pieces as typed; the server normalises them. `Priority labels` is sent as the list it parsed.

While the request runs, the button reads `Saving…` and is disabled; the fields stay enabled. Once saved, the section shows the automation the API answered, and `Saved` shows beside the button for 3 seconds, or until the next edit. A refusal keeps the edits: a `400` shows its message under the control its `field` names (`autoBuild` and `autoFix` under their checkbox, `milestone`, `priorityLabels`, `maxRunning` and `runnerLabels` under their field), which takes the focus; a `404` shows `<name> is no longer in FactoryDeck.` under the button; a `503` shows `Database unreachable. Try again in a moment.` there; any other failure the API's message, or `Could not reach the server`.

The page's refresh shows the new values in a section without unsaved changes and keeps them in one with unsaved changes. Saving the automation leaves the edits of the other sections alone, and theirs leave it alone. When two managers save at once, the last save wins. Leaving the page with unsaved automation changes asks `Leave without saving the automation?`, `Your changes to the automation are lost.`, with `Stay` and `Leave` (an in-app link, and the browser's own prompt on closing or reloading the tab). The page asks once: the rules question when the role rules or the work item rules have unsaved changes too, else the automation question, else the token question.

Changing an automation setting cancels nothing: queued and running jobs keep their `runs_on`, `model` and `effort`. Automation can be turned on without a git host token; the dispatch then has no candidates, and the no-token banner says why.

## Removing a project

`Remove` opens a confirmation `Remove <name>?` that says `Its <n> sessions and every figure from them are deleted. A developer who works in this repository again makes it reappear under Remotes not added yet.` (`Its 1 session…`), or, for a project with no session, `It has no sessions.` then the same sentence on reappearing. `<n>` is every stored session of the project, whatever the period: the dialog shows the count of the list at once, and replaces it with the count of `GET /api/admin/projects` read again when it opens. The buttons are `Cancel`, which has the focus, and `Remove`, in the danger colour; `Escape`, `Cancel` or a click outside closes the dialog without removing anything.

- While the request runs, the button reads `Removing…` and is disabled.
- On success the dialog closes, the row goes and the summary follows, the project leaves the [project select](navigation.md#project-select) (which falls back to `All projects` if it was selected), and the sidebar reloads its data. Removing a project when no session of a project is left shows the [welcome screen](navigation.md#welcome-screen) on the dashboard pages.
- On a `404`, the dialog shows `<name> is no longer in FactoryDeck.`, and the row goes at the next refresh of the list. On any other failure it shows `Could not remove <name>. Try again.`; nothing is removed.

Removing frees the slug and the remote: adding the remote again makes a new project, with a new id and the slug made again from the remote, and with only the sessions that come after the removal. What is deleted and what stays is described in [Data](data.md#removing-a-project).

## Git host token

A manager can give each project a token of its git host, so the server reads the project's issues and pull or merge requests itself, without any developer's machine. The token is checked before it is stored, stored encrypted, and never shown again: the API only says whether a token is set, when and by whom.

### Git host of a project

The git host of a project is `github` for a remote on `github.com`, `gitlab` for one on `gitlab.com`, and otherwise the one a manager chose when saving a token (`github` for GitHub Enterprise Server, `gitlab` for a self-hosted GitLab). With none chosen, it is unknown (`null`). Only `https` hosts are supported; a private certificate authority comes from the server's `SSL_CERT_FILE`. A remote with a port or an SSH alias (`github.com-work`) is read by its host name alone, so the check fails with `Could not reach <host>`: set the real remote in the project's settings.

### The secret key

Tokens are encrypted with `FACTORYDECK_SECRET_KEY`, 32 random bytes in base64 set in the root `.env` (`openssl rand -base64 32`, see [Getting started](../getting-started.md#configuration)). The key is trimmed and must be standard base64 decoding to exactly 32 bytes. An empty value counts as unset. A missing or invalid key does not stop the server: saving a token answers `503` until it is set, and `GET /api/admin/projects` says `"secretKey": false`.

Each token is encrypted with AES-256-GCM and a random 12-byte IV, bound to its project's id, and stored as `v1:<iv>:<tag>:<ciphertext>` in base64url without padding: a ciphertext copied to another project does not decrypt. A key changed later makes stored tokens unreadable, and the collection then reports `Token cannot be decrypted: set it again`. Rotating the key is not supported.

### Rights the token needs

- GitHub: a classic token with `repo`, or a fine-grained token with read access to Metadata, Contents, Issues and Pull requests.
- GitLab: a token with `read_api`.

[Answering spec questions](features.md#spec-questions-and-answers) from the site also writes to the issues with the project's token: on GitHub, a fine-grained token then needs read and write access to Issues (a classic token with `repo` has it); on GitLab, the `api` scope. The check does not test that a token can write: a token that cannot answers `Token cannot write to this repository's issues` when someone answers.

After each successful collection, the server [removes the flow labels of merged issues](data.md#collection) with the same token: on GitHub, a fine-grained token then needs read and write access to Issues (a classic token with `repo` has it); on GitLab, the `api` scope. A read-only token is refused at each run, which changes nothing and is only logged on the server.

[Merging a pull request or asking for changes](features.md#merges-and-change-requests) from the site writes to pull requests and branches with the same token: on GitHub, a fine-grained token then also needs read and write access to Pull requests and Contents (a classic token with `repo` has them); on GitLab, the `api` scope. FactoryDeck never bypasses the repository's protection: branch protection, required reviews and required checks still apply, and a merge the git host refuses is reported, never forced. FactoryDeck is stricter still: every check of the pull request counts for `Checks have not passed`, required or not, and a GitLab pipeline waiting on a manual job blocks the merge too. The project's merge method (`repository.merge_method` of its factory.yml, `squash` when unset) is used: on GitLab, `squash` squashes, while `merge` and `rebase` use the GitLab project's own merge method; FactoryDeck never rebases a merge request.

### The check

Before storing a token, the server reads, with that token, the repository of the project's remote and its `docs/agents/factory.yml` on its default branch, the one the git host answers:

- GitHub: `gh api --hostname <host> repos/<owner>/<repo>` reads `default_branch`, then `gh api --hostname <host> "repos/<owner>/<repo>/contents/docs/agents/factory.yml?ref=<branch>"`.
- GitLab: `glab api --hostname <host> projects/<url-encoded path>`, then `glab api --hostname <host> "projects/<path>/repository/files/docs%2Fagents%2Ffactory.yml?ref=<branch>"`.

The file must exist and be a file. On GitHub, a remote whose path is not exactly `<owner>/<repo>` answers `Repository not found or not visible with this token` without calling `gh`. Each `gh` or `glab` call gets the token for that call only: `GH_TOKEN` and `GH_ENTERPRISE_TOKEN` (and `GH_HOST` for a host other than `github.com`), or `GITLAB_TOKEN` and `GITLAB_HOST`, plus `GH_PROMPT_DISABLED=1`. It gets only `PATH`, the proxy variables (`HTTP_PROXY`, `HTTPS_PROXY`, `NO_PROXY`, `ALL_PROXY`, also in lower case) and the certificate variables (`SSL_CERT_FILE`, `SSL_CERT_DIR`, `NODE_EXTRA_CA_CERTS`) from the server's environment, an empty temporary `GH_CONFIG_DIR` or `GLAB_CONFIG_DIR`, and an empty temporary working folder: it never uses a token or a login of the server's own environment. Each call has 30 seconds. Nothing is written to `.env` or to the server's environment, and the token is never logged or written in an error.

A failed check answers a fixed message, never the git host's output:

| The git host answers                                                                                                                                         | Message                                               |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------- |
| `401`                                                                                                                                                        | `Bad token`                                           |
| `403` or `429` (missing scope, SSO, rate limit)                                                                                                              | `Token cannot read this repository`                   |
| `404` on the repository                                                                                                                                      | `Repository not found or not visible with this token` |
| An empty GitLab project (no default branch)                                                                                                                  | `Repository is empty`                                 |
| `404` on the file, or a folder at its path                                                                                                                   | `No docs/agents/factory.yml on <branch>`              |
| A timeout, a DNS or connection failure, a `5xx`, any other HTTP status (`400`, `410`, `451`…), or a server that cannot make its temporary folder for the CLI | `Could not reach <host>`                              |

### Default tokens

A manager can also store one default token for `github.com` and one for `gitlab.com`, for the whole instance rather than one project. They belong to the instance, not to an account: deleting the manager who saved one keeps it. There is no screen for them yet, only the routes below.

A project's **effective token** is its own token when one is stored; otherwise, when its normalised remote is on `github.com` or `gitlab.com`, the default token of that host when one is stored; otherwise none. A project on any other host (GitHub Enterprise, a self-hosted GitLab) never uses a default token. Every reader of a project's token uses its effective token: the [collection](data.md#git-host), the automatic dispatch's skip of projects without a token, [answering spec questions](features.md#spec-questions-and-answers), [merges and change requests](features.md#merges-and-change-requests), and the no-token line of the [warning banner](navigation.md#banners). Each project reads it when its own collection or request starts: a default token saved or replaced during a collection run is used by the projects collected after the change. A project's own token always wins; saving, replacing or removing it, or changing the project's remote, changes nothing in the default tokens, and a project whose own token is removed uses the default token of its host from its next collection.

A default token needs, for every project that uses it, the [rights](#rights-the-token-needs) of a project's token on its host: [the check](#the-check) below only proves it is valid, and a project it cannot read fails its collection with the usual messages. A default token that cannot be decrypted makes the collection, answers, merges and change requests of the projects that use it say `Default token cannot be decrypted: set it again`. Runners keep using their own `GH_TOKEN` or `GITLAB_TOKEN`: nothing changes for jobs.

The table `default_git_host_token` holds at most one row per host: `host` (`github.com` or `gitlab.com`, the primary key), `token_ciphertext`, `set_at` and `set_by` (the account that saved it, emptied if that account is ever deleted), and `removals`, how many times its token was removed (0 by default, like a project's `token_removals`). A row whose `token_ciphertext` is empty has no token.

A default token is encrypted like a project's (see [The secret key](#the-secret-key)), bound to `default:<host>` instead of the project's id: a project's ciphertext copied into this table, or a default token's into a project, does not decrypt.

Before storing it, the server reads the token's own account, and no repository: `gh api --hostname github.com user`, or `glab api --hostname gitlab.com user`, with the environment and the 30 seconds of [the check](#the-check). It only proves the token is valid; whether it can read a given project is not checked. A failed check answers a fixed message: `Bad token` for a `401`, `Token cannot read its account` for a `403` or `429`, and `Could not reach <host>` for a timeout, a network failure, a `5xx`, any other status or an answer that is not an account.

The routes take the exact lower-case host in the path: `GitHub.com` or any other host answers `404` with `{ "error": "Not found" }`. They follow the shared checks of the [admin routes](#admin-routes).

`GET /api/admin/git-host-tokens` answers `200` with `{ "status": "ok", "refreshSeconds": <n>, "secretKey": <boolean>, "tokens": [<github.com>, <gitlab.com>] }`, always both hosts in that order, each `{ "host", "gitHost": "github" | "gitlab", "tokenSet", "tokenSetAt", "tokenSetBy": { "name" } | null, "projects": <n> }`. `tokenSetAt` (ISO 8601) and `tokenSetBy` are `null` without a token, and `tokenSetBy` is `null` once the account that saved it is deleted. `projects` counts the projects whose [effective token](#default-tokens) is that default token: those whose normalised remote is on that host and that have no token of their own, and `0` while no default token is stored for that host. The token, its ciphertext and its length are never returned. While the database is unreachable, it answers `503` with `{ "status": "unreachable", "refreshSeconds": <n> }`.

`PUT /api/admin/git-host-tokens/<host>` with `{ "token": "<token>" }` checks the trimmed token, then stores it encrypted, replacing the one stored before, and answers `200` with that host's entry, as in the list. Unknown fields (`gitHost` included) are ignored, and a body that is not a JSON object is read as empty. Saving clears no collection failure. When two managers save at once, the last save wins. Nothing is stored on a refusal; after the shared checks and `403`, in this order:

| Answer | When                                                                                                                                                    |
| ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `404`  | `{ "error": "Not found" }`: a host other than `github.com` and `gitlab.com`.                                                                            |
| `503`  | `{ "status": "unreachable", "refreshSeconds": <n> }`: the database is unreachable.                                                                      |
| `400`  | `{ "error": "Token is required", "field": "token" }` for a token missing, empty, blank or not text, or `At most 1000 characters` on `"token"`.          |
| `503`  | `{ "error": "No secret key: set FACTORYDECK_SECRET_KEY" }`: the key is missing or invalid.                                                              |
| `503`  | `{ "error": "gh not found on the server" }` (or `glab`): the git host's CLI is not installed on the server.                                             |
| `422`  | `{ "error": "<message>", "field": "token" }`: the check failed, with `Bad token`, `Token cannot read its account` or `Could not reach <host>` as above. |

`DELETE /api/admin/git-host-tokens/<host>` empties the token of that host, its `set_at` and `set_by` (adding the row when there is none), adds one to its `removals`, clears the last [collection failure](data.md#collection) of every project on that host without a token of its own, and answers `204`, also when no token was set. It works without the secret key. After the shared checks and `403`, it answers `404` with `{ "error": "Not found" }` for another host, then `503` while the database is unreachable.

## Admin routes

Every route under `/api/admin/` checks, in order: a session (`401`, or `503` while the database is unreachable), the role (`403` with `{ "error": "Managers only" }` for a dev, on any path under `/api/admin/`, unknown ones included), the body (`400`), then conflicts (`409`). A manager gets `404` with `{ "error": "Not found" }` on an unknown path. The role is read from the session's account at each request.

`GET /api/admin/projects` answers `200` with `{ "status": "ok", "refreshSeconds": <n>, "secretKey": <boolean>, "projects": [...], "defaultTokens": {...}, "pendingRemotes": [...], "noRemote": ... }`, in the order of the table. `secretKey` is `true` when [`FACTORYDECK_SECRET_KEY`](#the-secret-key) is set and valid. Each project has `id`, `name`, `slug`, `remote` (normalised), `createdAt` (ISO 8601), `sessions`, the number of sessions stored for the project (every session whose root has its remote, whatever the period), `gitHost` (`github`, `gitlab`, or `null` when [unknown](#git-host-of-a-project)), `tokenSet` (whether a token is stored), `tokenSetAt` (ISO 8601) and `tokenSetBy` (`{ "name": "<name>" }` of the manager who saved it, or `null` once that account is deleted); both are `null` without a token. `tokenSet`, `tokenSetAt` and `tokenSetBy` describe the project's own token only. `tokenSource` is `"project"` when its own token is stored, `"default"` when its [effective token](#default-tokens) is a default token, else `null`. The token, its ciphertext and its length are never returned. Each project also has `automation`, `{ "autoBuild", "autoFix", "milestone", "maxRunning", "runnerLabels", "priorityLabels", "model", "effort", "agent", "parallelWorkers", "waitingFor" }`: its eight [automation settings](#how-a-project-is-stored) (`milestone`, `maxRunning`, `model` and `effort` `null` by default, `runnerLabels` and `priorityLabels` `[]`; `effort` is `"low"`, `"medium"`, `"high"`, `"xhigh"`, `"max"` or `null`), `agent`, the agent the project's jobs get ([the project's agent](data.md#factory-settings), or `claude-code` when its remote is not collected), `parallelWorkers`, the `build.parallel_workers` of its remote's [factory settings](data.md#factory-settings) (`null` when not stored or never collected), and `waitingFor`, `null` when a single [online](runners.md#runners) runner reports the project's agent, is [allowed](runners.md#allowed-projects) the project and holds every label of its `runner_labels`, else `{ "agent", "labels", "project" }` as for [a queued job](runners.md#a-job). And `milestones`, `[{ "title", "state": "open" | "closed", "dueOn": "<YYYY-MM-DD>" | null }]`, the git host milestones of its own remote: open ones first by due date earliest first (none last), then closed ones by due date latest first (none last), ties by title compared numerically and without letter case; `[]` when none is collected. `pendingRemotes` holds the lines of [Remotes not added yet](#remotes-not-added-yet) in their order, each with `remote`, `sessions`, `firstAt` and `lastAt` (ISO 8601, or `null`), and is `[]` when there is none. `noRemote` is `{ "sessions": <n>, "folders": <k> }`, or `null` when every session has a remote. `defaultTokens` is `{ "github.com": <boolean>, "gitlab.com": <boolean> }`, whether each [default token](#default-tokens) is stored. `tokenSource` and `defaultTokens` follow the stored tokens, even one that cannot be decrypted or without the secret key, as `tokenSet` does. While the database is unreachable, it answers `503` with `{ "status": "unreachable", "refreshSeconds": <n> }`.

`POST /api/admin/projects` with `{ "remote": "<remote>", "name": "<name>" }` adds a project, with the [default role rules](roles-and-work-items.md#role-rules) and the [default work item rules](roles-and-work-items.md#work-item-rules) in the same transaction, and answers `201` with it, in the shape of one project of the list. `name` may be missing, `null` or empty. Unknown fields are ignored, and a body that is not a JSON object is read as empty.

| Answer | When                                                                                                                          |
| ------ | ----------------------------------------------------------------------------------------------------------------------------- |
| `400`  | `{ "error": "Not a git remote", "field": "remote" }`: `remote` missing, not text, or not a remote of the forms above.         |
| `400`  | `{ "error": "Name must be text", "field": "name" }`, or `{ "error": "Name must be at most 80 characters", "field": "name" }`. |
| `409`  | `{ "error": "This remote is already the project <name>" }`: a project has the same normalised remote.                         |
| `503`  | The database is unreachable; nothing is added.                                                                                |

`PATCH /api/admin/projects/<id>` with `{ "name"?: "<name>", "remote"?: "<remote>" }` changes a project and answers `200` with it, in the shape of one project of the list, `sessions` counted after the change. A missing field stays unchanged; unknown fields are ignored; `{}` or a body that is not a JSON object answers `200` with the project unchanged. A remote that normalises to the project's own remote is saved without a conflict. The checks of the remote being free and the change run under the same lock as adding a project.

| Answer | When                                                                                                                                                      |
| ------ | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `404`  | `{ "error": "Not found" }`: `<id>` is not a positive integer, or no project has it (also one removed meanwhile). Checked before the body.                 |
| `400`  | `{ "error": "Not a git remote", "field": "remote" }`: `remote` is `null`, not text, or not a remote of the forms above. Checked before the name.          |
| `400`  | `{ "error": "Name is required", "field": "name" }` for an empty or blank name, `Name must be text`, or `Name must be at most 80 characters`, on `"name"`. |
| `409`  | `{ "error": "This remote is already the project <name>" }`: another project has the same normalised remote. Nothing is changed.                           |
| `503`  | `{ "status": "unreachable", "refreshSeconds": <n> }`: the database is unreachable; nothing is changed.                                                    |

`PUT /api/admin/projects/<id>/automation` with `{ "autoBuild": <bool>, "autoFix": <bool>, "milestone": "<title>" | null, "maxRunning": <n> | null, "runnerLabels": ["<label>", …], "priorityLabels": ["<label>", …], "model": "<name>" | null, "effort": "<level>" | null }` replaces the project's eight [automation settings](#how-a-project-is-stored) and answers `200` with its `automation` object, as in the list, computed after the save. Every field is required. The milestone is stored trimmed with its letter case, and is not checked against the git host: `none` and `all` are ordinary titles, `null` means any milestone. The runner labels are stored trimmed, lower-cased, kept once and sorted by code unit. The priority labels are stored as parsed: each entry split on commas (an entry holding commas is split too), each piece trimmed, empty pieces dropped and a label equal to an earlier one without letter case dropped, keeping the first, in their order and letter case. The model is stored trimmed; a model equal, without letter case, to an alias of the project's agent is stored as that alias in lower case (`Opus` and `OPUS` are stored `opus`). The aliases of `claude-code` are `opus`, `sonnet` and `haiku`; other agents have none, so on a `codex` project `Opus` is stored `Opus`. The alias is decided with the project's agent at save time: a later change of agent leaves the stored model as it is. The model is not checked against any list of models: an unknown name fails the job in the agent. Unknown fields are ignored; a body that is not a JSON object is read as empty. Nothing is stored on a refusal; after the shared checks and `403`, in this order:

| Answer | When                                                                                                                                                                                                                                                                                                  |
| ------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `404`  | `{ "error": "Not found" }`: `<id>` is not a positive integer, or no project has it (also one removed meanwhile).                                                                                                                                                                                      |
| `400`  | `{ "error": "Must be true or false", "field": "autoBuild" }` (or `"autoFix"`): missing or not a boolean.                                                                                                                                                                                              |
| `400`  | `{ "error": "Milestone must be text of 1 to 200 characters", "field": "milestone" }`: missing, neither text nor `null`, or empty or longer than 200 characters (UTF-16 code units) after trimming.                                                                                                    |
| `400`  | `{ "error": "Jobs at once must be a whole number from 1 to 32", "field": "maxRunning" }`: missing, or neither `null` nor a whole number from 1 to 32.                                                                                                                                                 |
| `400`  | `{ "error": "Labels must be at most 20 names of letters, digits, ., _ or -", "field": "runnerLabels" }`: missing, not a list, more than 20 entries as sent, or an entry the [runner label](runners.md#runner-labels) rule refuses.                                                                    |
| `400`  | `{ "error": "Priority labels must be at most 10 labels of 1 to 50 characters", "field": "priorityLabels" }`: missing, not a list, an entry that is not text, or more than 10 labels or a label longer than 50 characters (UTF-16 code units) once parsed.                                             |
| `400`  | `{ "error": "Use a model name, like claude-opus-5-5.", "field": "model" }`: missing, neither text nor `null`, or, once trimmed, not 1 to 100 ASCII letters, digits, `.`, `-`, `_`, `:`, `/`, `[` and `]` starting with a letter or a digit (so a model never reads as a flag of the agent's command). |
| `400`  | `{ "error": "Effort must be low, medium, high, xhigh, max or null", "field": "effort" }`: missing, or anything but `null` and exactly `low`, `medium`, `high`, `xhigh` or `max` (`HIGH` is refused).                                                                                                  |
| `503`  | `{ "status": "unreachable", "refreshSeconds": <n> }`: the database is unreachable, for a body without a wrong field (a wrong field answers its `400` even then).                                                                                                                                      |

The `400`s are checked in the order of the fields, and only the first wrong one answers.

The role rules of a project have their own routes, `GET` and `PUT /api/admin/projects/<id>/rules/role`, and so do its work item rules, `GET` and `PUT /api/admin/projects/<id>/rules/work_item`: see [Roles and work items](roles-and-work-items.md#role-rules) and [its work item rules](roles-and-work-items.md#work-item-rules).

`DELETE /api/admin/projects/<id>` removes the project and every stored row of its remote ([Data](data.md#removing-a-project)) and answers `204` with no body. After the shared checks and `403`:

| Answer | When                                                                                                                                                                                 |
| ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `404`  | `{ "error": "Not found" }`: `<id>` is not a positive integer written without a leading zero, or no project has it.                                                                   |
| `503`  | `{ "status": "unreachable", "refreshSeconds": <n> }` while the database is unreachable, or `{ "error": "Busy, try again" }` after 30 s of waiting for the locks. Nothing is removed. |

`PUT /api/admin/projects/<id>/git-host` with `{ "gitHost"?: "github" | "gitlab", "token": "<token>" }` [checks](#the-check) the token, then stores it encrypted, replacing any token stored before, and answers `200` with `{ "gitHost": "github", "tokenSet": true, "tokenSetAt": "<ISO 8601>", "tokenSetBy": { "name": "<name>" }, "defaultBranch": "<branch>" }`. The token is trimmed. `gitHost` is required, on every `PUT`, for a remote on another host than `github.com` and `gitlab.com`, and refused for those two. The token is stored under the same lock as adding a project, only if the project's remote is still the one checked. When two managers save at once, the last save wins. Nothing is stored on a refusal; after the shared checks and `403`, in this order:

| Answer | When                                                                                                                                                                       |
| ------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `404`  | `{ "error": "Not found" }`: `<id>` is not a positive integer, or no project has it (also one removed during the check).                                                    |
| `503`  | `{ "status": "unreachable", "refreshSeconds": <n> }`: the database is unreachable.                                                                                         |
| `400`  | `{ "error": "Token is required", "field": "token" }` for a token missing, empty, blank or not text, or `At most 1000 characters` on `"token"`. Checked before `gitHost`.   |
| `400`  | `{ "error": "Choose GitHub or GitLab", "field": "gitHost" }` for another host, when `gitHost` is missing or not `github` or `gitlab`.                                      |
| `400`  | `{ "error": "GitHub.com is always GitHub", "field": "gitHost" }` (or `GitLab.com is always GitLab`) when `gitHost` is sent for a remote on `github.com` (or `gitlab.com`). |
| `503`  | `{ "error": "No secret key: set FACTORYDECK_SECRET_KEY" }`: the key is missing or invalid.                                                                                 |
| `503`  | `{ "error": "gh not found on the server" }` (or `glab`): the git host's CLI is not installed on the server.                                                                |
| `422`  | `{ "error": "<message>", "field": "token" }`: the [check](#the-check) failed.                                                                                              |
| `409`  | `{ "error": "The remote changed during the check: try again" }`: the project's remote changed while the token was being checked.                                           |

`DELETE /api/admin/projects/<id>/git-host/token` forgets the project's token, clears the project's last [collection failure](data.md#collection) and answers `204`, also when no token was set; the chosen `gitHost` stays. It works without the secret key. After the shared checks and `403`, it answers `404` with `{ "error": "Not found" }` for an unknown project, then `503` while the database is unreachable.

## How a project is stored

The table `project` holds, for each project, its `id`, `name`, `slug` (unique), normalised `remote` (unique), `created_at` and `created_by`, the account of the manager who added it (emptied if that account is ever deleted). It also holds `git_host` (`github` or `gitlab`, stored only for a remote on another host than `github.com` and `gitlab.com`), `token_ciphertext`, `token_set_at` and `token_set_by`, the account that saved the token (emptied if that account is ever deleted), and `token_removals`, how many times its token was removed with `DELETE`, by which a running collection knows not to store its failure. Its automation columns are stored for the automatic dispatch and the runners, and set in the [Automation section](#the-automation-section):

- `auto_build` and `auto_fix` (false by default): whether ready features, and ready bugs, are queued on their own.
- `auto_milestone`: a milestone title, 1 to 200 characters, stored trimmed and matched exactly with letter case, that the automatic build of features is limited to (bugs never are); none by default. It is a title, not a milestone id, so it carries over a change of remote.
- `max_running`: 1 to 32, how many jobs of the project the automatic dispatch keeps queued or running at once (jobs a person queued never count); none by default, which means the project's `build.parallel_workers` ([factory settings](data.md#factory-settings)), else 3.
- `runner_labels`: at most 20 [runner labels](runners.md#runner-labels) its jobs need, each trimmed, lower-cased and kept once, sorted by code unit; empty by default.
- `priority_labels`: at most 10 git host labels, highest priority first, that order the [automatic dispatch](jobs.md#the-automatic-dispatch), stored in their order and letter case, each 1 to 50 characters; empty by default, which keeps the order by title.
- `model`: the model the agent of its [jobs](runners.md#jobs) runs with, such as `opus` or `claude-opus-5-5` (see the [`PUT`](#admin-routes) for how it is stored); none by default, which leaves the agent's own default (its settings or environment, such as `ANTHROPIC_MODEL`). The subagent models of `agents.models` still apply inside the session: `session-default` follows this model.
- `effort`: the reasoning effort of its jobs' agent, `low`, `medium`, `high`, `xhigh` or `max`; none by default, which leaves the agent's own default.

A change of the project's remote keeps them as they are. Removing a project deletes them with its row. The table `removed_session` lists every session deleted with a project: its session id, the project's name and the time of the removal.
