# Interface

The rules every page and component follows. New UI work reuses what is here before adding anything.

## Design tokens

Every colour, font, size, radius and spacing comes from the CSS custom properties of [`src/ui/design/tokens.css`](../../src/ui/design/tokens.css) (`--fd-*`), on `:root`. No component CSS names a colour of its own.

- **Text**: `--fd-ink`, `--fd-ink-2`, `--fd-muted`. **Surfaces**: `--fd-page`, `--fd-surface`, `--fd-surface-2`, `--fd-overlay`. **Lines**: `--fd-border`, `--fd-border-2`, `--fd-line`, `--fd-field-border`. **Fields**: `--fd-field-bg` (the `--fd-surface` white in the light theme, the `--fd-page` colour in the dark one).
- **Accent**: accent graphics (bars, meters, ticked checkboxes) are drawn in `--fd-accent-ink`; `--fd-accent` (deep green; the background of an accent button, whose text is `--fd-on-accent`, white), `--fd-accent-soft`, `--fd-accent-ink` (every use of the accent as text: empty-state eyebrows, the check of a chosen option, large token figures), `--fd-link`, `--fd-link-hover`. **Focus**: `--fd-focus`, the 2 px focus ring, which reaches 3:1 on the page and both surfaces in both themes. **Logo**: `--fd-logo-tile` (teal, `#0F766E`) and `--fd-logo-mark` (white), the same in both themes, draw the logo tile and its roof mark.
- **Tones**, a background and a text each: success, warning, info, danger, neutral (`--fd-success-bg` / `--fd-success`…).
- **Stage dots**: `--fd-stage-backlog` (a muted neutral), `--fd-stage-ready`, `--fd-stage-working`, `--fd-stage-review`, `--fd-stage-merged`, each at 3:1 or more on the surface in both themes. **Token kinds**: `--fd-kind-cache-read`, `--fd-kind-cache-write`, `--fd-kind-input`, `--fd-kind-output`.
- **Palettes** for projects, roles and categories are in `src/ui/design/palette.ts` (`projectColors`, `roleColors`); every one reaches 3:1 or more against `--fd-surface` in both themes (one value per colour, used by both; a test checks it), and `labelTextColor` (`src/ui/colors.ts`) picks the text on them. A component never picks a colour from a name: the caller gives it.
- **Dark theme**: `src/ui/design/theme-dark.css` redefines every colour token under `:root[data-theme='dark']`. Every text and background pair reaches 4.5:1 in both themes (`tokens.test.ts` and `theme.test.ts` check them).
- **Palettes of 3.0**: the colours follow the 3.0 mockups of `docs/design/3.0/`, a teal-to-green family: a light theme on a `#F2F4F3` page with white surfaces and a deep green accent, and a dark theme on a `#16221F` page with green-grey surfaces, a `#2C7A64` accent and mint text accents.
- **Font**: text and titles are Albert Sans (`--fd-font-body` and `--fd-font-display`, weights 400 to 800), bundled with the app from `@fontsource-variable/albert-sans`: no request goes to a font server. Code and identifiers use `--fd-font-mono`.
- Figures use tabular numbers (`font-variant-numeric: tabular-nums`). Albert Sans has no `tnum` feature, so its figures stay proportional where that rule applies.
- **Motion**: the duration and curve tokens of [Motion](#motion).

## Motion

Motion shows work moving through the factory and answers the last action. It never decorates. Content that stays on screen never moves while data loads (see [Layout](#layout)).

### Tokens

| Token                                                  | Value                         | Used for                                                        |
| ------------------------------------------------------ | ----------------------------- | --------------------------------------------------------------- |
| `--fd-motion-press`                                    | 120 ms                        | Press, hover, focus                                             |
| `--fd-motion-state`                                    | 200 ms                        | A filter or a state change, the skeleton fading out             |
| `--fd-motion-open` / `--fd-motion-close`               | 360 ms / 280 ms               | A panel opening / closing                                       |
| `--fd-motion-appear`                                   | 320 ms                        | Content appearing, bars resizing                                |
| `--fd-motion-stagger`                                  | 35 ms                         | Between rows rising in, the first 8 only: 280 ms at most in all |
| `--fd-motion-dialog-open` / `--fd-motion-dialog-close` | 260 ms / 180 ms               | A dialog appearing / leaving                                    |
| `--fd-motion-menu-open` / `--fd-motion-menu-close`     | 180 ms / 120 ms               | A popover menu appearing / leaving                              |
| `--fd-press-scale`                                     | 0.97                          | The scale of a pressed button                                   |
| `--fd-ease`                                            | `ease`                        | Press, hover, focus, state changes                              |
| `--fd-ease-panel`                                      | `cubic-bezier(.22,.61,.36,1)` | Panels opening and closing                                      |
| `--fd-ease-appear`                                     | `cubic-bezier(.2,.7,.2,1)`    | Content appearing, bars resizing                                |

Under `prefers-reduced-motion: reduce` every duration token is `0ms` and `--fd-press-scale` is 1 (`src/ui/design/motion.css`), so nothing in the interface moves: transitions are instant, dialogs and menus appear and leave at once, buttons do not scale, the skeleton shows its base colour without a shimmer, the refresh spinner stands still and the pulse stops.

The shared utilities of `src/ui/design/motion.css` are global classes: `fd-rise` (fades in and moves up 6 px), `fd-fade` (fades in), `fd-answer` (fades in over 200 ms: a message that answers an action), `fd-grow` (a bar growing from 0 to its width) and `fd-pulse` (opacity 1 → 0.45 → 1 every 2 s, the only loop besides the skeleton shimmer). `staggerStyle(i)` (`src/ui/design/motion.ts`) delays row `i` (from 0) by `min(i, 8) × 35 ms`, so rows from the 9th appear with the last delayed one.

`Skeleton` (`src/ui/components/`) draws the shapes of a page while it first loads: lines, table rows, cards and bars, in `--fd-surface-2` with a shimmer towards `--fd-border` (1.4 s, `ease`). A page renders one `Skeleton`, so assistive technology hears `Loading` once. `SkeletonSwap` takes `ready` and the content: when `ready` turns true the content renders in place at once and the skeleton stays over it for 200 ms, fading out, then is removed; under reduced motion it is removed at once.

### Moments

The motion each moment of a page follows, when that page uses it.

| Moment                           | What the user sees                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| -------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| First load                       | A skeleton with the exact shapes of the page: summary line, stage bar, table rows with their group gaps. When the data arrives the skeleton fades out and rows rise 6 px into place, 35 ms apart. Only on the first paint of a page.                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Reload (period, filter, project) | No skeleton: the last data stays on screen. The control answers at once, before any data; when the answer lands, the new figures appear and bars ease to their new size. A second click restarts the wait, never stacks it.                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| Fold and unfold                  | The panel's height eases open in 360 ms while its rows fade in; it closes in 280 ms, the rows fading first and the height following. The chevron turns at the same pace. Nothing above the group moves.                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| Stage filter                     | The chosen segment keeps its full colour; the others fade. The list below swaps groups without sliding.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| Live update                      | An issue that changes stage arrives in its new group with a wash that fades; counts and the stage bar move with it. A refresh that brings nothing new animates nothing.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| Something running                | A slow 2 s pulse on the dot of a running job or build: the only loop besides the skeleton.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| Answers to an action             | Build, Merge, Send: the button presses in (scale 0.97 for 120 ms), then shows its waiting text without changing size; the message that follows (the `role="alert"` or `role="status"` text under it) fades in over 200 ms, each time its text changes and again when the same text returns after another failure. The `role` region itself stays on the page, so a screen reader announces each new text.                                                                                                                                                                                                                                                              |
| Dialog                           | The backdrop fades in over 200 ms and the dialog rises from 98 % scale, 10 px lower and 0 opacity in 260 ms (`--fd-ease-appear`). A close (Cancel, `Escape`, the backdrop, the end of the action) fades both out in 180 ms with an ease-in, the dialog to 98 % scale and 6 px lower; the focus moves at once, the dialog no longer answers the keyboard or the pointer, and the fading backdrop still catches clicks. A dialog whose page goes away leaves at once; when one dialog closes and another opens in the same action, only the second fades in. A dialog that closes over another one still open (a prompt over the tracker dialog) fades out the same way. |
| Popover menu                     | The account menu, the Team row menu, a `Select` list and the `Waiting on` pop-up fade in over 180 ms while moving 4 px from the side they open on (`--fd-ease-appear`, no scale), and fade out in 120 ms, a close caused by a scroll or a resize included. Pressing the trigger while a menu fades out reopens it at once; a `Select` applies the chosen value at the press.                                                                                                                                                                                                                                                                                           |

### Never

- A skeleton over data already on screen, or a skeleton whose shapes differ from the page.
- Bounce or spring overshoot, parallax, page transitions.
- Counting numbers up from zero.
- Animating every row on each refresh.
- Moving content above the thing that changed.
- Any motion when the system asks for reduced motion.

## Components

Components live in `src/ui/components/`; each has Storybook stories, one per state, and every story passes an axe check. They take their content and colours from the caller and never read the URL or an API. Controls hold no state beyond focus and hover: the page owns the value, in its URL.

- **Amounts and labels**: `TokenAmount` (tokens with the tooltip of cost and kinds), `StageBadge`, `SessionStateBadge`, `SerenityBadge`, `RoundsBadge`, `ProjectTag`, `RoleTag`. A label always says its meaning in text: colour is never the only cue.
- **Controls**: `PeriodPills`, `FilterPills`, `StageStrip`, `SortSelect`, `ProjectPill`, `RefreshControl`, `ShowMore`.
- **Drop-down menus**: every drop-down menu of the app is the one `Select` component, the look and behaviour of the project select, never the browser's own list: in a form (the milestone of a project's automation, the host of its Git host section, the role of the invite dialog) it takes the width, height, font and border of the field it replaces, and in a table cell (the rules tables) the height of the cell's other fields. It works with the keyboard (`ArrowUp`, `ArrowDown`, `Home`, `End`, `Enter`, `Space`; `Escape` closes the list without closing a dialog around it). The list opens below its field, or above when there is more room there, is never cut by a dialog, a scroll box or the edge of the window, fits the room it has and scrolls beyond it, and on a phone is no wider than the window less its side margins. It closes when the page, a table or a dialog around it scrolls, or when the window is resized; scrolling the list itself keeps it open. An option can be disabled: it is dimmed, reached with the arrows but chosen neither by `Enter` nor by a click, and still shown when it is the current value. The list sits on `--fd-surface` with `--fd-radius-card`, a 1 px `--fd-border` border, `--fd-shadow-pop` and 4 px padding; its options are 36 px tall with an 8 px radius, the option under the pointer or the keyboard on `--fd-surface-2`, the chosen one in bold with a check mark on its right. The chevron of the field turns half a turn in `--fd-motion-state` while the list is open. A refused field is announced invalid, with its error attached, and shows a red border.
- **Layout**: `Sidebar`, `PageHeader`, `Panel`, `DataTable`, `SplitPage`, `StatusLine`, `WarningBanner`, `Dialog`, `EmptyState`, `Icon` (inline SVG, no icon package).
- **Dialogs**: every modal dialog is drawn by the one `DialogShell`: the backdrop and the panel, on `--fd-surface` with `--fd-radius-dialog`, a deep shadow (`--fd-shadow-pop` under `--fd-shadow-tooltip`), 24 px padding and its title in 20 px bold, centred in the window. `Dialog` is the alert dialog: a text, Cancel and an optional danger action; it keeps `role="dialog"`.
- **Buttons**: three kinds. **Primary** (`--fd-accent` fill, white text): the one main action of a dialog or a page header. **Ghost** (`--fd-neutral-bg`): Cancel and the secondary actions. **Danger**: an outline in `--fd-danger`, on a transparent background. Two sizes: the default one (13 px bold text, 9 px radius, 32 px tall), and the page action (14 px text, 10 px radius, 44 px tall) for the actions of the issue and job pages. A pressed button scales to 0.97. A button that waits (`Queuing…`, `Sending…`, `Checking with Linear…`) takes the width of the wider of its resting and waiting labels (`ButtonLabel`), so it never changes size. The Build, Fix and Answer button of a table row, a board card or the issue page summary is a ghost button with a `--fd-field-border` border, which keeps it visible on the page background, 21 px tall, the height of the job status link that replaces it in the same place, so the row, the card and the summary line keep their height. Buttons that remove a row (`Remove`, `Revoke`, `Disconnect`) are ghost buttons; the danger kind is the confirming action of an alert dialog.
- **Fields**: inputs, text areas and the `Select` field have a 10 px radius and the `--fd-field-border` border, on `--fd-field-bg` (`--fd-surface` in the light theme, `--fd-page` in the dark one); a refused field (`aria-invalid="true"`) has a `--fd-danger-strong` border. Focus shows the 2 px `--fd-focus` ring at once.
- **Work**: `IssueCard`, `StageColumn`, `IssueTimeline`, `IssueSummary`.
- **Charts**: `SplitBar` and `SplitLegend`, `DayBars`, `BarCell`, `SubAgentTimeline`, and for stats `StatFigure`, `TrendBars`, `StackBars`, `PairBars`, `ScoreHistogram`, `CountBars`, `RangeStrip`. The stats components and `SubAgentTimeline` hold no workflow vocabulary; the caller writes labels, nouns, help texts and formatters.

## Charts

Charts are plain HTML and CSS, with no chart library and no canvas. They size to their container, never cause a horizontal scroll at 360 px, have no axes, gridlines or zoom, and read well with a screen reader: each has an accessible name and a hidden table of its values. Tooltips share one style. Colours are tokens, or the palette colours the caller gives.

### Shapes

- `StatFigure` is a tile on `--fd-surface-2`, 12 px radius and 14 px padding: its label in muted 12 px, its value in 28 px extra-bold, then one line with its `n` first and its variation after it, which wraps to two lines when the tile is too narrow. An optional note sits on its own line below. With too little data, the value is `—` and that line says only `Not enough data`.
- Horizontal bars have rounded ends. The meter of a table cell (`BarCell`) is 8 px tall; the bars of `CountBars` are 10 px. Column bars (`TrendBars`, `DayBars`, `ScoreHistogram`, `StackBars`, `PairBars`) have rounded tops.
- `SplitBar` leaves a 2 px gap between its parts; for token kinds it keeps the four kinds and their `--fd-kind-*` tokens.

### First paint and later data

- **First paint**: bars grow from zero only when the chart mounts. Horizontal bars (`BarCell`, `CountBars`, `SplitBar`, `SubAgentTimeline`) grow from their left edge with `fd-grow`, rows 35 ms apart, the stagger stopping after row 8; column bars grow upward from their base in the same 320 ms and curve (`fd-grow-up`, `src/ui/components/charts.css`), all at once.
- **Later data**: a reload under `useRefreshing` (a period or a filter, an automatic refresh) keeps the chart mounted. A bar whose size changed eases to its new size in `--fd-motion-appear`; a bar that did not change does not move; a row a refresh adds grows alone; a row a refresh removes leaves without animation. A `RangeStrip` dot whose value changed eases to its new place.
- Under reduced motion every bar appears at its size, horizontal and column alike.

### Sub-agent timeline

`SubAgentTimeline` draws a session's sub-agents on the session's own clock: one line per sub-agent, every sub-agent of the session (no cap, no `Show more`), sorted by start, sub-agents with no start last and ties in the order given. A session with no sub-agents is not drawn by it.

- Each line shows the description in bold, cut with an ellipsis, its full text in the chart tooltip on hover (an empty description falls back to the agent type, then `—`); a muted line `<role> · <work item> · <start> · <duration>`, the work item a link to its issue page or `—`; a track with a bar in the role's colour from its start to its end on the session's span; and its tokens on the right.
- Above the lines, four muted time marks spread evenly from the session's first to its last activity: `HH:MM` when the span falls within one day, `<day>, HH:MM` when it crosses midnight. Each mark sits at the time it shows (the first at the left edge, the last at the right edge, the two others centred on their time), whatever the width of its text. A mark identical to the one before it is left blank and moves no other mark.
- **Missing times**: a sub-agent with no start keeps its line, with start and duration `—` and an empty track; a sub-agent with a start and no end shows a 4 px mark at its start; when the session span is unknown, no time marks show and every track is empty.
- **Minimum bar**: a bar is never narrower than 4 px, so a very short sub-agent stays visible. A span of zero length puts every bar at the left edge at that minimum, with one time mark.
- **Motion**: bars grow on first paint and again when the session drawn changes. When only the span moves (the last activity of a live session), bars and marks take their new place at once; a bar eases only when its own start, end or tokens change, and a sub-agent a refresh adds grows alone.
- The track is on `--fd-page`, 26 px tall with an 8 px radius; bars sit 4 px inside it with a 6 px radius.
- **Narrow widths**: below 560 px wide, each line stacks, the description and the muted line on top, the track and the tokens on a row below.

## Layout

- **No layout shift**: content that stays on screen does not move while data loads. A page loads through `useRefreshing` (`src/ui/skills-api.ts`), which keeps the last data on screen while a filter or the period reloads; a `PageHeader` whose summary loads gets `pending`, so the title, summary and period pills sit at the same place on every page; controls built from loaded data stay with their last values.
- The main column is `--fd-page-max` wide, centred, with `--fd-gutter` padding (16 px below 480 px). The sidebar is 232 px wide, 64 px folded.
- From 1024 px wide nothing scrolls horizontally; tables scroll inside their box. From 360 px no page scrolls horizontally.
- Fold and unfold are not animated under `prefers-reduced-motion: reduce`.

## Focus after a removal

Once a row is removed, the focus goes to one of two places, by page:

- **The add button**: on the [Issue trackers](trackers.md#removing-a-connection) and [Projects](projects.md#removing-a-project) pages, and for the [pending invitations](accounts.md#invitations) of the Team page. The focus moves only when it would be lost, nowhere without a usable add button, and to the page title when the add button leaves the page.
- **The row's place**: on the [Runners](runners.md#removing-a-runner) page, for `Remove` and for [`Revoke`](runners.md#the-runner-tokens-section). The focus goes to the `Remove` or `Revoke` button of the row that took the removed row's place, and to the page itself when that row has no such button or no row is left.

A runner is never added by hand (it registers itself), so the runners table has no add button to land on. A person who cleans up the Runners page removes or revokes several rows in a row: staying at the same place in the list keeps the keyboard where they were.

A new management page follows the add-button rule, unless its rows are removed in a series like the Runners page's. The page's own product document says which rule it follows.

## Browser storage

Only per-browser comfort settings, never sent to the server: the sidebar fold (`factorydeck.sidebar`), the theme (`factorydeck.theme`), and the last project and milestone chosen (`factorydeck.project`, `factorydeck.milestone`), which a list page whose URL names none puts back into its URL (see [Project select](navigation.md#project-select)). Every read and write survives a `localStorage` that throws. Everything else that a page shows is in its URL.
