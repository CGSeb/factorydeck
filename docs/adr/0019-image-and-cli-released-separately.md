# 0019. The image and the CLI are released separately

- Status: Accepted
- Date: 2026-11-28

## Context

FactoryDeck ships two things to two audiences ([0001](0001-team-instance-fed-by-a-cli.md)). The server is a Docker image that one person in the team upgrades. The CLI is an npm package that every developer installs on every machine, and that also runs the factory as a runner ([0010](0010-runners-hybrid-orchestration.md)). Most changes touch only one of them: a new page changes the image, not the CLI. Releasing both under one version would make every developer update a CLI that did not change, and would hide which one a release really concerns.

## Decision

- The image and the CLI have their own versions and their own tags: `v<version>` publishes the instance image, `cli-v<version>` publishes the npm package and the runner image, built with the CLI of the same commit.
- A CLI is released only when its bundle differs from the published one (decided on 2026-12-01, for 2.1.0): an identical CLI under a new number is noise for every developer.

## Consequences

- Versions diverge: an image release may keep the previous CLI current, and its release notes say which CLI version stays the latest.
- The CLI and the server must stay compatible across versions. The CLI reads the server's parser version first and sends nothing to a server older than itself; the runner and the server share the contract of [the runner protocol](../reference/runner-protocol.md) ([0011](0011-runner-protocol.md)).
- The server can tell a runner that its CLI is older than the latest published version.
- The CLI is published with npm Trusted Publishing and provenance, with no npm token in the repository (first used for 2.0.0, on 2026-11-30).
- Each release workflow runs `pnpm check` first and fails when the tag does not match the package version; a pull request touching the CLI or the runner image runs a dry run of both.
- Releasing takes two decisions instead of one: whoever releases checks whether the CLI changed.
