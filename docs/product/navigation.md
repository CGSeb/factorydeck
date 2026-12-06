# Navigation and conventions

What every page shares: the first-manager screen, the sign-in screen, the reset screen, the unreachable screen, the sidebar, the project select, the period, the refresh, the theme, the tab title, the banners, and how figures, empty states and errors read.

FactoryDeck serves its pages and its JSON API from one Node process, on the IP address `FACTORYDECK_HOST` (default `127.0.0.1`) and the port `FACTORYDECK_PORT` (default 4317). When `FACTORYDECK_PUBLIC_URL` is set, absolute links point to it, but a request on another address is served all the same (see [Hosting for a team](../getting-started.md#hosting-for-a-team)). Any path that is not `/api/…` serves the app, so a reload or a shared link works on every page.

## Sidebar

A left sidebar holds, from top to bottom: the brand, the project select, the links `Overview`, `Features`, `Bugs`, `Stats`, `Frictions`, `Sessions`, `Jobs`, `Runners` (each with its icon; `Stats` is also the current link on its [Skills view](skills.md#skills-view) and on a skill page; `Jobs`, a play-in-a-circle, opens [the Jobs page](jobs.md) and `Runners`, a server rack, opens [the Runners page](runners.md#the-runners-page), both for every account), and for a manager `Team` (see [The Team page](accounts.md#the-team-page)) then `Projects` (see [Projects](projects.md)), then at the bottom the refresh control, the theme button and the fold button, then a small muted credit line, `Open source · by CGSeb` followed by a `GitHub` link (icon and text) to FactoryDeck's own repository, `https://github.com/CGSeb/factorydeck`. The link opens in a new tab and its accessible name is `FactoryDeck on GitHub`; the line is the same on every page, welcome screen included, and needs no data. After the credit line, at the very bottom, comes the account menu (below). The current link is highlighted and has `aria-current="page"`. `Bugs` shows only when at least one project of the selection has a [bug label](outcomes.md#kinds) (any project with `All projects`, the selected one otherwise); otherwise it is absent. The API gives these projects as `bugTickets`, the list of their slugs, in `GET /api/projects/factory`. The last list received is kept in `localStorage` (`factorydeck.bugTickets`, removed when empty), so the link is in place from the first paint and stays while the database does not answer; a missing or unreadable value means no project, and a stored entry that is not a slug (a root kept by an older version) is ignored. After a project is removed, its slug leaves the stored list at once, and the list follows at the next read of `GET /api/projects/factory`. `Team` shows only once `GET /api/auth/me` answers a manager: it is the same read as the account menu's, once each time the app enters the signed-in dashboard. While that read loads, or when it answers `401`, `503` or nothing, there is no `Team` link. Its icon is two people in outline, and folded its tooltip reads `Team`. `Projects` shows and hides with `Team`, from the same read: its icon is the folder of the project select, and folded its tooltip reads `Projects`. `Projects` stays the current link on a project's settings page, `/projects/<slug>` (see [Project settings](projects.md#project-settings)). Being the last links, their appearance moves no other link.

`Features` and `Bugs` each carry a small badge on the right of their name, on the same line: the number of issues the factory can take now, the features and the bugs at [stage](outcomes.md#stages) `Ready`. The `Features` badge is in a neutral, muted tone; the `Bugs` badge is in the danger tone, as the `Bug` badge of the features list; both stay readable on the highlighted link. A count of 0 shows no badge, and a count above 99 shows `99+`. The badge's text is hidden from assistive technologies: the link's accessible name is `Features, <n> ready` or `Bugs, <n> ready`, with the exact count, and stays `Features` or `Bugs` without a badge. The badge never moves the link's name or icon, nor changes its height.

`Jobs` carries the same kind of badge, in the neutral tone: the number of running jobs, that is the jobs whose state is `running`, those waiting for a cancel (`Cancelling…`) included; queued and ended jobs do not count, and the badge counts jobs, not runs nor runners. It behaves as the `Features` badge does (none at 0, `99+` above 99), and its link's accessible name is `Jobs, <n> running` with the exact count, `Jobs` without a badge. It follows the project select like the ready counts (every project with `All projects`, no badge for an unknown project) and does not depend on the period. It comes with the ready counts, so it reloads with them and may lag behind the header of [the Jobs page](jobs.md#header) until the next reload: there is no extra polling.

- **What counts.** A ready issue is an open issue whose current stage is `Ready`: it carries the `ready` label of `issues.labels` and none of `blocked`, `needs_spec`, `review`, `working`, and no pull request closing it was merged. Its [kind](outcomes.md#kinds) comes from its current labels; in a project without a bug label every ready issue counts under `Features`. The counts read every issue the [git host collection](data.md#git-host) stores for the projects of the selection, with or without a call, so a ready issue no agent has touched yet counts, and a project whose collection failed counts from its last stored data. The `Ready` column of the overview board and the `Ready` group of `/features` also hold every collected issue with or without a call, but at any of the stages `Open`, `Needs spec`, `Ready` and `Blocked`, so their counts can be higher than these.
- **Selection.** The counts follow the project select: the sum over every project with `All projects`, that project only otherwise, and no badge for an unknown project. They do not depend on the period, and the sidebar links still carry only `project`. The `Bugs` badge shows only with the `Bugs` link.
- **Refresh.** The counts reload on the refresh interval and after each collection, without a reload of the page. While they reload (a project change, a refresh), the last badges stay on screen until the new counts arrive. Before the first counts arrive, and while the database does not answer at first, no badge shows; once shown, badges keep their last values while the database does not answer.
- **API.** `GET /api/sidebar?project=<slug>` answers `{ "ready": { "feature": <f>, "bug": <b> }, "jobs": { "running": <r> } }`. Without `project`, or with `project=` empty, it counts every project; an unknown project answers 0 for all, and `503` when the database does not answer. When the `ready` part of an answer is invalid, the `Features` and `Bugs` badges keep their last values (none before the first), and likewise the `Jobs` badge when its `jobs` part is.

- **Folded**, it is a column of icons with an `FD` monogram; each link shows its name in a tooltip on hover and focus. The ready count of `Features` and `Bugs` becomes a small pastille on the top-right corner of the link's icon, with the same value, tone and `99+` limit, and the tooltip reads `Features · <n> ready` or `Bugs · <n> ready` (`Features` or `Bugs` alone at 0). The running count of `Jobs` becomes a pastille too, with the tooltip `Jobs · <n> running` (`Jobs` alone at 0). The credit line becomes a GitHub icon link to the same repository, whose tooltip reads `Open source · by CGSeb on GitHub`. The project select becomes an icon button `Project: <label>` that unfolds the sidebar and opens the select, then folds back once a project is chosen. The fold choice is kept in `localStorage` (`factorydeck.sidebar`); the sidebar starts expanded when the key is missing, unknown or unreadable.
- **Below 768 px**, a bar at the top shows a menu button (`Open navigation`) and the brand. The button opens the sidebar, always expanded and with its badges as the expanded sidebar shows them, as a drawer over a backdrop: focus stays inside it, the page behind does not scroll, and `Escape`, the backdrop, the close button or following a link close it and give the focus back to the menu button. Growing the window past 768 px closes it.

- **Account menu.** The last item of the sidebar is a button with the signed-in account's name and its role (`Manager` or `Dev`); a long name is cut with an ellipsis and shows in full in its tooltip. Its accessible name is `Account: <name>, <Role>`. It opens upward, above the button, a menu with the account's email in muted text (wrapped anywhere, never cut), a separator, then `CLI connections`, a link to [the CLI connections page](cli.md#the-cli-connections-page) at `/account/cli` that closes the menu, and `Sign out`, each with an icon. Enter and Space open and close it, opening moves the focus to `Sign out`, and `Escape` closes it and gives the focus back to the button; a click outside or the focus leaving the menu close it. The button carries `aria-expanded`. In the narrow-screen drawer, `Escape` closes the menu first, and a second `Escape` closes the drawer. Folded, the button shows the account's initials (the first letter of the first and of the last word of the name, upper case: `Ada Lovelace` → `AL`; one letter for a one-word name), its tooltip reads `<name> · <Role>`, and the menu opens as a popover beside it while the sidebar stays folded. The menu shows on every page with a sidebar, the welcome screen and the drawer included, never on `/setup`, the sign-in screen or the unreachable screen.
  - **Account.** The app reads `GET /api/auth/me` once each time it enters the dashboard (first load, after the first manager is created, after each sign-in), not on each page; a `401` from that read opens the [sign-in screen](accounts.md#the-sign-in-screen). While it loads, the button keeps its size with two muted bars in place of the name and role (a muted circle when folded). When it answers a `503`, a network error or an unexpected answer, the placeholder stays and the button cannot be opened.
  - **Signing out.** `Sign out` sends `POST /api/auth/sign-out` with no body; while it runs it reads `Signing out…` and is disabled. On `204` the app loads `/sign-in` (with no `next`) as a full page load that replaces the current history entry, so no page data stays in memory or comes back with Back. A failure keeps the page and the menu open, with `Database unreachable. Try again in a moment.` under `Sign out` on a `503`, `Could not reach the server` on a network error or any other answer; the session is still open, so the person can try again.

## Project select

One select, with no visible label (accessible name `Project`), chooses the project of every page: `All projects` first (the default), then every project of [Projects](projects.md), with or without sessions, by display name, case-insensitive. It lists every project, with no limit. A session belongs to a project by the remote of its root ([Data](data.md#project-of-a-session)); `All projects` counts the sessions of every project, and never the sessions of no project.

- The choice is the `project` URL parameter (the project's slug). `All projects` removes it; `?project=` empty means `All projects`. A slug is matched exactly: a trailing `/`, another letter case or a project root is an unknown project.
- The last project chosen in the select, on any page, is remembered in `localStorage` (`factorydeck.project`, removed by `All projects`), per browser, not per account, and kept by `Sign out`; a missing, blank or unreadable value means nothing is remembered. On a list page (`/`, `/features`, `/bugs`, the Stats views, `/frictions`, `/sessions`, `/jobs`, `/runners`, `/team`, `/projects`, `/account/cli`) whose URL has no `project` parameter at all, the remembered project is written into the URL (replacing it, no new history entry; the path, the other parameters and the `#hash` are kept) before the page reads its data, so a typed or bookmarked `/features`, a new tab on `/` or a sidebar link after `CLI connections` show it. Detail pages (an issue, a bug, a session, a job, a skill, a project's settings) never restore it. A parameter in the URL, empty included, always wins and leaves the store unchanged; so does a link that names its own project. Each tab reads the store when it reaches a page: a choice in one tab does not change a tab already open.
- A remembered slug that is not a project of the list the dashboard reads is forgotten as soon as that list arrives, and a URL holding it only because it was restored falls back to `All projects` (replaced, no new history entry); a list that cannot be read keeps it. Removing the remembered project forgets it at once.
- An unknown project shows as an extra selected option (the slug as written) and the pages show no data for it.
- On a list page, choosing a project stays on the page and keeps its other parameters; the session list starts again from its first page. On a session page it opens `/sessions` with that project; on an issue page, `/features`, or `/bugs` on a bug's page; both keep `period`. On a job's page it opens `/jobs` with that project.
- The sidebar links and the links inside pages carry `project` and only that. A link that names its own project (an issue row, a dot on a chart) keeps it.
- The select is hidden, on every page, while no session belongs to a project (the rule of the [welcome screen](#welcome-screen)). [Removing a project](projects.md#removing-a-project) takes it out of the select, and a selection of that project falls back to `All projects`.
- With `All projects`, project columns and project tags show; with one project they are hidden.

## Period

`Today`, `Last 7 days` (the default), `Last 30 days` and `All time`, as pills on the right of each page header that counts by period (the [Jobs page](jobs.md) and the [Runners page](runners.md#the-runners-page) have none). The choice is the `period` URL parameter (`today`, `7d`, `30d`, `all`), per page: the sidebar links do not carry it.

- A call, a merge or a friction belongs to a period by its time, in the browser's local time zone; `Today` starts at local midnight. APIs that cut by period take the time zone as `tz`.
- The **previous period** is the same length just before (`Today` → yesterday). `All time` has none.

## Refresh

Every figure refreshes without a reload: each page reloads its figures every `FACTORYDECK_REFRESH_SECONDS` (a whole number of seconds from 1 to 86,400, default 10), which the API gives as `refreshSeconds`. New sessions show once a [CLI sends them](cli.md#factorydeck-push), new issues and pull requests after a collection (every few minutes). The refresh control at the bottom of the sidebar shows `Issues updated <relative time>` (`Issues not collected yet` before the first run) and a refresh button that starts a collection at once; while it runs, it reads `Refreshing…`, and if one is already running it waits for that one.

## Theme

`System` (the default), `Light` or `Dark`. The theme button cycles through them; its accessible name is `Theme: <choice>`. `System` follows the device and switches live. The choice is kept in `localStorage` (`factorydeck.theme`, removed for `System`); a missing, unknown or unreadable value means `System`. The theme is applied before the first paint, so a dark page never flashes light.

## Tab title

The browser tab reads `<name> · FactoryDeck` (a space, a middle dot and a space), so several FactoryDeck tabs tell apart from the tab strip. The name comes first because browsers cut a long tab text at its end. Nothing else is added: no project, period, filter or count, and the app never cuts a long name itself. The client app sets the title; the served HTML reads `FactoryDeck`.

- **List pages.** The page's name: `Overview` (`/`), `Features`, `Bugs`, `Frictions`, `Sessions`, `Jobs`, `Runners`, `Team`, `Projects` and `CLI connections` (`/account/cli`). The Stats views read `Stats` (`/stats`, the sidebar name rather than its `Delivery` pill), `Stats: Skills` and `Stats: Jobs`.
- **Issue page** (`/features/<n>`, `/bugs/<n>`). `#<n> <title>`, with the issue's title as collected, trimmed of surrounding spaces; the number comes first, unlike the header's `<title> (#<n>)`, so it stays visible in a narrow tab. `#<n>` alone while the issue loads, when its title was not collected, is empty or was not found on the git host, and when the page shows `Issue not found.`
- **Job page** (`/jobs/<id>`). The text of its [header title](jobs.md#header) (`Build <title> (#<n>)`, `Fix #<n>` …), and `Job` while it loads or when it is not found.
- **Session page** (`/sessions/<id>`). The session's title as its header shows it, its fallback included, and `Session` while it loads or when the page shows `Session not found.`
- **Skill page** (`/stats/skills/<name>`). The skill's name as its header shows it, with or without data.
- **Project settings** (`/projects/<slug>`). The project's display name as its header shows it, or the slug while it loads or when the project is not found. A rename saved on the page changes the tab at once.
- **Outside the dashboard.** The screen's heading: `Sign in to FactoryDeck`, `Set up FactoryDeck`, `Join FactoryDeck` and `Connect the FactoryDeck CLI` are the whole title, as they already name FactoryDeck; the reset screen reads `Choose a new password · FactoryDeck`, and `Password reset · FactoryDeck` once its link is gone. The unreachable screen, a screen still loading, an unknown path and any moment before a screen is chosen read `FactoryDeck` alone.
- **Welcome screen.** It keeps the title of the page it stands in for (`Features · FactoryDeck` on `/features`), and on a detail page that page's loading form (`#12 · FactoryDeck`, `Session · FactoryDeck`).
- **Errors.** When the database does not answer or access is refused on a detail page that has no item on screen, the title is that page's loading form.
- **Following the page.** The title changes on every client navigation (sidebar links, back and forward, the Stats view pills) and when the refresh brings a new item title. It never shows the previous page's item: while a detail page loads, it shows that page's loading form.

## Banners

A warning banner above the content of every page lists, one line per project in name order:

- `Could not read <GitHub|GitLab> for <project name>: <reason>.` for a failed collection (`the git host` in place of the host name when it is unknown), without a button.
- to a manager only, after the failure lines, `No git host token for <project name>: set one in its settings.` for each project of `/projects` with no [effective token](projects.md#default-tokens) (neither a [git host token](projects.md#git-host-token) of its own nor a default token of its host) and without a failure line, the project name linking to its settings page `/projects/<slug>`, without a button.

## First-manager screen

While the instance has no account, every page opens `/setup`, the [first-manager screen](accounts.md#the-first-manager-screen), without the sidebar, the banners or the welcome screen, and the app loads no data. Once the first manager is created, the app opens `/`, and `/setup` opens `/` from then on.

## Sign-in screen

When the app loads, it reads `GET /api/auth/state`, then `GET /api/auth/me` only when `setup` is `false`, and calls no data route before `/me` answers an account. A page opened without a session shows the [sign-in screen](accounts.md#the-sign-in-screen) at `/sign-in?next=<the page asked for>`, without the sidebar, the banners or the welcome screen; once signed in, the app opens that page, path, query and hash included. The same happens when the API answers `401` while the app is open (a session that expired or was closed elsewhere): the next click or refresh that reaches the API opens the sign-in screen with `next` set to the current page, and the page loads afresh after the sign-in. A signed-in person who opens `/sign-in` goes to its `next`, or `/`.

## Invitation screen

`/invite/<token>` opens the [invitation screen](accounts.md#the-invitation-screen), with or without a session, without the sidebar, the banners or the welcome screen: it skips the sign-in redirect. The app reads `GET /api/auth/state`, then `GET /api/auth/me`, as on any load: `setup: true` opens `/setup`, an account adds a line naming it, a `401` shows the screen without that line, and any other failure shows the unreachable screen. It then reads the invitation and calls only `/api/auth/*`. Creating the account enters the signed-in dashboard as a sign-in does: `/` opens in place of the invitation screen in the history, and the sidebar's account menu and `Team` link come from one `GET /api/auth/me`.

## Reset screen

`/reset/<token>`, the [reset screen](accounts.md#the-reset-screen) of a password reset link, opens without the sidebar, the banners or the welcome screen, with or without a session; it never opens the sign-in screen. Once the new password is saved, the app opens `/` signed in as that account. The sign-in screen's `next` never opens a path under `/reset/` or `/invite/`: those open `/`.

## Unreachable screen

When the state or the account cannot be read at load (no answer, a `503`, or any other answer than the ones expected), the app shows the [unreachable screen](accounts.md#the-unreachable-screen) at the address asked for, without the sidebar, and loads no data until `Retry` succeeds.

## Welcome screen

While no session belongs to a [project](projects.md) ([Data](data.md#project-of-a-session)), the dashboard pages show the welcome screen instead of their content: Overview, Features, Bugs, Stats (its Skills view included), Frictions, Sessions and their detail pages. Only `/team`, `/projects`, `/projects/<slug>`, `/account/cli`, `/jobs` and `/runners` show their content. The [project select](#project-select) stays hidden on every page meanwhile; the sidebar, the account menu and the credit line stay. Only the projects a manager added count as projects. The screen says the next step:

- **No project yet.** Eyebrow `No project yet`.
  - A manager reads the title `Add your first project`, the text `FactoryDeck shows the projects your team adds by their git remote. Add the first one to start.` and the link `Add a project` to `/projects`.
  - A developer reads the title `Waiting for a project` and the text `A manager adds the team's projects. Ask one to add yours.`
- **At least one project, and no session in any.** Everyone reads the eyebrow `No session yet`, the title `Connect your machine` and three numbered steps, each command in code, where `<address>` is the address the app is open at:
  1. `Install the CLI (Node 22 or later):` `npm install -g factorydeck`
  2. `Log in to this instance:` `factorydeck login <address>`
  3. `Send your sessions after each agent turn:` `factorydeck hooks install`

  Then the note `A project sends here once its docs/agents/factory.yml, committed in the repository, holds dashboard: url: <address>. One person adds it with /setup-factory (dashboard option) and commits it; whoever clones the project afterwards has nothing to do.` and the footnote `Sessions show here once a machine sends them.`

- **Remotes not added yet.** When sessions arrived from remotes of no project, a manager reads, under the title of both variants above, `Sessions arrived from 1 remote not added yet.` (`from <n> remotes`) with the link `Review them` to `/projects`. `<n>` counts the lines of [Remotes not added yet](projects.md#remotes-not-added-yet), without the `No remote` line. A developer never reads it.
- **Role.** It comes from the account menu's read of `GET /api/auth/me`. While that read loads, the screen with no project shows its eyebrow and keeps the room of the manager's title, text and link, without showing them; the screen with a project shows as everyone reads it, keeping the room of the manager's line about remotes when there is one. When the read fails (`503`, no answer), the screen is the developer's, as the `Team` link stays absent.
- **API.** `GET /api/projects/factory` gives `hasSessions`, `true` when at least one session belongs to a project, `projects`, the projects added, and `pendingRemoteCount`, the number of remotes not added yet. Every role receives them.
- **Refresh.** Adding a project on `/projects` (answer `201`) reads that state again at once, as removing one does; otherwise it follows the refresh interval. The screen goes once a session belongs to a project.

## Figures and formats

- **Tokens** are the sum of the four kinds (input, cache write, cache read, output). They show in compact form (`950`, `12.4K`, `12.4M`) with tabular figures. Hovering or focusing an amount shows its exact number, its cost and its split into the four kinds; the total is always the sum of the four counts shown, so the number and its tooltip never disagree.
- **Cost** is an estimate at API list prices (`src/pricing.ts`), in US dollars with two decimals and `~$`, `<$0.01` for a non-zero cost below a cent. A model with no known price counts in tokens and calls; its cost shows `—` and is left out of cost totals.
- A missing value (model, branch, type, score) shows `—`.
- **Durations**: `3 h 05 min`, `1 d 4 h`. **Relative times**: `3 min ago`. **Dates**: `18 Nov`, `22 Nov, 17:33`.
- **Totals agree**: for the same period and project, the token totals of the overview, features, skills and sessions are equal, and every list's rows add up to its total.

## Grouped lists

A list whose rows are grouped under header rows (the [issues table](features.md#issues-table), the [bugs list](bugs.md#groups), the [session list](sessions.md#session-list) and the [jobs table](jobs.md#the-table)) follows one rule:

- The groups of ended work start folded: their header row shows with its full count, without their rows. Every other group starts open.
- Pressing a group's header row opens or folds it. The choice is remembered per browser and per page, in `localStorage` under `factorydeck.<page>.groups` (`factorydeck.features.groups` for `/features`, `factorydeck.bugs.groups` for `/bugs`, `factorydeck.sessions.groups` for `/sessions`, `factorydeck.jobs.groups` for `/jobs`), as an object from group to `open` or `folded` holding only the groups the person toggled; a group toggled back to its default keeps its entry. It is read when the page opens: a choice made in another tab applies at the next load. A stored value that is not an object counts as no choice; inside it, an unknown group or another value is ignored and dropped at the next save.
- A group never toggled follows its default.
- The group selected by the page's filter always shows its rows; its header row is then a plain label, and its remembered choice comes back when the filter is cleared.
- Folding never hides the rows after the groups (such as `Total`), and never moves what sits above the group.
- When the browser's storage cannot be read or written, folding still works while the page stays open; nothing is saved and no message shows.
- The filter strip above such a list shows each group with its marker and count, and its tokens when the page has them; with four groups or more it wraps to two columns on a narrow screen, with three or fewer it stays on one row.

## Loading, empty and errors

- Each block of a page loads and fails on its own: one slow or failing API never hides another block. A block shows `Loading…`, or the unreachable message, by itself.
- While a filter, the period or the project changes, the last data stays on screen until the new data arrives; a header whose figures are loading keeps its height, so nothing moves.
- With no call in the period: `No activity in this period.`
- An unknown session, issue or skill shows its not-found text with a link back to its list.
- When the database does not answer, the page says `Database unreachable. Try again in a moment.`; the server keeps running and retries. `GET /api/health` answers `200` with `{"status":"ok","database":"ok"}`, `503` with `{"status":"degraded","database":"unreachable"}`, or, while the database answers but the server still applies its migrations at start, `503` with `{"status":"degraded","database":"migrating"}`. Data routes answer `503` meanwhile, as when the database does not answer. An unknown `/api/` path answers `404` with `{"error":"Not found"}`; invalid parameters answer `400`.
- From 1024 px wide nothing scrolls horizontally; tables wider than the page scroll inside their box. From 360 px no page scrolls horizontally.
