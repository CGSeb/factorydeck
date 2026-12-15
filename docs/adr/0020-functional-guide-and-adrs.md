# 0020. A functional guide and ADRs instead of a living spec

- Status: Accepted
- Date: 2026-12-15

## Context

`docs/product/` began as the description of the product as it is on the main branch, updated by every pull request that changed what a user sees. It grew into a pixel-level living spec: sizes, routes, JSON, storage and every edge case, about 160 000 words with the other docs. It was too long for a person learning to use or run FactoryDeck, and keeping it true cost every pull request time and tokens. The same details were already stated, more precisely, by the issue specs, the tests and the stories. What the docs did not say was why the system is built the way it is.

## Decision

The living spec is replaced (pull request #777) by three kinds of documents:

- `docs/guide/`: a functional guide for the people who use and run FactoryDeck (concepts, install, runner, CLI, each page and each admin page), about 14 000 words.
- `docs/reference/runner-protocol.md`: the only technical contract kept in the docs, because the runner and the server are released separately ([0019](0019-image-and-cli-released-separately.md)).
- `docs/adr/`: these records, one per technical decision.

## Consequences

- Precise behaviour lives in the issue's spec, the tests and the Storybook stories, not in the docs.
- A change of what a user sees, can do, or of what a figure means updates its guide page in the same pull request, in the guide's style: no pixel sizes, API routes, JSON, storage or rare edge cases.
- A change of the runner protocol updates its reference page; a new technical decision worth explaining later gets a record here.
- The agent rules follow: `AGENTS.md`, the reviewer rules of `docs/agents/factory-notes.md`, and the `product_context` of `docs/agents/factory.yml`, which now gives the guide, the reference and the records to spec writers.
- `docs/runner.md` stays as a pointer, since released instances link to it.
- A reader can no longer find every rule in one place: an edge case means reading the tests or the issue that introduced it.
- An accepted record is never rewritten: a new decision supersedes it.
