# 0017. A UI without a chart library

- Status: Accepted
- Date: 2026-11-22

## Context

The first interface drew its charts with Recharts. The redesign of November 2026 asked for light charts: token splits, bars per day, meters, histograms, timelines. They had to size to their container, work on a phone, follow a light and a dark theme, and read well with a screen reader. A chart library brought its own markup, colours and axes to fight, weight in the bundle, and output that axe and the stories could hardly check.

The same redesign set how every component of `src/ui` is built, so that agents building pages in parallel produce one consistent interface.

## Decision

- Charts are plain HTML and CSS components in `src/ui/components/`, with no chart library and no canvas. Recharts was removed.
- Every colour, size and motion comes from the `--fd-*` design tokens; a component never names a colour of its own.
- Components take their content and colours from their caller and never read the URL or an API. The page owns its state, in its URL.

## Consequences

- Each chart has an accessible name and a hidden table of its values, so a screen reader gets the figures, not a picture.
- `scripts/check-design-colors.ts`, run by `pnpm lint`, fails on a colour written outside the design folder; the dark theme only redefines tokens.
- Components are easy to render in Storybook with any data, since they fetch nothing ([0018](0018-tests-never-depend-on-real-time.md)).
- No layout shift: content that stays on screen does not move while data loads. A page loads through `useRefreshing`, whose `scope` keeps the last data on screen while a filter or period reloads, and a `PageHeader` whose summary is still loading gets `pending`.
- Browser storage holds only per-browser comfort settings, such as the sidebar fold, the theme, the last project and milestone or folded groups, never sent to the server. Everything else a page shows is in its URL, so a link shows the same view to a colleague.
- Every chart type is code we write and maintain; there are no axes, gridlines or zoom unless we build them.
- The page reloads its data by polling ([0009](0009-refresh-by-polling.md)).
