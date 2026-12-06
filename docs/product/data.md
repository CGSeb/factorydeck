# Data and collection

FactoryDeck builds everything it shows from two sources: the session logs of the coding agents, which each developer's [CLI](cli.md#factorydeck-push) reads on their machine and sends, and the git host, which the server reads through its CLI with each project's token. The server reads no session log and no project file from its own disk. Nothing writes to the logs, to `docs/agents/factory.yml` or to the git host.

## Factory projects only

A project has the factory installed when `docs/agents/factory.yml` exists at its root. `factorydeck push` reads it on the developer's machine and sends the sessions of the roots whose file has a `dashboard.url` ([Which sessions](cli.md#factorydeck-push)). The [git host collection](#factory-settings) reads the git host and the outcome settings from the copy on the repository's default branch.

- **Root of a session**: the main git repository of its working directory, resolved with git (`git rev-parse --path-format=absolute --git-common-dir`, its parent), so a worktree counts for its main checkout. When the folder no longer exists, a session inside a known root belongs to it; otherwise the working directory itself is the root. The factory rules below apply to roots.
- When a session's main log has no working directory, it takes the one of its earliest sub-agent that has one (ties: smallest agent id), with that sub-agent's branch; a working directory found later in the main log replaces it.
- Sessions of a project without the factory, of no working directory, or of a folder gone and never pushed from that machine, are **not sent**.
- Once a project has a `dashboard.url`, every session of it still on the machine is sent at the next push: nothing from before the installation is lost.
- When a root loses the file, the instance keeps its data in every view, and its sessions are no longer sent while the file is missing.

### Project of a session

A session belongs to the [project](projects.md) whose remote is the remote recorded for its root, else its own remote: the one a [CLI sent](cli.md#sending-sessions) with it. A session sent by a CLI has no root on the instance, so its own remote decides.

- **Remote of a root**: the local ingestion of earlier versions, which read the logs on the server, recorded the `origin` remote of each root it stored sessions of, in the normalised form of [Remotes](projects.md#remotes). Those records are kept as they were last read, and still decide for the sessions stored under their root, even when a CLI sends one of them again. The server no longer reads any remote.
- **The link is computed when reading**: adding a project shows the sessions of its remote at once, without sending them again, and removing one hides them; the sessions themselves never change.
- Two roots with the same remote (two clones, two developers) are one project: every figure counts their sessions together.
- **Sessions of no project**: sessions whose root has no remote, or a remote that is no project's, are kept but shown nowhere: not under `All projects`, not in any total, not on their session page. They show once a project with their remote is added. A manager sees their remotes, and how many have no remote, under [Remotes not added yet](projects.md#remotes-not-added-yet).
- The [git host data](#git-host) of a project is stored by remote, not by root: a project reads the issues, requests and settings stored under its remote, whatever folder collected them, and follows its remote when it changes. Data stored by root before this was moved to the remote recorded for each root at the upgrade: for a remote with several roots, the root whose last successful collection started last was kept, with its incremental state, so no full read followed; the data of a root with no recorded remote was dropped. The [friction reports](frictions.md) of a project are its roots' as its sessions are.
- A session's [role rules](roles-and-work-items.md#role-rules) and [work item rules](roles-and-work-items.md#work-item-rules) are those of the project the session belongs to.

### Removing a project

A manager [removes a project](projects.md#removing-a-project) from `/projects`. A session is the project's as [above](#project-of-a-session): by the remote recorded for its root, else by the remote a CLI sent with it.

Removing a project also removes it from every selection of [allowed projects](runners.md#allowed-projects) of the runner tokens and the runners; a selection left empty allows no project.

Removing deletes, in one transaction, the project and every stored row of its remote: its sessions with their sub-agents, API calls, skill launches, prompts, frictions, closing lines and CLI read offsets; its [role rules](roles-and-work-items.md#role-rules) and [work item rules](roles-and-work-items.md#work-item-rules); the issues, pull requests and milestones stored under its remote, with their reports and label history, and their collection state; the friction reports of the project; its [jobs](runners.md#jobs), with their runs and the events of those runs; and the recorded remote of every root with that remote. The tables that only the local ingestion of earlier versions wrote (its skipped logs, state and read offsets) keep their rows.

- Each deleted session is listed in `removed_session` (session id, project name, removal time). A [batch a CLI sends](cli.md#sending-sessions) skips every thread of a listed session, main log and sub-agents, even when its logs grow. A later session of the repository is stored as any other: its remote is no project's, so it is one of the [sessions of no project](#project-of-a-session) until a manager adds the remote again.
- The removal takes the project lock, then the ingestion lock, waiting at most 30 seconds in all. The git host collection stops with the project, and a collection already running writes nothing for its remote.
- The per-project overrides of [work items](roles-and-work-items.md), keyed by root, are not deleted.

### Project names

A project shows under its name of [Projects](projects.md); `project.name` of `docs/agents/factory.yml` is not read.

- Two projects with the same name (case-insensitive) both show as `<name> (<slug>)`. Past 60 characters a name shows its first 60 and `…`, with the full name and the slug in its tooltip.
- The slug is the tooltip of a name everywhere. Filters, URLs and groupings use the slug, and two projects with the same name are never merged.

## Session logs

[`factorydeck push`](cli.md#factorydeck-push) reads the logs on the developer's machine and sends what is new; [`pnpm demo`](../../CONTRIBUTING.md#running-it) reads its synthetic logs the same way. One reader per coding agent gives the same rows, and every page counts every agent's sessions together. Each session records its agent: `claude-code` or `codex`.

### Claude Code

Every `*.jsonl` under `CLAUDE_PROJECTS_DIR` (read from the CLI's own environment, default `~/.claude/projects`), sub-agent logs (`<session id>/subagents/agent-*.jsonl` with their `agent-*.meta.json`) included.

- **Session**: id, project, working directory, its last git branch (the `gitBranch` of the last record that carries a working directory), every branch it was on (in the order each first appeared), its title (latest `custom-title` record, else empty), its first and last record times, and whether its last turn has ended.
- **Sub-agent**: agent id, session, the tool call that started it, its type, description and model from the meta file (empty without one), first and last record times.
- **API call**: one per assistant record with `message.usage`: thread, time, model and the four token kinds. A `requestId` repeated in a file counts once; records of the model `<synthetic>` (errors Claude Code writes itself) are not calls.
- **Skill launch**: each `Skill` tool call, named as written (`factorydeck-skills:write-spec`), and each skill typed as a slash command, named without its `/`, when an `isMeta` record of the same prompt carries its instructions. Built-in commands (`/clear`, `/model`) are not skills.
- **User prompt**: a time marker for each record the person typed (text, or images alone), never its text. Records Claude Code writes itself are not prompts: task notifications, command output and caveats, compact summaries, interruption markers.
- **Closing line**: the last non-empty line of each assistant text of the main log, trimmed, at most 200 characters (a longer line is not stored), with its time. It carries the [work item marker](roles-and-work-items.md#work-item-marker).
- **Turn ended**: the last assistant record of the main thread has `stop_reason` `end_turn`, `stop_sequence`, `max_tokens` or `refusal`, and no prompt that reaches the model follows it (a typed prompt or a slash skill; built-in commands and records Claude Code writes itself do not reopen the turn); or an interruption follows it. An assistant record after an interruption clears it. Any other `stop_reason` means the turn is still going.

### Codex

Every `rollout-*.jsonl`, at any depth, under `CODEX_SESSIONS_DIR` (read from the CLI's own environment, default `~/.codex/sessions`). A missing folder is skipped without a message.

- **Session**: `session_meta.id`, `cwd` and `git.branch`, an empty title (shown `Codex session <first 8 characters of its id>`), first and last record times, and a turn ended when a `task_complete` follows the last `task_started`.
- **Sub-agent**: a rollout whose `session_meta` has `source.subagent.thread_spawn.parent_thread_id`. It belongs to the root session (`session_meta.session_id`, else the parent thread), whatever its depth. Its type is `agent_role` and its description `agent_path`, so the role rules match it like a Claude Code sub-agent. Records copied from its parent (before `subagent_history_start_ordinal`) are not read for prompts, closing lines, frictions or times, and its model is the first one its own records name.
- **API call** per model response, from its `token_usage_record` (or each `token_count`'s `last_token_usage`, skipping a total equal to the previous one): cache read = `cached_input_tokens`, cache write = `cache_write_input_tokens` (0 when missing), input = `input_tokens` minus both (at least 0), output = `output_tokens` (reasoning already included). A `response_id` counts once per root session. The model is that of the latest `turn_context` or `thread_settings_applied`.
- **User prompt**: each `user_message` event or completed `UserMessage` item. **Closing line**: the last non-empty line of each `task_complete`'s `last_agent_message`.
- Skill launches are not read from Codex logs.
- **WSL**: when the CLI runs under WSL (`/proc/version` names Microsoft or WSL), a Windows working directory `X:\a\b` is read as `/mnt/x/a/b`, so a Codex session run on Windows joins the project of the same folder.

### Re-reading

- The instance keeps how far each log was read ([Offsets](cli.md#offsets)). A grown file is read from there; a shorter or replaced file is read again from the start and its rows are replaced, without duplicates.
- An invalid JSON line, an unknown record type, or a record without a valid time is skipped; a last line without a newline waits for the next push.
- A change of the readers that needs older logs read again raises the [parser version](cli.md#sending-sessions), and the CLI sends them again from the start.
- Each read offset is stored with the **reader state** the log reader needs to continue the log in the middle: the turn state, the working directory, branches and title so far, the tool calls still waiting for their result and the slash command still waiting for its skill. A log whose stored state comes from an older reader is read once more from the start. A Codex rollout that switches to usage records after its stored offset is read again from the start, and its token-count calls are replaced.
- The API calls, skill launches, prompts, closing lines and frictions of a log are stored under its file key, `<agent>/<session id>/<main | sub-agent id>`.

### Data stored by earlier versions

Earlier versions also read the logs on the server (the local ingestion). What it stored is kept and shown as before; nothing is deleted. Its API calls, skill launches, prompts and closing lines are stored under the same file keys, so a session it stored and a CLI sends later counts them once. Its frictions stay keyed by the path of the log on the server and hold no details, so their [occurrences](frictions.md#occurrences) show `No details were sent for this friction.`: a CLI that sends such a session stores its frictions next to them.

## Git host

The server collects every project of [Projects](projects.md) that has an [effective token](projects.md#default-tokens): its own [git host token](projects.md#git-host-token), or else the [default token](projects.md#default-tokens) of `github.com` or `gitlab.com` for a remote on that host. Each project reads its effective token when its own collection starts. It stores what it reads under the project's remote. It runs `gh` or `glab` itself, with the repository path of the normalised remote: no local checkout, root or session of the project is needed, and no developer's machine is involved. A project without a token is not collected, and its stored data stays shown, frozen, as for a failed project. A project whose token is stored but whose git host is unknown (a remote on another host than `github.com` or `gitlab.com` with no git host chosen) is not collected either, and fails with `Unknown git host`; it gets no no-token line. Changing a project's remote stops the collection of the old one; the new remote is read in full at the next run. A project shows its git host data once a collection of its remote has succeeded.

Without a token (its own or a [default token](projects.md#default-tokens) of its host), or without `FACTORYDECK_SECRET_KEY`, nothing is collected, on a local install too. [Getting started](../getting-started.md) says how to make the key; a manager sets a project's token on its [settings page](projects.md#git-host-token).

### Factory settings

The factory settings of a project come from its repository, not from a file on the server. At each run, once per project, the server reads the project's `docs/agents/factory.yml` on the repository's default branch, with the project's token, decrypted from the database for these calls only:

- GitHub: `gh api --hostname <host> repos/<owner>/<repo>` reads `default_branch`, then `gh api --hostname <host> -H 'Accept: application/vnd.github.raw' "repos/<owner>/<repo>/contents/docs/agents/factory.yml?ref=<branch>"`.
- GitLab: `glab api --hostname <host> projects/<url-encoded path>`, then `glab api --hostname <host> "projects/<url-encoded path>/repository/files/docs%2Fagents%2Ffactory.yml/raw?ref=<branch>"`.

Each call runs as the [token check](projects.md#the-check) does: the token in `GH_TOKEN` and `GH_ENTERPRISE_TOKEN`, or `GITLAB_TOKEN` and `GITLAB_HOST`, an allow-list of the server's environment only, an empty configuration folder, a neutral working folder and 30 seconds.

From that file the collection takes:

- `repository.git_host` (required): `github` or `gitlab`, in any letter case. It must be the git host of the project's remote, else the project fails with `factory.yml says <value as written>, the remote is on <github|gitlab>`.
- `issues.labels.ready`, `working`, `needs_spec`, `review` and `blocked` (required), for the [outcomes](outcomes.md).
- `build.auto_merge` and `bugs.label` (optional).
- `agents.used` (optional): the first entry, trimmed and lower-cased, is stored as **the project's agent** (`git_host_project.agent`), the agent its [jobs](runners.md#jobs) run with. A missing key, an empty list, a value that is not a list (a single string such as `used: codex` included), or a first entry that is not a string of 1 to 40 characters of `a-z 0-9 -` once trimmed and lower-cased (`Claude Code`, with its space) stores `claude-code`. A failed read keeps the stored agent; a remote not yet collected has none, and its jobs take `claude-code`.
- `build.parallel_workers` (optional): stored in `git_host_project.parallel_workers` when it is a whole number from 1 to 32 written as one (`3`); a missing key or any other value (a string such as `"3"`, `0`, a negative or decimal number such as `3.0`, more than 32) stores none. A failed read keeps the stored value.
- `repository.merge_method` (optional): stored in `git_host_project.merge_method` when it is `squash`, `merge` or `rebase`, in lower case; a missing key or any other value stores none. A failed read keeps the stored value.

None of these optional settings is a collection error.

The repository is the project's normalised remote, and the CLI is `gh` or `glab` from the server's `PATH` (the production image holds both; in development, the ones installed on the machine). A change of the file on the default branch applies at the next run.

A failed read fails the whole project for the run: no issue is collected, and its stored data and settings stay, so labels that may be stale are never applied. The reason is one of `Unknown git host`, `No secret key: set FACTORYDECK_SECRET_KEY`, `Token cannot be decrypted: set it again`, `Default token cannot be decrypted: set it again` (for a project read with a default token), `Bad token`, `Token cannot read this repository`, `Repository not found or not visible with this token`, `Repository is empty`, `No docs/agents/factory.yml on <branch>`, `Could not reach <host>`, `<gh|glab> not found on the server`, `docs/agents/factory.yml is larger than 1 MB`, `docs/agents/factory.yml is not valid YAML`, `docs/agents/factory.yml has no <key>`, `repository.git_host is <value>, not github or gitlab`, or the git host mismatch above.

### Collection

Collection runs at server start, then every `FACTORYDECK_COLLECT_INTERVAL_MINUTES` (default 5); the sidebar's refresh button runs one at once. `pnpm collect` runs the same collection and prints `Collected <p> projects: <i> issues and <r> pull or merge requests updated.`, then `No git host token for <project name>` for each project without a token, then the failure lines; its exit code is 1 only when a project failed (a project without a token leaves it at 0). The first run of a project reads everything; later runs only what was updated since the start of the last successful run. A change in what is collected, or of the stored repository (the normalised remote, in lower case), reads each project again in full once, keeping its data on screen meanwhile.

- **Issue**: number, title, state, labels with their colour, URL, creation and close times, its close and reopen events with their time (the `ClosedEvent` and `ReopenedEvent` items of the GitHub timeline, the `closed` and `reopened` state events of GitLab), whether it was reopened (at least one reopen event stored), the times its needs-spec label and its ready label (`issues.labels.ready`) were added and removed, the git host id of its milestone, or none, its assignees, and the numbers of the issues that block it.
- **Assignees** of an issue: those its issue list gives in its `assignees` field, with no extra call (GitHub's `assignees` of `gh issue list`, GitLab's `assignees`; GitHub's assigned actors and GitLab's single `assignee` field are not read). Each one's login (GitHub `login`, GitLab `username`), kept exactly as given, and display name (`name`), trimmed, empty when missing, null or only spaces; no avatar, e-mail or other profile field. An entry without a login, or of the wrong type, is skipped, and the issue is kept; a login listed twice is kept once. At most 20 per issue: sorted by login lower-cased, compared by code unit, the first 20 kept. An assignee added or removed shows at the next run; a login renamed or an account deleted on the git host shows at the issue's next update or at a full re-read. A project not read since the assignees are collected shows none until its next run reads it again in full.
- **Blockers** of an issue: the numbers of the issues of the same repository that block it, from GitHub's `blockedBy` and GitLab's `blockedByIssues` (GraphQL; the latter covers `is_blocked_by` links and `blocks` links from the other side). They are read in pages of up to 100 issues per call, never one call per issue: a full read reads those of every issue, open and closed; each later run reads those of every open issue, whether or not it changed, and of every issue updated since the last run, while the other closed issues keep the blockers last stored. A blocker is kept when its repository id (GitHub `repository { id }`, GitLab `projectId`) is that of the repository read; a blocker in another repository, a link of an issue to itself and a number listed twice are dropped. At most 50 per issue: the first page the git host gives. A blocker added or removed on the git host shows at the next run while the issue is open. A git host or tier without blocking links (the field does not exist on the issue type, or comes back null or empty, as on GitLab Free) gives every issue no blocker, with no banner line; any other error fails the project for the run, as any other call. Blockers are not counted in the `issues updated` of `pnpm collect`. A project not read since the blockers are collected shows none until its next run reads it again in full.
- **Milestone**: every milestone of the repository, open and closed, read in full on every page at each run, which replaces the stored set of the remote: its git host id (GitHub: its `number`; GitLab: its `id`), title as the git host gives it, state (`open` or `closed`; GitLab's `active` is `open`) and due date or none (GitHub: the UTC date part of `due_on`; GitLab: `due_date`). GitLab's milestones include those of the project's groups (`include_ancestors=true`). A milestone renamed, closed, reopened, rescheduled or deleted shows so at the next run, even when none of its issues changed. An issue whose milestone id is not among the stored milestones (the milestone was created or deleted between two reads) keeps its stored id and has no milestone until the next run puts it right. A git host milestone is not a milestone of the [issue page's timeline](features.md#timeline). A failed milestone read fails the project for the run, as any other call.
- Close and reopen events: the first 100 of each issue, oldest first (one page of the git host's API); the events after them are ignored, so the [versions](outcomes.md#versions-of-a-bug) of a bug closed and reopened more than 50 times stop at the 100th event.
- **Pull or merge request**: number, title, state (`open`, `merged`, `closed`), draft, head branch, URL, creation, merge and close times, the issues the git host says it closes, else, whatever branch it targets, the issues its body names with a closing keyword (`close`, `closes`, `closed`, `fix`, `fixes`, `fixed`, `resolve`, `resolves` or `resolved`, in any letter case, with an optional colon, followed on the same line by `#<n>`; the git host reports none for a request into a branch other than the default one) (nothing is guessed from branch names), a checks summary of its head commit, and every serenity report among its comments, with its `Root cause:` and `Reproduced:` lines when `fix-bug` wrote them ([Serenity reports](outcomes.md#serenity-reports)). No other comment text is stored; GitLab system notes are ignored.
- **Checks**: `Failing` if any check failed, was cancelled or timed out; else `Pending` if any is queued or running; else `Passing` with at least one check; else `No checks` (GitHub's status check rollup, GitLab's head pipeline).
- The issues and pull or merge requests are read with the project's token, as the [factory settings](#factory-settings) are: each `gh` or `glab` call gets the token decrypted from the database for that call only (`GH_TOKEN` and `GH_ENTERPRISE_TOKEN` for `gh`, `GITLAB_TOKEN` and `GITLAB_HOST` for `glab`, plus `GH_PROMPT_DISABLED=1`; `GH_HOST` for a GitHub host other than `github.com`), `--hostname <host>` on every `api` call, the repository path of the remote passed explicitly, an allow-list of the server's environment only (`PATH`, the proxy variables, `SSL_CERT_FILE`, `SSL_CERT_DIR`, `NODE_EXTRA_CA_CERTS`), an empty temporary `GH_CONFIG_DIR` or `GLAB_CONFIG_DIR` and a neutral temporary working folder, both removed after the call. The CLI never inherits a token of the server, and nothing is written to `.env` or to the server's environment. Each call has 30 seconds; a call that times out fails that project for this run.
- A project whose collection fails (a missing secret key, a token that is refused, cannot be decrypted or reaches no repository, its factory settings, CLI missing, network, CLI error) shows in the [warning banner](navigation.md#banners) as `Could not read <GitHub|GitLab> for <project name>: <reason>.` (`Could not read the git host for <project name>: Unknown git host.` when its git host is unknown) Without a secret key, each project with a token gets its line, with `No secret key: set FACTORYDECK_SECRET_KEY`. Its earlier data stays; the other projects are still collected; the line goes at its next successful run, or as soon as the project's remote changes or its token is removed.
- [Removing a project's token](projects.md#the-git-host-section) clears the project's last failure, so it shows its no-token line at once, unless a [default token](projects.md#default-tokens) of its host is stored, which its next collection uses; its collected issues and pull or merge requests stay. Setting a token again does not bring the failure back: the next collection writes its own result. A collection that is running while the token is removed stores no failure for that project if it fails afterwards, even when a token is set again before it fails. The same holds for a project read with a default token whose token is [removed](projects.md#default-tokens) during the run; a default token replaced during the run keeps the failure.
- A project with no [effective token](projects.md#default-tokens) shows, to a manager only, as `No git host token for <project name>: set one in its settings.`, the project name linking to its settings page `/projects/<slug>`. These lines come from the server only to a manager (`missingTokens` in `GET /api/git-host`, empty for a dev), for the projects of `/projects`, in name order after the failure lines; a project with a failure line gets no such line.
- Each save takes the ingestion lock and checks that a project still has the remote; a project removed, or whose remote changed, during a run writes nothing for it.

## What is stored

Figures and labels, not conversations: token counts, models and times, session titles, sub-agent descriptions, branches, skill and slash command names, closing lines, and for each friction its kind, tool, category, program, exit code, a hash of its command and the command of a refusing hook. No prompt or file content is stored. The details of a friction sent by a [CLI](cli.md#frictions) are stored with it: the command or input of a tool error, its output and its first lines, or the message of a stop block and its first lines.

The [occurrences](frictions.md#occurrences) of a friction row and the friction report show those stored details, which are never written to the server's output; a friction without them says `No details were sent for this friction.`

The [allowed projects](runners.md#allowed-projects) of the runner tokens and of the runners are stored as project ids, never as names.

Each [run of a job](runners.md#jobs) stores when its job was queued for it, the id of the agent session it was and its own failure text, so waiting times and token use can later be shown; the session id is a reference only, kept as sent even when that session was never pushed.

Accounts are stored with a hash of their password, sign-in sessions with a hash of their token; never a password nor a token ([Accounts](accounts.md)).

Costs are not stored: they are computed when shown, with the API list prices of `src/pricing.ts`.
