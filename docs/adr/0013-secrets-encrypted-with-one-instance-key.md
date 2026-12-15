# 0013. Secrets are encrypted with one instance key

- Status: Accepted
- Date: 2026-11-28

## Context

The server reads and writes the git host with tokens that a manager enters in the site ([0001](0001-team-instance-fed-by-a-cli.md)). Later came tracker keys ([0015](0015-issue-trackers-beside-the-git-host.md)), the GitHub App private key and webhook URLs, which carry their own secret ([0016](0016-notifications-through-an-outbox.md)). These values reach repositories and team channels. A copy of the database, such as a backup, must not expose them.

The instance is self-hosted with Docker Compose: whatever protects these secrets has to work with nothing more than the server's environment.

## Decision

- Every stored secret is encrypted with AES-256-GCM under one key, `FACTORYDECK_SECRET_KEY`, given to the server in its environment.
- Each ciphertext is bound to its owner record through the cipher's associated data (a project, a host's default token, a tracker connection, the GitHub App). A value copied to another row does not decrypt.
- A token or key is never shown again once saved; a webhook shows only a short hint of its URL.

## Consequences

- The database alone gives nothing away. Backups do not hold the key: it is kept apart, away from the machine.
- There is no key rotation. Losing or changing the key makes every stored secret unreadable, and each must be set again. Without the key, no secret can be saved at all.
- A project uses, in this order, its own token, then the GitHub App installed on its repository, then its host's default token.
- The GitHub App is created through GitHub's manifest flow, so a manager clicks through instead of copying keys; it is installed on the repositories the organisation chooses. Each request uses an installation token limited to the project's repository, held in memory only.
- Token checks and git host calls run `gh` or `glab` in an isolated environment: a throwaway configuration folder and working folder, and only the path, proxy and certificate variables of the server. The CLIs never see the server's other variables or a stored login.
- The key protects data at rest only. Anyone who controls the running server holds both the key and the secrets.

See [Install and host FactoryDeck](../guide/install.md) and [Projects](../guide/admin/projects.md).
