# Issue tracker connections

A manager declares once, for the whole instance, a connection to an issue tracker: a name, the default team and an API key that FactoryDeck checks and keeps encrypted. Projects will pick a connection instead of each giving its own key; no page shows connections yet, they are managed through the [admin routes](#admin-routes). Only Linear connections can be added: Jira is refused with `UNSUPPORTED_KIND` until it is supported.

## What a connection holds

- **Kind**: `linear` (or `jira`, later). It never changes.
- **Name**: 1 to 60 characters, stored trimmed with its letter case kept. Two connections cannot have the same name, whatever the letter case.
- **Site**: for Linear, the workspace's `urlKey` (such as `acme`), read from Linear when the connection is created. It is never typed and never changes: a key of another workspace is refused with `OTHER_WORKSPACE`. To use another workspace, add another connection.
- **Default team**: the team a project uses when it names no team of its own. For Linear it is a team key, such as `ENG`: a capital letter, then up to 9 capital letters or digits. It is upper-cased before it is checked and stored.
- **API key**: trimmed, at most 512 characters, checked with Linear, then stored encrypted. No answer ever carries the key or its ciphertext.
- When the key was set and by whom, and when the connection was created.

A connection is instance-wide: every manager sees and changes every connection, and there is no limit on their number.

## The key and the secret key

The key is encrypted with `FACTORYDECK_SECRET_KEY` like [the git host tokens](projects.md#the-secret-key) (AES-256-GCM), bound to its connection: a ciphertext copied to another connection, or to a project, does not decrypt. Without a valid secret key, the list and the removal still work, and so does renaming a connection; adding one, or changing its team or its key, answers `503` `NO_SECRET_KEY`. A key that no longer decrypts (the secret key changed) answers `422` `KEY_UNREADABLE` when the team is changed alone: set the key again.

## The check

Adding a connection, and changing its team or its key, checks the key that will be stored (the new one, or the stored one) with the team that will be stored. FactoryDeck sends one request to Linear's GraphQL API, `https://api.linear.app/graphql`, with the key as `Authorization`: it reads the key's user, the workspace's `urlKey` and the team with the given key. It passes when Linear answers and the team exists. A refused check changes nothing.

| Answer | When                                                                                     | Message                                                       |
| ------ | ---------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| `422`  | `BAD_TOKEN`: HTTP 401, or an `AUTHENTICATION_ERROR` code                                 | `Linear refused this API key.`                                |
| `422`  | `NO_TEAM`: the key cannot read a team with that key                                      | `Linear has no team ENG that this key can read.`              |
| `422`  | `RATE_LIMITED`: HTTP 429, or a `RATELIMITED` code                                        | `Linear's rate limit is reached; try again in a few minutes.` |
| `503`  | `TRACKER_UNREACHABLE`: no answer within 10 seconds, a network error, or any other answer | `Linear did not answer.`                                      |
| `422`  | `OTHER_WORKSPACE`: the key reads another workspace than the stored site                  | `This key belongs to Linear workspace <urlKey>, not <site>.`  |

Renaming a connection alone, or sending no change, does not call Linear.

`pnpm demo` answers Linear from a fake: the key `lin_api_demo_factorydeck` is accepted (any other is `BAD_TOKEN`), in the workspace `example`, with the teams `ENG` and `OPS`.

## Admin routes

All under `/api/admin/trackers`, for managers only. The shared answers keep their bodies: `401` without a session, `403` `{ "error": "Managers only" }` for a developer, `413` for a body too large and `415` for a body that is not JSON. Every other refusal is `{ "error": "<CODE>", "message": "…" }`, with `"field"` for a field; a body that is not a JSON object is read as `{}`, and unknown fields are ignored. While the database does not answer, at any step, the answer is `503` `{ "status": "unreachable", "refreshSeconds": <n> }` and nothing is stored, even after Linear accepted the key.

A connection is answered as `{ "id", "kind", "name", "site", "defaultScope", "tokenSetAt", "tokenSetBy": { "id", "name" } | null, "createdAt" }`, the times in ISO 8601; `tokenSetBy` is `null` once the account that set the key is deleted.

- `GET /api/admin/trackers` answers `200` with `{ "status": "ok", "refreshSeconds": <n>, "secretKey": <boolean>, "connections": [...] }`, every connection, sorted by name without letter case.
- `POST /api/admin/trackers` with `{ "kind": "linear", "name", "team", "token" }` checks the key, stores the connection with the workspace's `urlKey` as its site, and answers `201` with it.
- `PATCH /api/admin/trackers/<id>` with any of `name`, `team` and `token` changes only those and answers `200` with the connection. `{}` answers it unchanged. A new key also updates when the key was set and by whom.
- `DELETE /api/admin/trackers/<id>` removes the connection and answers `204`.

Refusals, the first that applies winning:

1. `403` for a developer.
2. `404` `NOT_FOUND` `Not found` for an unknown id or one that is not a positive integer (`PATCH`, `DELETE`).
3. `400` `INVALID_FIELD` with its `field`, for the first invalid field in the order `kind`, `name`, `team`, `token`:
   - `kind`: `Kind is required`, `Kind must be linear or jira` (`POST`); `The kind of a connection cannot change` for any `kind` in a `PATCH`.
   - `name`: `Name is required` (not a string, or empty once trimmed), `Name must be at most 60 characters`, `Name cannot contain a null character`.
   - `team`: `Team is required`, `Team must be a team key: a capital letter, then up to 9 capital letters or digits`.
   - `token`: `Token is required`, `Token must be at most 512 characters`, `Token must hold only visible ASCII characters, without spaces` (a key no HTTP header can carry is refused before Linear is called).
4. `400` `UNSUPPORTED_KIND` `Jira connections are not available yet`.
5. `409` `NAME_TAKEN` `Another connection is already named <name>.`, also when two saves race.
6. `409` `DEFAULT_TEAM_IN_USE` `Projects use the connection's default team: <names>.` with `"projects": [{ "slug", "name" }]` sorted by name, for a change of team while projects use the connection without a team of their own. Projects cannot use a connection yet, so it is not answered yet.
7. `503` `NO_SECRET_KEY` `No secret key: set FACTORYDECK_SECRET_KEY`, only when a key must be encrypted or decrypted, before Linear is called.
8. `422` `KEY_UNREADABLE` `The API key cannot be decrypted: set it again.` with `"field": "token"`.
9. The [check's refusals](#the-check), then `OTHER_WORKSPACE`.

A connection removed while its check runs answers `404`, and nothing is stored.

## How a connection is stored

The table `tracker_connection` holds `id`, `kind` (`linear` or `jira`), `name` (unique without letter case), `site`, `default_scope`, `email` (empty for Linear; the Jira account's e-mail later), `token_ciphertext`, `token_set_at`, `token_set_by`, `created_at` and `created_by`; the two accounts are emptied if that account is ever deleted. When a connection is created, its key was set at its creation, by its creator.
