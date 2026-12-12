# Issue tracker connections

A manager declares once, for the whole instance, a connection to an issue tracker, Linear or Jira Cloud: a name, the default team (a Jira project for Jira) and an API key that FactoryDeck checks and keeps encrypted; a Jira connection also holds its site and the Atlassian account's email. A project picks a connection as [its issue tracker](#a-projects-issue-tracker) instead of giving its own key. A manager sees, adds, edits and removes connections on [the Issue trackers page](#the-issue-trackers-page); a project picks its tracker in the [Issue tracker section](projects.md#choosing-or-editing-a-linear-tracker) of its settings page, through the [admin routes](#a-projects-issue-tracker). The page and the admin routes take Linear and [Jira connections](#jira-connections).

## The Issue trackers page

`/trackers`, titled `Issue trackers` (also the tab title), opens from the sidebar link `Issue trackers`, after `Projects`, which only a manager sees (see [Sidebar](navigation.md#sidebar)). It shows its content even while no session belongs to a project: the [welcome screen](navigation.md#welcome-screen) never replaces it.

The page reads [`GET /api/admin/trackers`](#admin-routes) and reads it again every `refreshSeconds`. Until the first answer, the page shows its first-load [skeleton](interface.md#motion): a bar in place of the header's summary, and a card with the connections table's column headers over three skeleton rows, at the column widths of the loaded table, so the headers do not move when the rows arrive; `Add a connection` is not drawn. Then:

- The header summary reads `2 connections`, `1 connection` or `No connection`.
- The connections are a table with the columns `Name`, `Kind`, `Site`, `Default team or project` and `Key`, one row per connection, every connection with no paging, in the answer's order (by name, without letter case), in a card under the header. `Kind` reads `Linear` or `Jira` in a pill badge, `Linear` on the accent-soft tone and `Jira` on the info tone. `Site` is the connection's site as plain text, not a link: the Linear workspace (`acme`), or the Jira site without `https://` (`acme.atlassian.net`). `Default team or project` is the Linear team key (`ENG`) or the Jira project key (`ABC`). `Key` reads `Key set on 3 Feb 2026 by Ada` for Linear and `API token of ada@example.com set on 3 Feb 2026 by Ada` for Jira (`API token set on 3 Feb 2026 by Ada` for a Jira connection without an email), with the date and time in the date's tooltip, and `by a removed account` once that account is deleted. Each column keeps a set width (`Key` takes the rest of the row); the Jira email wraps inside its cell, never cut; on a narrow screen the table scrolls sideways. The key and the token are never shown, not even in part.
- With no connection, the table is replaced by `No issue tracker yet. Add a connection to collect tickets from Linear or Jira.`
- `Database unreachable. Try again in a moment.` replaces the list while the database does not answer (`503`).
- A developer who opens `/trackers` reads `Only managers can manage issue trackers.` in place of the list, without the `Add a connection` button.
- A `401`, a network error or any other answer keeps the last data on screen, or the skeleton before the first answer.

The `Add a connection` button sits on the right of the header once the list has answered, with or without connections. Without `FACTORYDECK_SECRET_KEY` on the server (`secretKey: false`), the page reads `Set FACTORYDECK_SECRET_KEY on the server to store tracker keys.` above the list, and the button is disabled, with that sentence as its accessible description.

### Adding a connection

`Add a connection` opens a dialog with, under its title, `Kind`: a [sliding switch](interface.md#components), a group named `Kind` of two buttons, `Linear` and `Jira`, the chosen one pressed (`aria-pressed`) and under the thumb. `Linear` is pressed when it opens, and the focus starts on it. Tab moves from one option to the other; choosing one keeps the focus on it.

The help line of the kind follows the switch, then the fields, in two columns and in their order: `Name | Default team`, then `API key` across both columns for Linear; `Name | Site`, `Email | Default project`, then `API token` across both columns for Jira. Below 480 px wide the dialog has one column.

- With `Linear`, the dialog reads `Create a personal Linear API key in Settings › Security & access.` and has three more fields: `Name`, `Default team` (a team key, such as `ENG`) and `API key` (a password field).
- With `Jira`, it reads `Create a Jira API token at id.atlassian.com › Security › API tokens, signed in with this email.` and has five more fields: `Name`, `Site` (such as `acme.atlassian.net`), `Email` (the Atlassian account's), `Default project` (a Jira project key, such as `ABC`) and `API token` (a password field).

The first words of the help line, `Create a personal Linear API key` or `Create a Jira API token`, are a link to the tracker's own page for creating one: `https://linear.app/settings/account/security` for Linear, `https://id.atlassian.com/manage-profile/security/api-tokens` for Jira. It opens in a new tab (`target="_blank"`, `rel="noopener noreferrer"`), with a visually hidden ` (opens in a new tab)` at the end of its name and no icon, and carries no FactoryDeck data. The help line, link included, stays the dialog's description. The link is a tab stop in document order, after `Kind` (before `Name` in the [edit dialog](#editing-a-connection)); the dialog's focus trap includes it, and the first focus does not change. Opening it changes no field and counts as no change. A Linear key needs Read and Write access: FactoryDeck reads tickets and moves them ([Closing after the merge](#closing-after-the-merge)); its lifetime is the one chosen on Linear's form. A Jira token must be created without scopes (`Create API token`, not `Create API token with scopes`): scoped tokens are not supported; its lifetime is the one chosen on Atlassian's form.

Choosing another kind keeps `Name`, empties every other field and clears every message shown; the focus stays on the option chosen. The help line and every field but `Name` fade in (`fade`, 320 ms) as the kind changes; `Name` stays still. Nothing moves under reduced motion. `Save` is enabled once the kind's fields are all filled, spaces aside; the dialog checks nothing else, and keeps what is typed as it is: the server's [refusals](#admin-routes) check the site, the email and the keys, and the server normalises them.

`Save` sends `POST /api/admin/trackers` with `{ "kind": "linear", "name", "team", "token" }`, or `{ "kind": "jira", "name", "site", "email", "team", "token" }` with the project key as `team`. While the tracker checks it, `Save` reads `Checking with Linear…` or `Checking with Jira…` and is disabled, both `Kind` options are disabled, the fields are read-only, and a second click sends nothing; the rows keep their place, even when a refresh lands meanwhile, until the answer lands. On `201` the dialog closes, the API key is dropped, and the new row shows at once at its place in the name order, before the next refresh, fading in (see [Rows that arrive and leave](#rows-that-arrive-and-leave)).

A refusal keeps the dialog open with the fields as typed, and shows the answer's message:

- under `Name` for `NAME_TAKEN` and an `INVALID_FIELD` on `name`;
- under `Site` and `Email` (Jira) for an `INVALID_FIELD` on `site` and on `email`;
- under `Default team` (`Default project` for Jira) for `NO_TEAM` and an `INVALID_FIELD` on `team`;
- under `API key` (`API token` for Jira) for `BAD_TOKEN` and an `INVALID_FIELD` on `token`;
- above the buttons for any other one (`RATE_LIMITED`, `TRACKER_UNREACHABLE`, `NO_SECRET_KEY`, `OTHER_WORKSPACE`, an `INVALID_FIELD` on `kind`…). A network error, a `401` or an answer without a message shows `Could not reach the server`, and the database's `503` `Database unreachable. Try again in a moment.`

A message under a field moves the focus to that field. `Cancel`, `Escape` or a click outside the dialog close it without asking, dropping what was typed, the API key included. The key or token field is emptied after every save and on every change of kind. A refresh of the list while the dialog is open changes none of its fields.

Each row ends with two buttons, `Edit` and `Remove`, whose accessible names carry the connection's name (`Edit acme`, `Remove acme`). Both work without `FACTORYDECK_SECRET_KEY`.

### Editing a connection

`Edit` opens the same dialog, titled `Edit <name>`, without `Kind`: the kind of a connection never changes. Under its title, the help line of the kind, with [its link](#adding-a-connection). For Linear, `Name` and `Default team` are filled from the row and `API key` is empty, with the hint `Leave empty to keep the current key`. For Jira, the dialog reads the Jira line, then `Site: acme.atlassian.net` as plain text (the site cannot be edited: add another connection for another site); `Name`, `Email` and `Default project` are filled from the row and `API token` is empty, with the hint `Leave empty to keep the current token`. The focus starts on `Name`; the link comes before it in the tab order. A field counts as changed when the value the server would store differs from the row's: the name trimmed, the email trimmed and lower-cased, the team or project key trimmed and upper-cased, the key or token once it holds more than spaces. A name that only gains spaces around it, `eng` for `ENG` or `Ada@Example.com` for `ada@example.com`, is no change. With nothing changed, `Save` is disabled.

`Save` sends `PATCH /api/admin/trackers/<id>` with only the changed fields (`name`, `team`, `token`, and `email` for Jira; never `site`), as typed; the server normalises them. While it runs the fields are read-only, a second click sends nothing, and `Save` reads `Checking with Linear…` (`Checking with Jira…`) when the team, the email or the key is sent, `Saving…` when only the name is (a rename alone does not call the tracker). The rows keep their place until the answer lands. On `200` the dialog closes, the API key is dropped, and the row shows the answer at once, at its place in the name order, before the next refresh.

A refusal keeps the dialog open with the fields as typed, and shows the answer's message as for adding: under `Name` for `NAME_TAKEN` and an `INVALID_FIELD` on `name`, under `Email` for an `INVALID_FIELD` on `email`, under `Default team` (`Default project`) for `NO_TEAM` and an `INVALID_FIELD` on `team`, under `API key` (`API token`) for `BAD_TOKEN`, `KEY_UNREADABLE` and an `INVALID_FIELD` on `token`, the field taking the focus; above the buttons for any other one, among them `DEFAULT_TEAM_IN_USE` (`Projects use the connection's default team: <names>.`, or `default Jira project` for Jira), `OTHER_WORKSPACE`, `RATE_LIMITED`, `TRACKER_UNREACHABLE` and `NO_SECRET_KEY`, `Could not reach the server` (a network error, a `401`) and `Database unreachable. Try again in a moment.` (the database's `503`).

Without `FACTORYDECK_SECRET_KEY`, `Edit` stays enabled; `API key` (`API token`) is disabled, with `Set FACTORYDECK_SECRET_KEY on the server to store tracker keys.` in place of its hint and as its description. A rename alone saves; a change of team, project or email answers `NO_SECRET_KEY`, shown above the buttons.

### Removing a connection

`Remove` asks `Remove the connection <name>?` with `Projects that use it must first switch to another tracker.`, `Cancel` (which has the focus) and `Remove` in the danger colour. `Cancel`, `Escape` or a click outside close it. While the removal runs, the button reads `Removing…` and is disabled, and the rows keep their place. On `204` the dialog closes and the row fades out (see [Rows that arrive and leave](#rows-that-arrive-and-leave)). A refusal keeps the dialog open with a message: the answer's for `CONNECTION_IN_USE` (`Projects use this connection: <names>.`), `Database unreachable. Try again in a moment.` on a `503`, and `Could not reach the server` otherwise. The page lists no projects of its own: the server refuses to remove a connection a project uses.

Once a removal answers `204` or `404`, the focus goes to `Add a connection` when it would otherwise be lost: when it was in that removal's dialog, on the removed row or its buttons, or on nothing. The rule holds for a removal cancelled while it ran and answered later. When the focus is on another control, or in another open dialog, it stays there. Without a usable `Add a connection` (the list not read yet, or the button disabled without the secret key), the focus moves nowhere. When `Add a connection` leaves the header while it holds the focus (the list read again answers `503` or `403`), the focus goes to the page title. A refusal keeps the focus in the dialog (see [Focus after a removal](interface.md#focus-after-a-removal)).

### A connection removed meanwhile

When the save or the removal answers `404` (another manager removed the connection), the dialog closes, the row disappears (fading out after a removal, at once after a save), and the list is read again at once. A refresh that lands while a dialog is open changes none of the dialog's fields.

### Rows that arrive and leave

A connection the person adds fades in (`fade`, 320 ms) the first time its row shows; a row another manager's addition brings at a refresh shows at once. A connection the person removes fades out in 320 ms: from the moment the removal succeeds its row no longer answers the pointer and is hidden from assistive technology, the focus moves at once as above, the summary follows at once, and the rows below close the gap once the fade ends. When it was the last connection, the line for no connection replaces the table once the fade ends. A row a refresh drops disappears with no motion, and nothing moves under reduced motion. The page shows no wash of [live updates](interface.md#motion).

### Leaving with unsaved changes

Leaving `/trackers` while the add dialog has any field filled (`Kind` aside), or the edit dialog has a changed field (as above), asks `Leave without saving the connection?` with `The connection you are editing is not saved.`, `Stay` and `Leave`, as on a [project's settings page](projects.md#project-settings): for an in-app link or the browser's back button, and through the browser's own prompt for a reload or a closed tab. `Stay` and `Escape` keep the dialog as it was. `Cancel` and `Escape` in the dialog itself close it without asking.

## What a connection holds

- **Kind**: `linear` or `jira`. It never changes.
- **Name**: 1 to 60 characters, stored trimmed with its letter case kept. Two connections cannot have the same name, whatever the letter case.
- **Site**: for Linear, the workspace's `urlKey` (such as `acme`), read from Linear when the connection is created. It is never typed and never changes: a key of another workspace is refused with `OTHER_WORKSPACE`. To use another workspace, add another connection. For Jira, the site's base address, such as `https://acme.atlassian.net` (see [Jira connections](#jira-connections)); it never changes either.
- **Email**: for Jira, the Atlassian account's email, stored trimmed, lower-cased and in plain text; it may appear in answers to managers, never in a log line. Linear connections have none (`null`).
- **Default team**: the team a project uses when it names no team of its own. For Linear it is a team key, such as `ENG`: a capital letter, then up to 9 capital letters or digits. For Jira it is a Jira project key, such as `ABC`, with the same pattern (no `_`). It is upper-cased before it is checked and stored.
- **API key**: trimmed, at most 512 characters, checked with the tracker, then stored encrypted. For Jira it is a classic API token, which works only with the email of the account that created it. No answer, error message or log line ever carries the key or its ciphertext.
- When the key was set and by whom, and when the connection was created.

A connection is instance-wide: every manager sees and changes every connection, and there is no limit on their number.

## The key and the secret key

The key is encrypted with `FACTORYDECK_SECRET_KEY` like [the git host tokens](projects.md#the-secret-key) (AES-256-GCM), bound to its connection: a ciphertext copied to another connection, or to a project, does not decrypt. Without a valid secret key, the list and the removal still work, and so does renaming a connection; adding one, or changing its team, its key or (for Jira) its email, answers `503` `NO_SECRET_KEY`. A key that no longer decrypts (the secret key changed) answers `422` `KEY_UNREADABLE` when the team or the email is changed without a new key: set the key again. A Jira token is stored the same way.

## The check

Adding a connection, and changing its team or its key, checks the key that will be stored (the new one, or the stored one) with the team that will be stored. FactoryDeck sends one request to Linear's GraphQL API, `https://api.linear.app/graphql`, with the key as `Authorization`: it reads the key's user, the workspace's `urlKey` and the team with the given key. It passes when Linear answers and the team exists. A refused check changes nothing.

| Answer | When                                                                                     | Message                                                       |
| ------ | ---------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| `422`  | `BAD_TOKEN`: HTTP 401, or an `AUTHENTICATION_ERROR` code                                 | `Linear refused this API key.`                                |
| `422`  | `NO_TEAM`: the key cannot read a team with that key                                      | `Linear has no team ENG that this key can read.`              |
| `422`  | `RATE_LIMITED`: HTTP 429, or a `RATELIMITED` code                                        | `Linear's rate limit is reached; try again in a few minutes.` |
| `503`  | `TRACKER_UNREACHABLE`: no answer within 10 seconds, a network error, or any other answer | `Linear did not answer.`                                      |
| `422`  | `OTHER_WORKSPACE`: the key reads another workspace than the stored site                  | `This key belongs to Linear workspace <urlKey>, not <site>.`  |

Renaming a connection alone, or sending no change, does not call Linear.

## Jira connections

A Jira connection is for a Jira Cloud site only: Jira Data Center, custom domains, OAuth and scoped API tokens are not supported. Its credentials are the Atlassian account's email and a classic API token together, created at `id.atlassian.com` › Security › API tokens; FactoryDeck never compares the email with what Jira answers. Two connections may use the same site and email; only names are unique.

The site is typed in any of these forms, letter case and spaces around it aside: `acme`, `acme.atlassian.net`, `https://acme.atlassian.net` or `https://acme.atlassian.net/`, where the name is 1 to 63 letters, digits or hyphens, starting and ending with a letter or a digit. Each is stored as `https://acme.atlassian.net`. Anything else is refused: `http://`, a port, a path, a query, or another domain such as `jira.acme.com`. The site never changes: to use another site, add another connection.

Adding a Jira connection, and changing its email, its project key or its token, checks the email and the token that will be stored (the new ones, or the stored ones) with the project key that will be stored. FactoryDeck sends, in this order and stopping at the first refusal, each with `Authorization: Basic` (the email and the token) and `Accept: application/json`, following no redirect and waiting at most 10 seconds for each:

1. `GET <site>/rest/api/3/myself`, which passes on `200` with the account's `accountId`;
2. `GET <site>/rest/api/3/project/<KEY>`, which passes on `200` with that project's `key`.

The check reads only that the account can read the project: an archived project passes. A refused check changes nothing.

| Answer | When                                                                                                                                                | Message                                                     |
| ------ | --------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| `422`  | `BAD_TOKEN`, `"field": "token"`: HTTP 401 on either request, or 403 on `/myself` (a locked account)                                                 | `Jira refused this email and API token.`                    |
| `422`  | `NO_TEAM`, `"field": "team"`: HTTP 404 or 403 on the project, or a project answering under another key                                              | `Jira has no project ABC that this account can read.`       |
| `422`  | `RATE_LIMITED`: HTTP 429 on either request; `Retry-After` is not waited for                                                                         | `Jira's rate limit is reached; try again in a few minutes.` |
| `503`  | `TRACKER_UNREACHABLE`: no answer within 10 seconds, a network error (an unknown site included), a redirect, any other status, or an unexpected body | `Jira did not answer.`                                      |

A mistyped site that Atlassian answers with a redirect, a `404` or an error page is `TRACKER_UNREACHABLE` like any other unexpected answer.

`pnpm demo` answers Jira from a fake: the site `https://example.atlassian.net`, the email `demo@example.com` and the token `jira_api_demo_factorydeck` (any other pair is `BAD_TOKEN`, any other site `TRACKER_UNREACHABLE`), with the projects `ABC` (`Alpha`) and `OPS` (`Operations`), whose issue types have the statuses `To Do`, `In Progress` and `Done`, `ABC` also with `Needs spec`, `Ready for agent`, `In Review` and `Blocked`, and the site labels `backend` and `factory`. `ABC` has three versions: `0.9` (archived, without a release date), `1.0` (released, with a past release date) and `1.1` (unreleased, with a future release date). The fake answers each ticket's links (`issuelinks`) and fix versions (`fixVersions`), and a project's versions by pages of 50. It answers each ticket's comments by pages (`GET /issue/<key>/comment`) and keeps a posted comment (`POST /issue/<key>/comment`: the ADF body, the demo account as author and the fake's current time, answering `201` with `id`, `created` and `body`). Each project has a workflow listing, for each status, the transitions available from it (`GET /issue/<key>/transitions`, each with `id`, `name` and its target `to`); `POST /issue/<key>/transitions` with one of them sets the ticket's status, its `updated` time, its `statuscategorychangedate` when the category changes, and adds a status entry to its changelog, answering `204` (`400` for a transition not available from the current status). An unknown key answers `404` on these paths. In `ABC`, every status reaches every other one. With `FACTORYDECK_FAKE_JIRA` set to a JSON file, the demo server answers Jira from that file instead, read again at each request, so a ticket edited in it shows at the next collection; a comment or a transition FactoryDeck sends is written back to the file.

`pnpm demo` answers Linear from a fake: the key `lin_api_demo_factorydeck` is accepted (any other is `BAD_TOKEN`), in the workspace `example`, with the teams `ENG` and `OPS`, each with the statuses `Backlog`, `Todo`, `In Progress`, `In Review`, `Done` and `Canceled`, `ENG` also with `Needs spec`, `Ready for agent` and `Blocked`, the project `project-web` (`Web app`) in `ENG`, the workspace label `factory` and the label `web` of `ENG`. `ENG` has three cycles: `Kickoff`, completed a week ago, the current `Search sprint`, and a future one without a name (`Cycle 3`). Its ticket `ENG-104` (`Bulk edit`) is at `Needs spec`, with a questions comment of `factory-agent` and a reply after it. The fake keeps what FactoryDeck writes while the demo runs: an answer adds a comment to the ticket and moves it to `Ready for agent`, and the next collection reads them.

The demo has the project `Example Tickets` (`github.com/example-org/example-tickets`), with its code on GitHub and its tickets on the connection `Example Linear` (team `ENG`, label `factory`). Its tickets are in each flow status and in unmapped ones, one is a bug, `ENG-110` waits on the open `ENG-102`, `ENG-111` is blocked by the done `ENG-109`, and the blockers of `ENG-112`, a ticket without the label and a ticket of `OPS`, are outside its filters and dropped. Its open pull request on `feat/eng-103-export`, with no closing line, shows on `ENG-103`.

The demo also has the project `Example Jira` (`github.com/example-org/example-jira`, without sessions), with its code on GitHub and its tickets on the connection `Example Jira` (the fake's site, email and token, default project `ABC`, no label). Its `factory.yml` sets `tracker.kind: jira`, `tracker.team: ABC` and `tracker.done: Done`, and maps `ready`, `working`, `needs_spec`, `review` and `blocked` to `Ready for agent`, `In Progress`, `Needs spec`, `In Review` and `Blocked`. Its tickets are in each flow status and in `To Do` and `Done`, `ABC-7` is a bug, `ABC-9` waits on the open `ABC-2`, `ABC-10` is blocked by the done `ABC-8`, and the blocker of `ABC-11`, `OPS-3`, is outside its project and dropped. `ABC-1`, `ABC-2` and `ABC-9` are in `1.1`, `ABC-8` in `1.0`, and `ABC-12` has both, so its milestone is `1.1`. `ABC-4` (`Filter presets`) moved from `To Do` to `Needs spec`, with a questions comment of `Factory Agent` in ADF (a paragraph with a link, then a numbered list) and a later comment of a Jira app; [answering it](features.md#jira-tickets) adds a comment and moves it to `Ready for agent` while the demo runs. Its open pull request on `feat/abc-12-export`, with no closing line, shows on `ABC-12`. `ABC-13` (`Filter feedback form`, in `In Review`) is of the issue type `Request`, whose workflow offers no transition to a status of the `done` category; its pull request on `feat/abc-13-feedback` is merged, so each collection lists it in `unclosed` of the project's tracker ([closing Jira tickets after the merge](#closing-jira-tickets-after-the-merge)).

## Admin routes

All under `/api/admin/trackers`, for managers only. The shared answers keep their bodies: `401` without a session, `403` `{ "error": "Managers only" }` for a developer, `413` for a body too large and `415` for a body that is not JSON. Every other refusal is `{ "error": "<CODE>", "message": "…" }`, with `"field"` for a field; a body that is not a JSON object is read as `{}`, and unknown fields are ignored, among them `site` and `email` in a Linear `POST`. While the database does not answer, at any step, the answer is `503` `{ "status": "unreachable", "refreshSeconds": <n> }` and nothing is stored, even after the tracker accepted the key.

A connection is answered as `{ "id", "kind", "name", "site", "defaultScope", "email", "tokenSetAt", "tokenSetBy": { "id", "name" } | null, "createdAt" }`, `email` being `null` for Linear, the times in ISO 8601; `tokenSetBy` is `null` once the account that set the key is deleted.

- `GET /api/admin/trackers` answers `200` with `{ "status": "ok", "refreshSeconds": <n>, "secretKey": <boolean>, "connections": [...] }`, every connection, sorted by name without letter case.
- `POST /api/admin/trackers` with `{ "kind": "linear", "name", "team", "token" }` checks the key, stores the connection with the workspace's `urlKey` as its site, and answers `201` with it. With `{ "kind": "jira", "name", "site", "email", "team", "token" }`, `team` being the Jira project key, it [checks the credentials](#jira-connections), stores the site's base address and the email, and answers `201`.
- `PATCH /api/admin/trackers/<id>` with any of `name`, `team` and `token` (and `email` for Jira) changes only those and answers `200` with the connection. `{}` answers it unchanged. A new key also updates when the key was set and by whom. A `site`, for either kind and whatever its value, is refused.
- `DELETE /api/admin/trackers/<id>` removes the connection and answers `204`. A connection that a project uses is kept and answers `409` `CONNECTION_IN_USE` `Projects use this connection: <names>.` with `"projects": [{ "slug", "name" }]`, sorted by name without letter case; the database refuses it too when a project chooses it during the removal.

Refusals, the first that applies winning:

1. `403` for a developer.
2. `404` `NOT_FOUND` `Not found` for an unknown id or one that is not a positive integer (`PATCH`, `DELETE`).
3. `400` `INVALID_FIELD` with its `field`, for the first invalid field in the order `kind`, `name`, `site`, `email`, `team`, `token` (`site` and `email` read only for Jira, and `site` refused in any `PATCH`):
   - `kind`: `Kind is required`, `Kind must be linear or jira` (`POST`); `The kind of a connection cannot change` for any `kind` in a `PATCH`.
   - `name`: `Name is required` (not a string, or empty once trimmed), `Name must be at most 60 characters`, `Name cannot contain a null character`.
   - `site` (Jira): `Site is required` (not a string, or empty once trimmed), `Site must be a Jira Cloud site, such as acme.atlassian.net`; `The site of a connection cannot change` for any `site` in a `PATCH`.
   - `email` (Jira): `Email is required`, `Email must be at most 254 characters`, `Email must have one @ with text on both sides`.
   - `team`: `Team is required`, `Team must be a team key: a capital letter, then up to 9 capital letters or digits`. For Jira: `Project key is required`, `Jira project keys with an underscore are not supported` (a key holding `_`), `Project key must be a Jira project key, such as ABC`. A key Jira cannot have, such as `A`, passes this step and is refused by the check as `NO_TEAM`.
   - `token`: `Token is required`, `Token must be at most 512 characters`, `Token must hold only visible ASCII characters, without spaces` (a key no HTTP header can carry is refused before Linear is called).
4. `409` `NAME_TAKEN` `Another connection is already named <name>.`, also when two saves race.
5. `409` `DEFAULT_TEAM_IN_USE` `Projects use the connection's default team: <names>.` (`Projects use the connection's default Jira project: <names>.` for Jira) with `"projects": [{ "slug", "name" }]` sorted by name, (those projects only), for a team that differs from the stored one, once trimmed and upper-cased, while projects use the connection without a team of their own; nothing changes. A change of team is allowed when every project that uses the connection names its own team.
6. `503` `NO_SECRET_KEY` `No secret key: set FACTORYDECK_SECRET_KEY`, only when a key must be encrypted or decrypted (a `POST`, a `PATCH` with `team` or `token`, or `email` for Jira), before the tracker is called.
7. `422` `KEY_UNREADABLE` `The API key cannot be decrypted: set it again.` with `"field": "token"`, when a `PATCH` without `token` finds a stored key that does not decrypt.
8. The [check's refusals](#the-check) (or [Jira's](#jira-connections)), then `OTHER_WORKSPACE` for Linear.

A connection removed while its check runs answers `404`, and nothing is stored.

## How a connection is stored

The table `tracker_connection` holds `id`, `kind` (`linear` or `jira`), `name` (unique without letter case), `site`, `default_scope`, `email` (empty for Linear; the Jira account's email, in plain text), `token_ciphertext`, `token_set_at`, `token_set_by`, `created_at` and `created_by`; the two accounts are emptied if that account is ever deleted. When a connection is created, its key was set at its creation, by its creator.

## A project's issue tracker

Each project has a tracker: its git host, as before, a Linear connection or a [Jira connection](#a-jira-tracker). With a connection, the project names its own filters: a team (a team key; without one, the connection's default team, called the **effective team**), a Linear project of that team (stored by id, with its name as Linear gives it) and an issue label name (1 to 80 characters, stored trimmed). It may also hold its own API key, which it uses instead of the connection's: trimmed, at most 512 characters, stored encrypted and bound to the project, with when and by whom it was set. The [Issue tracker section](projects.md#the-issue-tracker-section) of the project's settings page shows it, warns when it disagrees with `factory.yml`, switches the project to a Linear or Jira connection or [edits its settings](projects.md#choosing-or-editing-a-linear-tracker), and switches it back to its git host, through the routes below. With a Jira connection, the team is a Jira project key, the label a Jira label, and there is no project filter and no own key; the section shows and edits it as [a Jira tracker](projects.md#a-jira-tracker).

The project's `docs/agents/factory.yml` says which tracker its agents use, in the `tracker` keys the collection [stores](data.md#factory-settings) (`kind`, `team`, `project`, `label`, `done`), and maps each flow state to a Linear status by name with the same `issues.labels` keys as for git host labels (`ready`, `working`, `needs_spec`, `review`, `blocked`). Two flow states may name the same status. The spec and bug labels (`issues.labels.spec`, `bugs.label`) stay Linear issue labels and are not checked.

### Routes

All under `/api/admin/projects/<id>/tracker`, for managers only, with the same shared answers as the connections' routes; a project that does not exist, or an id that is not a positive integer, answers `404` `{ "error": "Not found" }`. While the database does not answer, the answer is `503` `{ "status": "unreachable", "refreshSeconds": <n> }`.

- `GET` answers `200` with `{ "status": "ok", "refreshSeconds", "connection": { "id", "name", "kind", "site" } | null, "team", "effectiveTeam", "project": { "id", "name" } | null, "label", "ownToken": { "setAt", "setBy": { "id", "name" } | null } | null, "factory", "unclosed" }`. With the git host as tracker, every field but `factory` and `unclosed` is `null`. `unclosed` lists the keys of the Jira tickets FactoryDeck [could not close after the merge](#closing-jira-tickets-after-the-merge) (`git_host_project.tracker_unclosed`, sorted as references), and is `[]` for a project on its git host or on Linear. `ownToken.setBy` is `null` once that account is removed. `factory` is `null` until the project's first successful collection, else `{ "kind", "team", "project", "label", "done", "states": { "ready", "working", "needs_spec", "review", "blocked" } }`, each the stored text or `null` (`kind: null` means the git host). It works without a secret key, and never carries a key or its ciphertext.
- `PUT` with `{ "connection": null }` sets the git host back as the tracker and clears every setting, the project's own key included. It works without a secret key and without a collection, calls no tracker, and answers `200` with the `GET` answer.
- `PUT` with `{ "connection": <id>, "team"?, "project"?, "label"?, "token"? }` checks the choice, stores it, and answers `200` with the `GET` answer. It replaces the filters: an absent or `null` `team`, `project` or `label` means none (the connection's default team, any project, any label). `team` is trimmed and upper-cased; `project` is a Linear project id. Only `token` keeps the stored own key when absent; `null` removes it and a string replaces it. The own key stays when the connection or the filters change. Unknown fields are ignored.

Refusals of `PUT`, the first that applies winning. Every one is `{ "error": "<CODE>", "message": "…" }`, with `"field"` for a field:

1. `403` for a developer.
2. `404` `{ "error": "Not found" }` for the project.
3. `400` `INVALID_FIELD` with its `field`, in the order `connection`, `team`, `project`, `label`, `token` (a body that is not a JSON object has no `connection`). When `connection` is the id of a Jira connection, `team`, `project`, `label` and `token` follow [the Jira rules](#a-jira-tracker) instead; otherwise, even for an id that names no connection:
   - `connection`: `Connection must be null or the id of a connection` (missing, or neither `null` nor a positive integer).
   - `team`: `Team must be text or null`, `Team is required` (empty once trimmed), `Team must be a team key: a capital letter, then up to 9 capital letters or digits`.
   - `project`: `Project must be the id of a Linear project, of 1 to 200 characters, or null`.
   - `label`: `Label must be text of 1 to 80 characters, or null` (counted once trimmed).
   - `token`: `Token must be text or null`, then the connections' `token` messages.
4. `404` `CONNECTION_NOT_FOUND` `No connection has this id.` with `"field": "connection"`, also for a connection removed while the check runs.
5. `409` `NOT_COLLECTED` `Collect the project once before choosing its tracker.`, when no `factory.yml` is stored yet.
6. `409` `JOBS_RUNNING` `Wait for the project's queued and running jobs to end.`, when the tracker would change while the project has a queued or running job. It is checked again when saving, under the collection lock, so a job queued during the check is seen. It is the only refusal of `{ "connection": null }` besides `403`, `404` and `400`.
7. `503` `NO_SECRET_KEY` `No secret key: set FACTORYDECK_SECRET_KEY`.
8. `422` `KEY_UNREADABLE` `The API key cannot be decrypted: set it again.` with `"field": "token"`, for the project's own key or the connection's, whichever the project would use (always the connection's for a Jira connection).
9. The check's refusals, below.

### Options read from Linear

`GET /api/admin/projects/<id>/tracker/options?connection=<id>&team=<key>`, for managers only, reads from Linear the lists a manager picks the project's filters from. It answers `200` with `{ "teams": [{ "key", "name" }], "projects": [{ "id", "name" }], "labels": [{ "name" }], "states": [{ "name", "type" }] }`: every team the key reads, and the Linear projects, the issue labels (of the team and of the workspace) and the workflow states (`type` as Linear gives it, such as `started`) of the team. `team` is trimmed and upper-cased; without it, the team is the connection's default team. The key is the one the project would use with that connection: its own key if set, else the connection's. It works for a project not collected yet.

Each list follows Linear's pages of 250, up to 1,000 items, and is cut there without an error; each is sorted by name without letter case. FactoryDeck sends one request per page, each with the connections' 10-second limit. The route only reads: it stores nothing and never changes the project's tracker.

Refusals, the first that applies winning, with the bodies of `PUT`:

1. `403` for a developer.
2. `404` `{ "error": "Not found" }` for the project.
3. `400` `INVALID_FIELD`: `connection` missing or empty, `Connection is required`; then `team` with the messages of `PUT` (`Team is required`, `Team must be a team key: …`, or the Jira messages when `connection` is the id of a Jira connection).
4. `404` `CONNECTION_NOT_FOUND`, for a `connection` that is not a positive integer or no connection.
5. `503` `NO_SECRET_KEY`.
6. `422` `KEY_UNREADABLE` with `"field": "token"`.
7. `BAD_TOKEN`, `RATE_LIMITED` and `503` `TRACKER_UNREACHABLE`, as for [the check](#the-check), then `NO_TEAM` `Linear has no team QA that this key can read.`

While the database does not answer, the answer is `503` `{ "status": "unreachable", "refreshSeconds": <n> }`.

### The project check

The check uses the key the project would use: the `token` sent, else its own key, else its connection's. Its `factory.yml` is the `tracker` settings the last collection read, even a collection that then failed: after `factory.yml` moves from one tracker to the other, the next collection fails on the drift but stores what it read, and the project can then switch to the new tracker. In this order, stopping at the first refusal, each answering `422` unless said otherwise:

1. `factory.yml` sets `tracker.kind` to `linear`, else `FACTORY_NOT_LINEAR` `docs/agents/factory.yml does not set tracker.kind to linear.`
2. When `factory.yml` sets `tracker.team`, it is the effective team, both upper-cased, else `TEAM_MISMATCH` `docs/agents/factory.yml sets tracker.team to OPS, not ENG.`
3. When `factory.yml` sets `tracker.label`, the chosen label is exactly that label, else `LABEL_MISMATCH` `docs/agents/factory.yml sets tracker.label to <name>, not <name>.` (`not no label.` when none is chosen).
4. FactoryDeck then sends one request to Linear, with the connections' 10-second limit, and its refusals are those of [the check](#the-check): `BAD_TOKEN`, `RATE_LIMITED` and `503` `TRACKER_UNREACHABLE`.
5. The effective team exists, else `NO_TEAM` `Linear has no team ENG that this key can read.`
6. The chosen project, if any, belongs to that team, else `NO_PROJECT` `Linear team ENG has no project <id>.`
7. When `factory.yml` sets `tracker.project`, the chosen project's name is exactly that name, else `PROJECT_MISMATCH` `docs/agents/factory.yml sets tracker.project to <name>, not <name>.` (`not no project.` when none is chosen).
8. The chosen label, if any, is a label of that team or of the workspace, named exactly so, else `NO_LABEL` `Linear has no label <name>.`
9. Each flow state's status name, and `tracker.done` when set, is a status of the team, named exactly so, else `MISSING_STATES` `Linear team ENG has no status for: Needs spec, Blocked.` (each name once) with `"missing": [{ "key", "name" }]`, `key` being the flow state's key or `done`.

A refused check changes nothing.

### A Jira tracker

A project on a Jira connection stores no new column: `tracker_team` holds a Jira project key (empty for the connection's default Jira project, its `default_scope`), `tracker_label` a Jira label, and `tracker_project_id`, `tracker_project_name` and the own key's three columns stay empty. FactoryDeck reads Jira with the connection's email and API token only; to read Jira as another account, add another connection. Saving a Jira tracker removes the own key the project kept from a Linear tracker. Switching between a Linear and a Jira connection is a [tracker change](#a-tracker-change). The project's [Issue tracker section](projects.md#a-jira-tracker) shows a Jira tracker and lets a manager choose or edit one.

`PUT` with `{ "connection": <id of a Jira connection>, "team"?, "label"? }` reads the body with these `400` `INVALID_FIELD` messages, the first invalid field winning in the order `connection`, `team`, `project`, `label`, `token`:

- `team`: `Team must be text or null`; once trimmed and upper-cased, `Project key is required` (empty), `Jira project keys with an underscore are not supported`, `Project key must be a Jira project key, such as ABC`. A key Jira cannot have, such as `A`, passes here and is refused by the check as `NO_TEAM`.
- `project`: anything but `null` or absent, `Jira trackers have no project filter`.
- `label`: `Label must be text of 1 to 80 characters, or null`, then `Jira labels cannot contain spaces` (any whitespace once trimmed).
- `token`: `Token must be text or null`, and any text `Jira trackers use their connection's email and API token`.

The check of a Jira tracker, in this order, stopping at the first refusal, each answering `422` unless said otherwise:

1. `factory.yml` sets `tracker.kind` to `jira`, else `FACTORY_NOT_JIRA` `docs/agents/factory.yml does not set tracker.kind to jira.`
2. When `factory.yml` sets `tracker.team`, it is the effective Jira project key, both upper-cased, else `TEAM_MISMATCH` `docs/agents/factory.yml sets tracker.team to OPS, not ABC.`
3. When `factory.yml` sets `tracker.label`, the chosen label is exactly that label, else `LABEL_MISMATCH` (as for Linear).
4. When `factory.yml` sets `tracker.project`, `PROJECT_MISMATCH` `docs/agents/factory.yml sets tracker.project, which Jira trackers do not use.`
5. FactoryDeck sends `GET <site>/rest/api/3/project/<KEY>/statuses` (the effective key, upper-cased and URL-encoded), as the [Jira connections](#jira-connections) send their requests. A `404` or a `403` is `NO_TEAM` `Jira has no project ABC that this account can read.`; a `401` `BAD_TOKEN`, a `429` `RATE_LIMITED`, and no answer within 10 seconds, a network error, a redirect, any other status or a body that is not a list of issue types with their statuses `503` `TRACKER_UNREACHABLE`, with the Jira connections' messages.
6. Each flow state's status name, and `tracker.done` when set, is a status of the Jira project for at least one of its issue types (sub-tasks included), named exactly so, else `MISSING_STATES` `Jira project ABC has no status for: Needs spec, Blocked.` with `"missing": [{ "key", "name" }]`. Without `tracker.done`, no done status is looked for: a ticket counts as done when its status is of Jira's `done` category.

The check never looks a label up: Jira labels exist only once a ticket carries one, so a label no ticket carries yet saves, and there is no `NO_LABEL` for Jira. The spec and bug labels are not checked either.

`GET /api/admin/projects/<id>/tracker/options` with a Jira connection answers the same shape, read with the connection's email and API token (never an own key the project still stores):

- `teams`: the Jira projects the account can read, from `GET <site>/rest/api/3/project/search?startAt=<n>&maxResults=100&orderBy=key` (live projects only, not archived or trashed ones), as `{ "key", "name" }`; a key with an underscore is left out, since `PUT` would refuse it. Two projects with the same name are ordered by key.
- `projects`: always `[]`.
- `labels`: the site's labels, from `GET <site>/rest/api/3/label?startAt=<n>&maxResults=1000`, as `{ "name" }`.
- `states`: the statuses of the Jira project `team` names (default: the connection's default Jira project), from its `/statuses` request above, as `{ "name", "type" }`, `type` being the status category's key (`new`, `indeterminate` or `done`). A status of several issue types is listed once, with the category of its first appearance.

The requests go in that order, stopping at the first refusal. Each paged list follows Jira's pages until `isLast`, moving `startAt` by the number of items received, up to 1,000 items, cut there without an error. The refusals are `BAD_TOKEN`, `RATE_LIMITED` and `TRACKER_UNREACHABLE` as in the check (a `403` or `404` of a list is `TRACKER_UNREACHABLE`), then `NO_TEAM` for the statuses.

A project on a Jira connection is collected from Jira: its tickets show on every page as issues do, with their key (`ABC-123`) as reference and their mapped Jira status as flow label, their `Blocks` links as blockers (the `Waiting on` badge, the `Blocked by` line and the dispatch's wait for blockers) and one of their fix versions as milestone (the Jira project's versions are its milestones, for the milestone filter of the lists and `Only this milestone`), read as [Jira tickets](data.md#jira-tickets) says, with the connection's email and API token; whatever `factory.yml` says, that token is never sent to Linear. Only the blocked ticket's own links are read, and only blockers that are tickets of the project are kept; sprints, epics and components are not read. Its pull or merge requests close the tickets they name, as [Pull requests of a Jira ticket](#pull-requests-of-a-jira-ticket) says. FactoryDeck writes to Jira only to [answer spec questions](features.md#jira-tickets) and to close merged tickets: their questions are read from the ticket's comments, and an answer posts a comment and moves the ticket to the ready status by a transition; after each collection, a ticket a merged request closes is moved to a done status by a transition, as [Closing Jira tickets after the merge](#closing-jira-tickets-after-the-merge) says. Its jobs wait for a runner that advertises `jira`, which the FactoryDeck runner does when `JIRA_EMAIL` and `JIRA_API_TOKEN` are set ([claiming a job](runners.md#claiming-a-job)).

### Jira comments

FactoryDeck reads and writes Jira comments as plain text, never storing ADF (Atlassian Document Format), for the [spec questions and answers](features.md#jira-tickets).

- Reading (`adfToText`): blocks are separated by one blank line, a heading gives its text alone, a hard break a line break; a link whose address differs from its text reads `text (address)`, and other marks (bold, code, colours…) keep their text; bullet items start with `- `, numbered items with `1. `, `2. `… from the list's start, a nested list and an item's further lines indented by two spaces per level; a code block is fenced with three backticks and its language; quoted lines start with `> `; a rule reads `---`; a table gives one row per line, cells joined by `|`; a mention, emoji or status gives its text, a date its `YYYY-MM-DD` day in UTC, a card its address; media give nothing, any other node its children's text (a block among them stays apart by one blank line); nodes nested deeper than 100 levels give nothing; trailing spaces and repeated blank lines are dropped.
- Writing (`adfFromText`): each block of lines separated by blank lines becomes a paragraph, its lines joined by hard breaks, and each `http://` or `https://` address (to the next space, without a final `.`, `,`, `;`, `:`, `!`, `?`, `>`, `"`, `'`, nor a final `)` or `]` that the address does not open itself) becomes a link; every other character, Markdown included, is kept as text.

### A tracker change

A `PUT` whose connection, effective team, Linear project or label differs from what is stored is a tracker change; switching to the git host is one too. A change of the own key alone, or a `PUT` of the same settings (naming the default team included), is not. A tracker change, in the same save, removes the project's collected issues, milestones and blockers, empties its list of [Jira tickets it could not close](#closing-jira-tickets-after-the-merge), clears when it was last read (the next collection reads it in full) and its automatic build milestone (`auto_milestone`), and counts the change in `tracker_changes`. Its pull or merge requests and its ended jobs stay; that full read gives each pull or merge request the issues it closes again, the new tracker's way ([Linear](#pull-requests-of-a-linear-ticket), [Jira](#pull-requests-of-a-jira-ticket)). A change of the effective team rewrites no stored rule: the [built-in work item rules](roles-and-work-items.md#built-in-work-item-rules) follow the new team at the next request. Jobs of a project with a connection go only to runners that can take its kind of tracker, `linear` or `jira` ([claiming a job](runners.md#claiming-a-job)). A collection that started before the change saves nothing for the project, so it cannot bring back the old tracker's issues.

A connection a project uses cannot be removed (`CONNECTION_IN_USE`), and its default team cannot change while a project uses it without a team of its own (`DEFAULT_TEAM_IN_USE`).

### Reading Linear tickets

A project on a Linear connection is collected from Linear: its tickets show on every page as issues do, with their identifier (`ENG-123`) as reference, their mapped Linear status as flow label, their cycle as milestone and their `blocks` relations as blockers (the `Waiting on` badge and the `Blocked by` line). A Linear label named like a mapped status (compared trimmed and without letter case) is ignored: only the status gives a ticket its flow state, and the names ignored show in the `ignoredLabels` of `GET /api/features/<reference>`. [Data and collection](data.md#linear-tickets) says what is read, how a status becomes a flow state, how cycles and blockers are read, the settings drift that fails a run, and the banner line of a failed read.

The spec questions of a ticket at `Needs spec` are read from its Linear comments, and a person's answer is posted as a Linear comment that moves the ticket to the project's ready status: see [Linear tickets](features.md#linear-tickets) of the spec questions and answers. The [Questions block](features.md#answer-spec-questions) then links the comment with `Open in Linear ↗`.

### Pull requests of a Linear ticket

A pull or merge request of a project on a Linear connection closes the tickets it names, read from what the git host already gives (Linear is never called for it, and its GitHub integration is not needed):

- its head branch: each key of the effective team that is a whole segment, between the start, the end, `/`, `-` or `_`, in any letter case, in order: `feat/ENG-123-export`, `alice/eng-123-export` and `eng-123` name `ENG-123`, `feat/ENG-1-ENG-2` names `ENG-1` then `ENG-2`, and `feat/ENG-1234x`, `feat/xENG-12` and `feat/ENG_5` name nothing;
- its body or description: each key of the effective team, in capitals, after a closing keyword, with the rules of `Closes #<n>` ([Collection](data.md#collection)): `Closes ENG-123`, `fixes: ENG-9` and `RESOLVED ENG-4` name a ticket; each key needs its own keyword, so `Closes ENG-1, ENG-2` names only `ENG-1`. `Refs ENG-12` names nothing.

A key counts only when, upper-cased, it is a [key reference](data.md#what-is-stored) (`feat/eng-0123-x` names nothing); a key of another team is ignored. The request keeps each ticket once, branch first, at most 50. On such a project the issues the git host says a request closes and its `Closes #<n>` lines are not read. The ticket's page, its board row, its stage and every answer then find the request as they find an issue's: [a tracker change](#a-tracker-change) recomputes them at the next collection. A session on `alice/eng-123-export` still gets no [work item](roles-and-work-items.md#work-items) from its branch: work items compare keys exactly.

### Pull requests of a Jira ticket

A pull or merge request of a project on a Jira connection closes the tickets it names with the [Linear rules](#pull-requests-of-a-linear-ticket), the effective Jira project key (the project's own, else the connection's default, read at each collection) taking the place of the team key. Jira is never called for it, and neither Jira's GitHub or GitLab integration nor its development panel is needed or read:

- its head branch: `feat/ABC-123-export`, `alice/abc-123-export` and `abc-123` name `ABC-123`, `fix/ABC-7` names `ABC-7`, `feat/ABC-1-ABC-2` names `ABC-1` then `ABC-2`, and `feat/ABC-1234x` and `feat/xABC-12` name nothing. A key with digits works the same (with the key `AB2`, `feat/ab2-5` names `AB2-5`), and keys that share a prefix stay apart (with the key `AB`, `feat/ABC-12` names nothing);
- its body or description: `Closes ABC-123`, `fixes: ABC-9` and `RESOLVED ABC-4` name a ticket; `Closes ABC-1, ABC-2` names only `ABC-1`. A link to the ticket (`Closes https://acme.atlassian.net/browse/ABC-12`, `Closes [ABC-12](…)`) names nothing: only a bare key counts.

A key of another Jira project (`OPS-3`) is ignored. A key of the project that names no collected ticket (outside the label filter, deleted, not read yet) is kept, and no page shows the request until a ticket with that key is stored. On such a project the issues the git host says a request closes and its `Closes #<n>` lines are not read; the ticket's page, its board row, its stage and every answer find the request as they find an issue's.

### Closing after the merge

On a project with a Linear connection, a ticket whose pull or merge request is merged ends in a done status without anyone moving it, whether or not Linear's own GitHub integration is installed, as GitHub closes an issue whose pull request says `Closes #12`. Right after each successful collection of the project, in the server's collection and in `pnpm collect` alike (the demo's fake Linear included), FactoryDeck reads what it just stored and selects each ticket that:

- is stored as open;
- is [closed by](#pull-requests-of-a-linear-ticket) at least one stored merged pull or merge request, whatever branch it was merged into;
- has no close or reopen event later than the latest merge time of those requests (its merge time, else its last update).

A ticket a person reopens after the merge is therefore left open: it is not closed again for that merge. At most 20 tickets are attempted per project and run, failures included: the most recently merged first, then the highest key (`ENG-12` before `ENG-9`); the others wait for the next runs.

Just before moving them, one request reads the team's statuses and one reads the live status of the selected tickets. A ticket already in a `completed`, `canceled` or `duplicate` status, or already in the target status, is skipped, so a ticket Linear's integration or a skill closed first is not touched; a ticket Linear no longer returns (archived, deleted, or moved to another team) is skipped too. The target status is `tracker.done` of the project's `factory.yml` when it is set, matched by its exact name; otherwise the team's `completed` status that comes first in the team's order. Each ticket is moved with one `issueUpdate`, under the identity of the key the project uses, 30 seconds per request. A pass sends at most 22 requests per project and run (the statuses, the live read, 20 moves), which do not count toward the 400 requests of a collection. A successful move changes nothing stored: the next collection reads the new status, and the ticket's stage is already merged.

A failed move fails neither the collection nor the other tickets, and is tried again at the next collection. A `401` or `AUTHENTICATION_ERROR`, a `FORBIDDEN`, a `429` or `RATELIMITED`, a timeout or no answer stops the project's pass for the run. A failure of the statuses or of the live read fails every selected ticket. When `tracker.done` names a status the team does not have (renamed since the collection checked it), each move fails with `Linear team ENG has no status <name>.`. Nothing shows on screen: each failed ticket logs one server line, `Could not close ENG-123 of <project slug>: <message>`, with the messages of a [failed Linear read](data.md#linear-tickets) and never the key; `pnpm collect` prints it on stderr and keeps its exit code. A database error during the pass stops it for the run and logs one line instead, `Could not close the Linear tickets of <project slug>: <message>`, the same way; the project's collection still counts as successful. The pass is skipped for a project removed since its run started, whose tracker changed ([a tracker change](#a-tracker-change)), or whose key (its own, else its connection's) was changed or removed. There is no setting to turn it off.

#### Closing Jira tickets after the merge

On a project with a Jira connection, the pass runs at the same place, selects the tickets with the same rules and in the same order (the most recently merged first, then the highest key), and is skipped in the same cases, the connection's email or API token changing in place of the key (its email, or the time its token was set, differs from the one read when the run started). The tickets FactoryDeck could not close at an earlier pass (`unclosed` below) come after all the others, in that order; at most 20 tickets are attempted per project and run, failures included, taken from that order, so a workflow that cannot close a ticket never keeps newer merges from being tried.

For each ticket, in that order, one request reads its live status and the transitions its workflow offers to the connection's account: `GET /rest/api/3/issue/ABC-45?fields=status&expand=transitions`. A ticket already in a status of the `done` category, or already in the target status, is skipped; so is a ticket Jira answers under another key (moved to another Jira project), which the next collection removes from the stored tickets. The target is the first listed transition to `tracker.done` of the project's `factory.yml`, matched by its exact name, when it is set; otherwise the first listed transition to a status of the `done` category. FactoryDeck performs it with `POST /rest/api/3/issue/ABC-45/transitions`, with the connection's email and API token, 30 seconds per request; it never edits a workflow and fills no field of a transition screen. A pass sends at most 40 requests per project and run (a read and a move per ticket), which do not count toward the 400 requests of a collection. A successful move changes nothing stored but the list below: the next collection reads the new status.

When no listed transition matches, the ticket stays open, nothing is logged, and its key goes on the project's unclosed list, `git_host_project.tracker_unclosed`, which [`GET /api/admin/projects/<id>/tracker`](#routes) answers as `unclosed`, so a manager knows which workflow to fix: the project's [Issue tracker section](projects.md#a-jira-tracker) names them in a warning. The next collection selects it again and tries again. At the end of each pass, the list holds, sorted as references, the tickets attempted in this pass that no transition could close, and the tickets of the previous list the pass still selected but did not attempt (beyond the 20, or after the pass stopped). A ticket moved, skipped, no longer selected, or failed for another reason leaves it. The pass writes it only while the project's tracker is the one the run started with; a skipped pass and a failed collection leave it as it is, and a [tracker change](#a-tracker-change) empties it.

A failed move fails neither the collection nor the other tickets, and is tried again at the next collection. A `401`, a `403`, a `429`, no answer within the 30 seconds, a network error, a `5xx` or a read that cannot be read stops the project's pass for the run; the ticket whose request got it is then counted as not attempted. Any other answer (a `404`, a `400` from a transition whose screen requires a field, a `409`, a redirect) fails only that ticket. Each failed ticket logs one server line, `Could not close ABC-45 of <project slug>: <message>`, with the messages of [answering a Jira ticket](features.md#jira-tickets) (`Jira has no ticket ABC-45.`, `Jira refused the request: <reason>.`…; a redirect gives `Jira did not answer.`) and never the email or the token; `pnpm collect` prints it on stderr and keeps its exit code. A database error during the pass stops it and logs `Could not close the Jira tickets of <project slug>: <message>` instead. Nothing shows on screen.

### How a project's tracker is stored

The table `project` holds `tracker_connection_id` (the connection, or none for the git host; a connection a project uses cannot be deleted), `tracker_team`, `tracker_project_id` and `tracker_project_name` (both set or both empty), `tracker_label`, the own key's `tracker_token_ciphertext`, `tracker_token_set_at` and `tracker_token_set_by` (emptied if that account is ever deleted), and `tracker_changes`, how many tracker changes it had. Every `tracker_*` column but `tracker_changes` is empty with the git host as tracker. No key format is checked in the database.
