# 0004. A project is identified by its git remote

- Status: Accepted
- Date: 2026-11-27

## Context

The local version knew a project by the folder its sessions ran in. On a team instance fed by many machines ([0001](0001-team-instance-fed-by-a-cli.md)), the same repository lives in a different folder on each machine, in worktrees, and in runner clones. Folders cannot name a project. The git host data (issues, pull requests, `factory.yml`) is also read per repository, not per folder.

## Decision

- A project is identified by its git remote, in a normalised form: host and path in lower case, without `.git`, so the SSH and HTTPS spellings of one remote are the same project.
- A manager adds a project by its remote and gives it a name. Its slug, used in addresses, is made once and never changes.
- The CLI sends each session with the `origin` remote of its repository. The link from a session to a project is computed when data is read, not stored.
- Git host data is stored per remote.

## Consequences

- Two clones of one repository, on two machines or in two folders, count as one project.
- Adding a project shows the sessions already sent for its remote at once, with nothing sent again.
- Sessions of a remote no manager has added are kept, shown nowhere else, and listed to managers under `Remotes not added yet`, so no work goes unseen.
- Changing a project's remote keeps its slug, rules and settings. Sessions of the new remote join it, those of the old one go back to the pending list. Its queued jobs are cancelled and its running jobs are asked to stop, since they target the old repository.
- Sessions in a folder with no remote belong to no project.
- A repository that moves to a new remote looks like a new project until a manager updates the remote.
- Links stay valid through renames because the slug never changes, at the cost of a slug that may no longer match the name. See [Projects](../guide/admin/projects.md).
