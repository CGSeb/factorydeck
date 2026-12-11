# Skills

The `Skills` view of [Stats](stats.md#views), `/stats/skills`, shows which skills the agents launch and what they use. The tokens by role are in the overview's `Where the tokens went` dialog ([Overview](overview.md)).

## Skill attribution

Each API call belongs to exactly one skill, or to `No skill`, so totals add up.

- A call of a thread belongs to the most recent skill launched in that thread when no user prompt and no other skill launch came between them; otherwise to `No skill`. A user prompt is only one the person typed ([Data](data.md#claude-code)): a background agent finishing does not end the current skill. The prompt that types a slash skill starts that skill.
- A sub-agent started while a skill is current belongs to it, all its calls included, unless a skill is launched inside the sub-agent: its own calls then follow the same rule in its thread, starting with the parent's skill as current.
- Skill launches are read from Claude Code logs only.

## Skills view

`/stats/skills` has the header of `/stats`: the title `Stats`, the [`Stats views` links](stats.md#views) with `Skills` current, and the period pills, at the same place as on `/stats`. It has no kind filter, and a `kind` in its URL is ignored. The header says `<k> skills launched <n> times · <t> tokens in skill sessions` (singular forms for 1; the tokens of every row but `No skill`).

The list sits in one panel titled `Where the tokens of skill sessions go`, with the caption `sorted by tokens` on its right. Under the title, a 44 px share bar has one segment per skill row, in table order, `No skill` left out (as in the header's tokens): each as wide as its share of the skill tokens (6 px at least), in the colour of its rank in the list (the 8 category colours, cycling), the same colour as the square dot before the row's name. A segment of at least 8 % shows `<name> · <p>%` (whole percent); every segment has the native tooltip `<name> · <tokens> tokens · <p>%`. The bar is an image named `Tokens of skill sessions by skill: <name> <p>%, …`, with a hidden table of its values, and is left out when skill tokens total 0. Until the first answer, the view shows a skeleton of the summary line, the bar and 7 rows.

Columns: `Skill` (the name as stored, linked to its page with the period and the project), `Launches`, `Sessions`, `Tokens per launch`, `Tokens` (a bar against the largest row, in `--fd-accent-ink`; the `No skill` bar is in `--fd-stage-backlog`, a muted neutral). Sorted by tokens descending: the list has no activity date. The `No skill` row is last, muted, not linked, with `—` for launches and tokens per launch. With no launch in the period, `No skills launched in this period.` shows above the table.

## Skill page

`/stats/skills/<name>` (the name URL-encoded): the back link `← Skills` inside the header card above the name, to `/stats/skills` with the same period and project, the skill name, then three figures (`Launches`, `Tokens`, `Per launch`) beside `Launches per day` (`Launches per hour` for `Today`), each bar labelled with its count and drawn in `--fd-accent-ink`. Under them, `Sessions that launched it`: session, project (only with `All projects`), launches and tokens of the skill in it, sorted by tokens descending. The tokens are drawn as a meter against the largest row, with the amount beside it. With none: `No session launched this skill in this period.` In the sidebar, `Stats` is the current link.

Layout: the header card holds the back link, the name and the period switch. Under it, one panel shows the three figures in a 220 px column beside `Launches per day` from 768 px wide, above it below that; then the sessions panel. Until its first answer, the page shows a skeleton of 3 figures, a chart block and 6 rows.

## Old addresses

`/skills` redirects to `/stats/skills`, `/skills/<name>` to `/stats/skills/<name>`, and `/roles` (the former Roles page) to `/stats`. Each redirect replaces the history entry and keeps the query string and the hash as they are, and the skill name exactly as written in the path. The redirects work under the [welcome screen](navigation.md#welcome-screen) too.
