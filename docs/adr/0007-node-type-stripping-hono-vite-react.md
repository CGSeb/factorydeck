# 0007. Node type stripping, Hono and Vite, no NestJS

- Status: Accepted
- Date: 2026-11-21

## Context

FactoryDeck started as a dashboard needing a few read-only JSON routes and a React interface, built largely by agents. The stack had to keep the build short, start fast, and stay on current TypeScript.

NestJS was considered and rejected (issue CGSeb/factorydeck#4):

- its decorators are not erasable TypeScript, so Node's type stripping cannot run them without a build step;
- the need was small, a thin API, not a framework of modules and providers;
- the Nest CLI blocked the move to TypeScript 7.

## Decision

- FactoryDeck runs as one Node process: a JSON API built with Hono that also serves the Vite + React build of the interface.
- Node 24.5 or later runs the TypeScript sources directly by type stripping: the server, its scripts and its tests have no compile step. Only the interface (Vite) and the published CLI package are bundled.
- Only erasable syntax is allowed (no enums, no namespaces, no decorators), and imports carry the `.ts` extension.
- React Router handles the client routes; Vite bundles the interface.

## Consequences

- One process and one image to deploy; the API and the pages share one origin, so no CORS setup.
- The type checker only checks; `tsconfig.json` enforces `erasableSyntaxOnly` and allows `.ts` imports. TypeScript 7 is in use.
- The API stayed thin, so the team version added authentication as middleware without a rewrite.
- Some libraries and patterns that need decorators or emitted code (dependency injection containers, decorator-based ORMs) are off the table.
- Node 24.5 is the minimum (`engines` in `package.json`).
- Hono is a direct dependency to keep current. The upgrade to Hono 5 was deliberately deferred on 2026-12-12: the major was days old and the 4.x line still gets security fixes. This applies the decision, it does not change it.

See [0008](0008-postgresql-and-drizzle.md) for the database layer and [0017](0017-ui-without-a-chart-library.md) for the interface.
