# Notifications

A manager gives a project webhooks of Slack, Discord or any service that takes a JSON webhook, so FactoryDeck posts factory events to the team's channels. FactoryDeck calls out to the webhook: it does not need to be reachable from the internet, and a private channel works as well as a public one. There is no screen for webhooks yet: they are set through the [admin routes](#admin-routes). The only message sent today is the [test message](#the-test-message); the events below are queued by later features.

## Webhooks

Each webhook belongs to one project, which has at most 10. It has:

- a **kind**: `slack`, `discord` or `generic`;
- a **name**, 1 to 60 characters, stored trimmed; names need not be unique;
- a **URL**, stored encrypted with [`FACTORYDECK_SECRET_KEY`](projects.md#the-secret-key) and bound to its project. No route, log line or error ever gives it back: routes give only its **hint**;
- its **events**, at least one of `job-failed`, `merged`, `merge-refused` and `waiting`, always listed in that order;
- whether it is **enabled**;
- the time of its last success and of its last failure, with the failure's text.

Two webhooks of a project may have the same URL, for example to send different events to one channel under two names.

### URL rules

The URL is trimmed and parsed; FactoryDeck stores and sends its normalised form. Refusals, in this order:

| Kind      | The URL must be                                                                                                                                                                                                                               | Otherwise                                                                   |
| --------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| `slack`   | `https`, host exactly `hooks.slack.com`, path starting `/services/`.                                                                                                                                                                          | `Use a Slack incoming webhook URL, like https://hooks.slack.com/services/…` |
| `discord` | `https`, host `discord.com`, `discordapp.com`, `ptb.discord.com` or `canary.discord.com`, path `/api/webhooks/<digits>/<token>` or `/api/v<digits>/webhooks/<digits>/<token>`, the token of letters, digits, `-` and `_`; a query is allowed. | `Use a Discord webhook URL, like https://discord.com/api/webhooks/…`        |
| `generic` | `http` or `https`, any host, private addresses included (only managers set webhooks).                                                                                                                                                         | `Use an http:// or https:// URL`                                            |
| any       | without a user name or password.                                                                                                                                                                                                              | `Remove the user name and password from the URL`                            |
| any       | at most 2000 characters once normalised.                                                                                                                                                                                                      | `URL must be at most 2000 characters`                                       |

A URL that is not text, or cannot be parsed, gets the message of its kind.

**Hint**: `<host>/…<last 4 characters of the path>`, such as `hooks.slack.com/…x9Kq`, with `:<port>` after the host when the URL names one; a path of 4 characters or fewer gives `<host><path>`. A hint longer than 120 characters keeps its last 119, after `…`.

## Messages

An event queues a **message**: `{ "title", "lines", "links", "data" }`. The title is at most 200 characters; there are at most 20 lines of at most 500 characters each, at most 5 links, and `data`, the event's own fields, is at most 8 KB as JSON. A link is `{ "label", "url" }` with an absolute `http` or `https` URL, or `{ "label", "path" }` for a FactoryDeck page: a path link is sent as [`FACTORYDECK_PUBLIC_URL`](../deploy.md) followed by the path, and left out when that variable is unset (read when the message is sent).

Issue references in an event follow one rule: texts (title, lines, link labels) use the shown form (`#12`, `ENG-123`); paths, keys and `data` use the stored form (`12`, `ENG-123`), URI-encoded in paths. A time in a key or in `data` is written in UTC with milliseconds (`2026-03-12T10:00:00.000Z`).

Each kind gets the message in its own format. The title is prefixed with `[<project name>] `, the project's name when the message is sent (except in the generic body, which names the project apart):

- **Slack**: `{ "text": "*<title>*\n<line>\n…\n<<url>|<label>> · <<url>|<label>>" }`. `&`, `<` and `>` of the texts and labels are written `&amp;`, `&lt;` and `&gt;`, `|` of a label becomes `¦`, and `|` and `>` of a URL are percent-encoded. The links sit on one last line, separated by `·`; that line is left out without links.
- **Discord**: `{ "content": "**<title>**\n<line>\n…\n[<label>](<<url>>) · …", "allowed_mentions": { "parse": [] } }`, so the message never pings anyone. The Markdown characters ``\ * _ ~ ` | > [ ]`` of the texts and labels, and a `#` or `-` at the start of a line, get a backslash; `(`, `)`, `<` and `>` of a URL are percent-encoded. A content over 2000 characters (UTF-16 code units) first drops its links, the last one first, then is cut to 1999 characters followed by `…`, never inside a surrogate pair or after the backslash of an escape.
- **Generic**: `{ "event", "project": { "id", "name", "slug" }, "title", "lines", "links": [{ "label", "url" }], "data", "at" }`, with the title without its prefix, the links with their absolute URL (path links left out without a public URL), and `at` the time the event was queued (ISO 8601).

Every request is a `POST` with `Content-Type: application/json` and `User-Agent: FactoryDeck/<version>`, the version of the FactoryDeck server. It times out after 10 seconds, and redirects are not followed.

### The test message

Title `Test message`, the line `FactoryDeck can post to this channel.`, and a link `Open the project settings` to `/projects/<slug>`; `data` is `{}` and the generic `event` is `test`.

## Delivery

An event is queued for a project inside the change that records it: one **delivery** for each webhook of the project that is enabled, subscribed to the event and created at or before the event's time (an event may also skip the webhooks subscribed to some other events). A webhook gets a given event with a given key once: queuing it again adds nothing. Events are queued whether or not the secret key is set.

The server sends each delivery about 15 seconds at most after it is due, while every webhook answers within its time-out: the deliveries of one webhook one at a time, in the order they are due (then queued), so a channel gets its messages in order, and up to 10 webhooks in parallel. That order holds within one server: two servers on one database never send the same delivery twice, but can each send a delivery of the same webhook at once. Each send uses the webhook's URL and the project's name as they are at that moment.

- **Success** is any `2xx` answer. The delivery is marked sent, and the webhook's last success is that time.
- **Retries**: a delivery is tried at most 3 times: when it is queued, then 1 minute and 5 minutes after the previous failure. Only a network error, a time-out, a `429` or a `5xx` is tried again; any other answer, a redirect, or a URL that cannot be decrypted fails it at once. On a `429`, a `Retry-After` of 1 to 300 whole seconds sets the next try instead of the schedule; any other value keeps the schedule.
- **Failure**: after its last try, the delivery is marked failed with its error, and the webhook's last failure is that time and text. A later success does not clear the last failure: compare the two times.
- A result is written to the webhook only when its URL did not change since the send began; the delivery itself always records it.
- While the secret key is missing or invalid, due deliveries wait without spending a try, and are sent once the key is back.
- Delivery is at least once: a delivery is taken by one server at a time, which counts the try and sets its next try before sending. A server that stops during a send tries it again at that time, the lost send counting as a try; a delivery whose last try was lost is marked failed with its previous error, or with `Could not connect: the server stopped during the send` when every try was lost. A server started again sends what is due: nothing is kept in memory only.
- Deliveries, sent or not, are deleted 30 days after they were queued.

**Delivery errors**, at most 200 characters, never with the URL: `HTTP <status>`, followed by `: <first line of the answer, trimmed, at most 100 characters>` when the answer has text (only its start, about 16 KB, is read, and a URL it quotes becomes `…` before the cut); `Timed out after 10 s`; `Redirected to another address`; `Could not connect: <error code or message>`; `No secret key: set FACTORYDECK_SECRET_KEY`; `Could not decrypt the URL: set it again`.

## Admin routes

Every route follows the shared checks of the [admin routes](projects.md#admin-routes) (`401`, `403` `Managers only`), then answers in this order: `404` `{ "error": "Not found" }` for an `<id>` or `<webhookId>` that is not a positive integer written without a leading zero; the `400`s of the body; the `503` of the secret key where the route has one; `503` `{ "status": "unreachable", "refreshSeconds": <n> }` while the database is unreachable; `404` `{ "error": "Not found" }` for no project, or no webhook of that project; then the `409`. A body that is not a JSON object is read as empty; unknown fields are ignored.

A webhook in an answer is `{ "id", "kind", "name", "urlHint", "events", "enabled", "createdAt", "lastSuccessAt", "lastFailureAt", "lastFailure" }`, the times in ISO 8601 or `null`.

- `GET /api/admin/projects/<id>/webhooks` answers `200` with `{ "status": "ok", "refreshSeconds", "secretKey", "links", "webhooks": [...] }`, the webhooks in creation order (then id). `secretKey` is `true` when the secret key is set and valid; `links` is `true` when `FACTORYDECK_PUBLIC_URL` is set.
- `POST /api/admin/projects/<id>/webhooks` with `{ "kind", "name", "url", "events", "enabled" }`, every field required, adds a webhook and answers `201` with it. Only the first wrong field answers, in this order:

| Answer | When                                                                                                                                                                                                        |
| ------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `400`  | `{ "error": "Choose Slack, Discord or Generic webhook", "field": "kind" }`: missing, or not exactly `slack`, `discord` or `generic`.                                                                        |
| `400`  | `{ "error": "Name must be text of 1 to 60 characters", "field": "name" }`: missing, not text, empty or longer than 60 characters after trimming, or holding a control character (U+0000 to U+001F, U+007F). |
| `400`  | `{ "error": "<message>", "field": "url" }`: missing, not text, or refused by the [URL rules](#url-rules) of its kind.                                                                                       |
| `400`  | `{ "error": "Choose at least one event", "field": "events" }`: missing, not a list, empty, or holding anything but the event names (a name listed twice is kept once).                                      |
| `400`  | `{ "error": "Must be true or false", "field": "enabled" }`: missing or not a boolean.                                                                                                                       |
| `503`  | `{ "error": "No secret key: set FACTORYDECK_SECRET_KEY" }`: the key is missing or invalid. Nothing is added.                                                                                                |
| `409`  | `{ "error": "A project has at most 10 webhooks" }`: the project already has 10; two adds at once never make 11.                                                                                             |

- `PATCH /api/admin/projects/<id>/webhooks/<webhookId>` with `{ "name"?, "url"?, "events"?, "enabled"? }` changes the webhook and answers `200` with it. A missing field stays unchanged; `kind` is ignored, and `{}` answers `200` unchanged. It answers the same `400`s as `POST` for the fields sent, in the same order, a URL being checked against the webhook's kind, and the `503` of the secret key only when `url` is sent. When `url` is sent, the webhook's kind is read first, so while the database is unreachable or for no such webhook, a wrong URL answers that `503` or `404` rather than its `400`. A new URL, even one equal to the stored URL, clears the last success and the last failure. Turning a webhook off deletes its deliveries not sent yet; removing an event deletes its deliveries of that event not sent yet.
- `DELETE /api/admin/projects/<id>/webhooks/<webhookId>` removes the webhook and its deliveries and answers `204`.
- `POST /api/admin/projects/<id>/webhooks/<webhookId>/test` sends the [test message](#the-test-message) at once, once, with no retry, whether the webhook is enabled or not, and answers `200` with `{ "ok": true }` or `{ "ok": false, "error": "<delivery error>" }`, within 12 seconds. It records the result as the webhook's last success or failure, unless its URL changed meanwhile. It answers `503` `{ "error": "No secret key: set FACTORYDECK_SECRET_KEY" }` when the key is missing or invalid, before the database checks.

## How webhooks are stored

The table `notification_webhook` holds each webhook: `id`, `project_id` (deleted with its project), `kind`, `name`, `url_ciphertext`, `url_hint`, `events`, `enabled`, `created_at`, `created_by` (the manager who added it, emptied if that account is deleted), `last_success_at`, `last_failure_at` and `last_failure` (at most 200 characters).

The table `notification_delivery` holds each delivery: `id`, `webhook_id` (deleted with its webhook), `event`, `event_key` (1 to 300 characters, unique per webhook and event), `message`, `created_at`, `attempts` (0 to 3), `next_attempt_at`, `sent_at`, `failed_at` and `error` (at most 200 characters). The test message is sent without a row. Since a delivery is deleted after 30 days, a key is unique for 30 days only.

The project's `notify_since` ([How a project is stored](projects.md#how-a-project-is-stored)) is the time from which collected facts may notify; no feature sets it yet.
