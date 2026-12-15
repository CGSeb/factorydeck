# 0014. FactoryDeck writes to the git host only when a person asks

- Status: Accepted
- Date: 2026-12-01

## Context

Until the runners, FactoryDeck only read the git host. With [0010](0010-runners-hybrid-orchestration.md), a person on the site should be able to finish what the factory hands back: answer a spec question, merge a pull request that the serenity report refused ([0006](0006-serenity-report-is-the-contract.md)), or ask for changes. That needs write access with the project's token ([0013](0013-secrets-encrypted-with-one-instance-key.md)).

The git host stays the shared record of agents and people, and the factory's own skills already write labels, comments and merges there.

## Decision

- FactoryDeck writes to the git host or the tracker only for an action a person takes on the site: an answer to a spec question, which also moves the issue's label from needs-spec back to ready; a merge; a change request.
- One cleanup is the exception: it removes flow labels that merged issues still carry, or, on Linear and Jira, moves the tickets a merge closed to their done status ([0015](0015-issue-trackers-beside-the-git-host.md)).
- The agents that runners start write as the factory always does; that is the runner's work, not the server's.
- Any account may take these actions ([0012](0012-one-instance-per-organisation.md)).

## Consequences

- An answer is posted on the issue, signed with the person's name, and queues an `answer` job that writes it into the spec and builds it.
- `Ask for changes` posts a comment on the pull request and queues a `changes` job that addresses it.
- A merge goes through only if the pull request's head commit is still the one the person saw. It is refused on a draft, a conflict, any check that fails or still runs (required or not), or while a job works on the issue.
- The merge uses the project's merge method and the host's ordinary merge call, so branch protection still applies: FactoryDeck never bypasses it. The branch is deleted after the merge, unless it lives in a fork.
- Comments from the git host are shown as sanitised Markdown.
- A project's token needs write rights for these actions; with a read-only token, they are refused and reading still works.
- The stage on screen changes at the next collection, not at the click: what the git host holds stays the source of truth ([0005](0005-derived-state-computed-on-read.md)).
