# 0009. The dashboard refreshes by polling

- Status: Accepted
- Date: 2026-11-21

## Context

The dashboard shows figures that change while agents work: sessions becoming active or inactive, tokens growing, issues changing stage, jobs running. A person leaves a page open and expects it to stay current without reloading.

Pushing changes to the browser (WebSockets or server-sent events) was the alternative. It needs long-lived connections that every reverse proxy must be set up to pass, reconnection logic, and a way to know which change concerns which page. The figures themselves change over minutes, not milliseconds.

## Decision

- Each page reloads its data from the JSON API on a fixed interval. Every response carries `refreshSeconds`, set by `FACTORYDECK_REFRESH_SECONDS` (10 by default), so the server decides the pace.
- Nothing is pushed to the browser.
- The server collects each project from its git host on its own interval, `FACTORYDECK_COLLECT_INTERVAL_MINUTES` (5 by default), or at once when a person presses the refresh button of the sidebar.

## Consequences

- Simple and robust: plain HTTP requests work behind any proxy, survive a server restart, and need no state on the server per open page.
- A page reloads through `useRefreshing`, which keeps the last data on screen while the next answer loads, so polling causes no layout shift (see [0017](0017-ui-without-a-chart-library.md)).
- A job's live output is read the same way, asking for the events after the last one seen.
- Latency is bounded by the intervals: a new session shows once its CLI pushes it and the page reloads; a new issue or label after the next collection. A person who needs it sooner presses refresh.
- Open pages cost requests even when nothing changed; each request recomputes its figures (see [0005](0005-derived-state-computed-on-read.md)). The interval is the operator's lever.
- Tests and stories never wait for a real refresh: they hold answers behind gates (see [0018](0018-tests-never-depend-on-real-time.md)).

See [Concepts](../guide/concepts.md).
