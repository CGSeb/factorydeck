# 0006. The serenity report is the contract with factorydeck-skills

- Status: Accepted
- Date: 2026-11-21

## Context

FactoryDeck must tell, for each issue, whether the agents merged it on their own or needed a person, and how confident the factory was. The git host alone cannot say: agents push, comment and merge with the person's own account, so who clicked merge is unknown. The factory does leave one structured trace. When `build-feature` of factorydeck-skills ships a pull request, it posts a comment with a merge score out of 100, its threshold, the review rounds and the gates.

Making the report format configurable was rejected: every project would have to describe it, and nothing else writes such a report.

## Decision

The serenity report is the contract between FactoryDeck and factorydeck-skills. Its format is the one `build-feature` writes, built into the code and not configurable: a line `## Serenity: <score>/100 (threshold <threshold>)` outside a code block, a `Review: <r> rounds` line and a `Gates:` line. Of a pull request's comments, only reports are stored (see [0002](0002-figures-not-conversations.md)). Every outcome that involves a person is derived from reports, labels and merges when read (see [0005](0005-derived-state-computed-on-read.md)).

## Consequences

- The report that counts for an issue is the latest one, by comment time, of the merged pull request that closes it; with none merged, of the most recently updated open one.
- A report refuses the merge when its score is below its threshold, a gate failed, or the project turns off `build.auto_merge` in `factory.yml`.
- `Merged by a person`: the counted report of the merged pull request refused the merge. `Merged after a person`: an earlier report refused it for its score or gates, or the issue carried the needs-spec label before the merge. Otherwise `Merged`, the only stage that counts as merged without a person.
- A stop starts at a report refusing for its score or gates and lasts until the next report, the merge or the close.
- A change of the report format in factorydeck-skills is a breaking change for FactoryDeck: both must move together, and old comments must keep parsing.
- FactoryDeck cannot see a person's help that leaves no report, label or reopening. It gives up knowing who merged; "help from a person" is inferred, never observed.
- Projects whose factory writes no report still show their stages, with no score.

See [Concepts](../guide/concepts.md).
