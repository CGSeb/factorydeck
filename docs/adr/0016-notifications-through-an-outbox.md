# 0016. Notifications go through an outbox

- Status: Accepted
- Date: 2026-12-12

## Context

A team wants to hear in its own channels when a job fails, a pull request merges, a merge is refused or an issue waits for a person. A manager gives a project webhooks: Slack, Discord or a generic JSON `POST`.

These facts are recorded when a job ends and when a collection saves the git host's data. Calling the webhook from that code would tie a database change to a network call: a message could be sent for a change that rolls back, or lost when the server stops after the commit. Collections overlap on purpose (each one looks a little before the previous run), several servers may share one database, and a new project or a new webhook must not flood a channel with history.

## Decision

Every notification goes through an outbox table, `notification_delivery`.

- A notification is queued in the same transaction as the fact it reports, one delivery per enabled webhook subscribed to the event.
- An event key makes a delivery unique per webhook and event, so a fact seen twice is queued once.
- A delivery loop sends what is due, separately from the code that records facts.

## Consequences

- Nothing from before a project's start point: a full read of the project (its first collection, a new remote) queues nothing and moves the project's `notify_since`; a webhook gets only events after its own creation.
- Delivery is at least once. A server takes a delivery, counts the try and sets the next one before sending, so a server that stops mid-send tries again later; nothing is kept in memory only.
- The deliveries of one webhook go one at a time, in the order they are due, so a channel reads its messages in order. Several servers never send the same delivery twice, but the order is only guaranteed within one server.
- Retries are limited, and only for a network error, a time-out, a `429` or a `5xx`.
- Each kind escapes its own way (Slack's `&`, `<` and `>`, Discord's Markdown, with mentions off); the generic kind gets JSON.
- The webhook URL is a secret encrypted with the instance key ([0013](0013-secrets-encrypted-with-one-instance-key.md)); while the key is missing, deliveries wait without spending a try.
- The outbox is pruned after 30 days, so an event key is unique for that long only.

See [Notifications](../guide/admin/notifications.md).
