# 0021. The runner updates its agent CLIs on every start

- Status: Accepted
- Date: 2026-12-31

## Context

Claude Code and Codex release often, and the runner image pinned one version of each: a new agent release reached jobs only once a new image was built and every runner pulled it. Operators restart runners far more often than they pull images.

## Decision

- On every normal start of the runner image, after the settings are valid and before any login check, skill setup or registration, the runner checks npm once for the latest stable release of each agent CLI and installs it when it is newer than the working version.
- The image versions stay pinned at build time, as a baseline. An update goes in the runner's home, one active version per agent, installed in a staging folder and checked with its own `--version` before a link in the home selects it; that link's folder is first on the `PATH` of the setup and of the runner, so every job uses the selected version.
- The runner uses the higher working version of the image and of its home, preferring the image on a tie, and never moves to an older one. Any failure keeps the working version; one minute per agent bounds the whole check.

## Consequences

- A restart is enough to get new agent releases; starts need npm reachable to update, and take longer when it is slow.
- A runner may run a newer agent than its image labels say: the start log names the versions in use.
- An update interrupted mid-way leaves the previous version selected, and its staging folder is cleared on the next start.
