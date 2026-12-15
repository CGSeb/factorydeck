# Skills

The Skills view of [Stats](stats.md) shows which skills the agents launch and where the tokens of skill sessions go. Use it to spot a skill that costs more than it should.

## What you see

### The list

- The header of Stats, with `Skills` as the current view and the period pills.
- A summary: `<k> skills launched <n> times · <t> tokens in skill sessions`.
- **Where the tokens of skill sessions go**: a bar split into one segment per skill, as wide as its share of the skill tokens.
- A table, sorted by tokens: `Skill`, `Launches`, `Sessions`, `Tokens per launch` and `Tokens`. The last row, `No skill`, holds every call made outside a skill.

Skill launches are read from Claude Code logs only.

### A skill's page

- The skill's name, then three figures: `Launches`, `Tokens` and `Per launch`.
- `Launches per day` (per hour for `Today`).
- **Sessions that launched it**: each session with its project (when you look at all projects), the skill's launches and its tokens in that session.

## What you can do

- Choose the period and the project at the top (see [Concepts](../concepts.md)).
- Open a skill's page from its name.
- From a skill's page, open a session that launched it, or go back with `← Skills`.
- A [session page](sessions.md) also lists its skills and links to their pages.

## How to read the figures

Every API call belongs to exactly one skill, or to `No skill`, so the totals add up. A call belongs to the latest skill launched in its thread, until the person types a new prompt or another skill starts. A sub-agent started during a skill counts for that skill, unless it launches its own.

| Figure                   | What it means                                                         |
| ------------------------ | --------------------------------------------------------------------- |
| Launches                 | How many times the skill was started in the period.                   |
| Sessions                 | Sessions that launched it at least once.                              |
| Tokens                   | Tokens of every call that belongs to the skill, sub-agents included.  |
| Tokens per launch        | Tokens divided by launches: the average cost of one run of the skill. |
| Tokens in skill sessions | Tokens of every skill row, `No skill` left out.                       |
| `No skill`               | Calls made while no skill was current.                                |

The tokens by role are in the overview's `Where the tokens went` dialog (see [Overview](overview.md)).

## See also

- [Stats](stats.md)
- [Sessions](sessions.md)
- [Overview](overview.md)
