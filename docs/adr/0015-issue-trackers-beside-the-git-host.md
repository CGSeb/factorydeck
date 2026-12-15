# 0015. Issues on Linear or Jira, code on the git host

- Status: Accepted
- Date: 2026-12-05

## Context

Some teams keep their tickets in Linear or Jira while the code and pull requests stay on GitHub or GitLab. FactoryDeck read issues only from the git host, so those teams saw no stages. A project's `factory.yml` declares its tracker (`tracker.kind`, `tracker.team`, its statuses), and the dashboard has to follow it without hard-coding anyone's workflow ([0003](0003-universal-by-design.md)).

The trackers offer their own GitHub and GitLab integrations that link pull requests to tickets. Relying on them would make FactoryDeck depend on an integration each team may or may not have installed.

## Decision

- Linear first, then Jira. Only Jira Cloud is supported.
- A tracker connection (kind, site, default team, key) is set once for the whole instance by a manager; a project picks one connection, or stays on its git host. Pull requests always come from the git host.
- The tracker's workflow statuses that `factory.yml` maps to flow states count as the matching flow labels for stages ([0005](0005-derived-state-computed-on-read.md)).
- A pull request is linked to tickets by the keys in its branch name (`feat/ENG-123-export`) and after closing keywords in its description (`Closes ENG-123`), nothing else. The trackers' own integrations are not read, so linking works whether or not they are installed and calls no tracker.
- After the merge, FactoryDeck moves each closed ticket to its done status; on Jira, through a workflow transition.

## Consequences

- A connection's kind and site never change: another workspace or site needs another connection. Its key is stored encrypted ([0013](0013-secrets-encrypted-with-one-instance-key.md)).
- A project's tracker choice must agree with `factory.yml`, and every flow state's status must exist in the tracker before the choice can be saved.
- Changing a project's tracker removes the issues collected from the old one and reads the tickets again from the new one. It is refused while the project has queued or running jobs.
- Tickets take their key (`ENG-123`) as reference everywhere a number is used, including work items and jobs.
- A Jira workflow with no transition to the done status leaves tickets open; the project's settings name them.
- Runners need their own Linear or Jira key to take such a project's jobs; the server never sends one ([0011](0011-runner-protocol.md)).
- A link made only through a tracker's integration is not seen.

See [Issue trackers](../guide/admin/trackers.md).
