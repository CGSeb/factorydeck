# 0003. Universal by design

- Status: Accepted
- Date: 2026-11-21

## Context

FactoryDeck is a public tool for anyone's projects. It was first tried on one project, and the easy path was to hard-code that project's roles, labels and issue patterns. That would make it useless elsewhere. At the same time, a dashboard that needs pages of configuration before it shows anything is not used.

The agents it tracks are those of the factorydeck-skills factory, which writes known names: agent descriptions, a `Work item:` line, `#<n>` references and tracker keys. Every other convention belongs to the team that uses it.

## Decision

- FactoryDeck reads only projects where the factory is installed: those with `docs/agents/factory.yml` at their root. Other sessions are skipped.
- No project, repository, path, role name, label, issue pattern or workflow step is hard-coded. Workflow-specific values come from configuration, with defaults that work on any factory project.
- The one exception: the names factorydeck-skills writes are built-in role and work item rules, in code.
- Inside a factory project, data that matches no rule is counted as unassigned, never dropped.

## Consequences

- Factory settings (flow labels, auto-merge, bug label, tracker) are read from `factory.yml` on the repository's default branch, through the git host, at each collection. Nobody types them twice. A failed read fails that project's collection and keeps its stored data and settings.
- Project rules for roles and work items live in the database and are edited on the project's settings page. They are tried before the built-in rules. The `factorydeck.yml` file that held them was retired on 2026-11-28.
- Since roles and work items are resolved when data is read ([0005](0005-derived-state-computed-on-read.md)), a rule change applies to past sessions at once, with no re-ingestion.
- A main thread with no work item shares its tokens among its sub-agents' issues (the orchestration share), so orchestration cost is not lost to `No work item`.
- Tests, fixtures and docs use small synthetic examples, never real session data.
- Supporting a convention factorydeck-skills does not write means adding a rule in the UI, not changing the code. See [Concepts](../guide/concepts.md) for how rules apply.
