# Sessions

`/sessions` lists the sessions of every coding agent; `/sessions/<id>` shows one, with its sub-agents and skills. Sub-agents are not rows of the list.

## Session states

- **Working**: the last turn has not ended ([Data](data.md#claude-code)) and the last record is less than `FACTORYDECK_INACTIVE_AFTER_MINUTES` old (default 30). A long command that writes nothing stays `Working` until then.
- **Waiting for you**: the last turn has ended and the last record is less than that old.
- **Inactive**: the last record is older, whatever the turn.

## Session list

The header `Sessions` says `<n> sessions` (`1 session`) for the period, project and state. The period selects sessions by their last activity; a row's figures always cover the whole session, sub-agents included, so they match its page.

- Under the header, a strip of the three [states](#session-states): `Working`, `Waiting for you`, `Inactive`, each with its state dot and the count of sessions of the period and project in that state, whatever state is selected. It shows from the first paint, without counts until they arrive, and stays with its last counts while the list reloads or when the database does not answer (the unreachable message then shows under it). Pressing a state shows only that group and sets the `state` URL parameter to `working`, `waiting` or `inactive`; pressing it again removes it. An empty, unknown or differently cased `state` selects none; repeated, the first counts.
- The table groups its rows under a header row per state, in the order `Working`, `Waiting for you`, `Inactive`, each with its state dot and count; a group without a session is left out. Groups fold and open under the [shared rule](navigation.md#grouped-lists): `Inactive` starts folded, even when it is the only group, `Working` and `Waiting for you` start open, and each choice is remembered under `factorydeck.sessions.groups`. A selected state's group always shows its rows.
- Columns: `Title` (linked to the session; without a title, the first 8 characters of its id, or `Codex session <id>` for Codex), `Agent` (`Claude Code` or `Codex`, only when the period and project hold sessions of more than one agent), `Project` (only with `All projects`), `Work item` (`#<n>` linked to its issue page, `—` without), `Last activity`, `Duration` (first to last record), `Tokens`.
- Inside each group, rows are sorted by last activity, most recent first.
- The `Working` state badge (on the [session page](#session-page)) has a dot that pulses slowly (`fd-pulse`, every 2 s; still under reduced motion). The state dots of the strip and of the group header rows do not pulse.
- Every `Working` and `Waiting for you` session of the period and project shows. `Inactive` shows 50 rows, then `Show more`, at the end of the open group, adds 50, up to 500; its header and the strip still count every inactive session. The revealed rows start again from 50 when the period, the project or the state changes, and stay through the automatic refresh.
- The automatic refresh moves a session to its new group; a group that becomes empty disappears, and the folded choices stay.
- With no match, including a selected state without a session: `No sessions match these filters.` under the strip.

## Session page

The back link `← Sessions` keeps the project and period. The title, then a line with its state, its agent tag, its project, every branch it was on (comma-separated, in the order each first appeared, `—` with none) and `Work item #<n>` linked to its issue page. An unknown id shows `Session not found.`

- `Sub-agents <k>`: description, role, work item, start, duration, tokens, sorted by start; `No sub-agents.` without.
- `Skills`: each skill launched in the session, linked to its [skill page](skills.md#skill-page) (`/stats/skills/<name>`, with the project and period), with its launches and tokens; left out without a skill. Its rows, `No skill` included, add up to the session's tokens.
- The aside: `Tokens, sub-agents included` with the total and its split into `Cache read`, `Cache write`, `Input`, `Output`; when the session has a work item, its [outcome](outcomes.md) (stage, serenity, rounds); `Working directory`, `First activity`, `Last activity`; and `Frictions`, the session's frictions over its whole life, linking to `/frictions?session=<id>&period=all`, or `None`.

## API

`GET /api/sessions?period=<period>&tz=<tz>&project=<slug>&state=<state>&limit=<n>` answers `{ "status": "ok", "refreshSeconds": <s>, "list": … }`. `period` and `tz` are required; `project` keeps one project; `state` (`working`, `waiting` or `inactive`) keeps one state; `limit`, from 1 to 500 (50 by default), is the number of inactive sessions returned. `list` holds:

- `sessions`: every working and waiting session of the selection, plus the `limit` most recent inactive ones, in one array sorted by last activity, most recent first, ties by id. With `state=working` or `state=waiting`, `limit` has no effect.
- `total`: the sessions of the period, project and state, all of them whatever the `limit`.
- `counts`: `working`, `waiting` and `inactive`, the sessions of the period and project in each state, whatever `state` and `limit`.
- `agents`, the agents of the period and project, and `projects`, the known projects with their names.

Each session of `sessions`, the session of `GET /api/sessions/<id>` and each of its `subAgents` give their [work item](roles-and-work-items.md#work-items) twice: `workItem`, its number (`12`), `null` for a key reference and with no work item, and `workItemReference`, its [reference](data.md#what-is-stored) (`"12"`, `"ENG-123"`), `null` with no work item. Their `issue` is `null` with no work item, and `{ "status": "not-collected" }` for a key reference whose issue was not collected. The pages read `workItemReference`: a session row, the session page and its sub-agents show `#12`, or a key reference as it is (`ENG-123`), linked to its issue page.

Each session of `sessions` also has `threadTokens: { "mainThread": <n>, "subAgents": <n> }`, whole numbers of tokens (the four kinds added, as `tokens`). `subAgents` is the tokens of the calls stored in a sub-agent's log (Claude Code sub-agents, and Codex sub-agents at any depth), `mainThread` the tokens of the calls stored in the main log; roles, markers and work items do not move a call from one to the other. Like `tokens`, the split covers the whole session, whatever the `period`, `state`, `project` and `limit`, and the two parts always add up to `tokens`: a session with no sub-agent call has `subAgents: 0`, one with only sub-agent calls has `mainThread: 0`, one with no call has `0` and `0`. `GET /api/sessions/<id>` has no `threadTokens`: its `subAgents` give the same split.

Invalid parameters (an unknown period or time zone, another `state`, a `limit` that is not a whole number from 1 to 500) answer `400`. When the database does not answer: `503` with `{ "status": "unreachable", "refreshSeconds": <s> }`.
