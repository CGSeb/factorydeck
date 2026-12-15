# 0011. The runner protocol

- Status: Accepted
- Date: 2026-12-01

## Context

[0010](0010-runners-hybrid-orchestration.md) puts the orchestration in the server and the agent on runner machines. Those machines often sit behind NAT or a firewall, and can vanish at any time. The server and the CLI are released separately ([0001](0001-team-instance-fed-by-a-cli.md)), so the protocol between them must survive a version gap on either side.

The model comes from Machinist, studied on the same day: a control plane that runs nothing, and dial-out runners with slots, labels and leases. Calling runners from the server instead would need an open port and a reachable address on every machine.

## Decision

- Runners dial out: they send heartbeats, claim jobs and report events over HTTPS. The server never calls a runner.
- The contract is [docs/reference/runner-protocol.md](../reference/runner-protocol.md). Both sides ignore unknown fields, and a missing field takes its "none" value.
- A run holds a lease that each heartbeat renews. A run whose lease passes ends `lost` and its job fails. Nothing is retried automatically: a person decides whether to run it again.

## Consequences

- A runner needs only outbound HTTPS, with no network setup.
- A runner authenticates with a CLI connection or a runner token (`fdr_`). Runner tokens are stored as hashes, never expire, and stop working when a manager revokes them or when the manager who created them is deactivated ([0012](0012-one-instance-per-organisation.md)).
- A runner is online while its last heartbeat is under 90 seconds old.
- The queue is first in, first out by queue time, with no time limit. A runner gets the oldest job it can take, so a job no runner can take never blocks the others behind it.
- A job whose issue has open blockers is held until they close or merge.
- Events are numbered from 1 with no gap. Resending the same event is accepted, so retries are safe. The server stores a capped amount of messages per run and accepts the rest unstored.
- A runner's allowed projects are its own choice, else its token's, else every project. They restrict what it claims, not what is queued: such a job waits and says why.
- The server sends no command or prompt and no tracker key: the runner builds them from the job.
- A lost run costs a manual restart, but an agent never starts again on an issue unless a person asks.
