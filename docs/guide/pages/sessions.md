# Sessions

The Sessions page lists the sessions of every coding agent (Claude Code and Codex), grouped by what they are doing now. Open one to see its sub-agents, skills, tokens and frictions.

## What you see

### The list

- The header: `<n> sessions` for the period, project and state.
- A strip of the three states, each with its count:
  - **Working**: the agent is in the middle of a turn and wrote something recently.
  - **Waiting for you**: the agent ended its turn and waits for a person.
  - **Inactive**: nothing was written for a while (30 minutes by default; the instance's administrator can change it).
- The sessions, under one heading per state: `Working`, `Waiting for you`, `Inactive`. `Inactive` starts folded. A working session has a pulsing dot before its title.
- Columns: `Title` (with the project under it when you look at all projects), `Agent` (only when the sessions come from more than one agent), `Work item` (the issue the session works on, linked to its issue page), `Last activity`, `Duration` and `Tokens`.
- Under `Tokens`, a bar splits the session's tokens between the main thread and its sub-agents.

Rows are sorted by last activity, latest first. `Inactive` shows 50 sessions, then `Show more`. The page refreshes on its own: a session moves to its new group when its state changes.

### A session's page

- The header: the title, the state, the agent, the project, every branch the session was on, and its work item.
- **Sub-agents**: a timeline of the sub-agents, each with its description, its role and work item, when it started, how long it ran and its tokens. Each bar has the role's colour.
- **Skills**: each skill the session launched, with its launches and tokens. The rows, `No skill` included, add up to the session's tokens.
- The side panel: the session's tokens split into `Cache read`, `Cache write`, `Input` and `Output`; the issue's outcome when the session has a work item (stage, serenity, rounds); the working directory; first and last activity; and its frictions.

## What you can do

- Choose the period and the project at the top (see [Concepts](../concepts.md)). The period picks sessions by their last activity; a row's figures always cover the whole session.
- Press a state in the strip to show only that group. Press it again to show them all.
- Fold or open a group by its heading. The page remembers your choice.
- Open a session from its title.
- On a session's page, open a skill's page, a sub-agent's issue, or `Frictions` to see the session's frictions over its whole life.
- `← Sessions` goes back to the list, keeping the project and period.

## How to read the figures

| Figure                       | What it means                                                                               |
| ---------------------------- | ------------------------------------------------------------------------------------------- |
| State counts                 | Sessions of the period and project in each state, whatever state you selected.              |
| Duration                     | Time from the session's first record to its last.                                           |
| Tokens                       | Every token of the session, sub-agents included: input, output, cache write and cache read. |
| Main thread / Sub-agents bar | How the session's tokens split between its own conversation and the sub-agents it started.  |
| Sub-agent tokens             | The tokens of that sub-agent alone.                                                         |
| Skill tokens                 | The tokens spent while that skill was the current one (see [Skills](skills.md)).            |
| Frictions (session page)     | Tool errors and stop blocks of the session since it started.                                |

## See also

- [Frictions](frictions.md)
- [Skills](skills.md)
- [Features](features.md): the issue page lists its sessions.
- [Concepts](../concepts.md): sessions, threads, roles and work items.
