# Notifications

A manager gives a project webhooks so FactoryDeck posts factory events to the team's Slack or Discord channels, or to any service that takes a JSON webhook. FactoryDeck calls out to the webhook: the instance need not be reachable from the internet, and private channels work.

Webhooks live in the `Notifications` tab of a project's settings page (`Projects`, then the project's name).

## What you see

- With no webhook, `No webhook yet.`
- Otherwise one row per webhook: its name, its kind (`Slack`, `Discord`, `Generic webhook`), a short hint of its URL (`hooks.slack.com/…x9Kq`), its events, `Off` when it is turned off, and its last delivery. Each row has `Send test`, `Edit` and `Remove`.
- `Add webhook` under the list. A project has at most 10 webhooks.
- A warning when the server has no `FACTORYDECK_PUBLIC_URL`: messages then carry no link to FactoryDeck. Another when it has no `FACTORYDECK_SECRET_KEY`: you cannot add webhooks or change their URLs until it is set.

## What you can do

### Add a webhook

1. Click `Add webhook`.
2. Choose the `Kind`:
   - `Slack`: create an app in your workspace (api.slack.com/apps), turn on Incoming Webhooks, add one to the channel and copy its URL (`https://hooks.slack.com/services/…`).
   - `Discord`: in the channel settings, `Integrations` › `Webhooks` › `New Webhook` › `Copy Webhook URL` (needs the Manage Webhooks permission).
   - `Generic webhook`: any `http` or `https` URL; FactoryDeck sends it a JSON `POST` for each event.
3. Give it a `Name`, shown in FactoryDeck only (for example `#factory-alerts`), and paste the `URL`.
4. Tick the `Events` it should post, keep `Enabled` ticked, and click `Save webhook`.
5. Click `Send test` on its row: the channel receives `Test message` and the row shows `Sent` or `Failed: <reason>`.

The URL is stored encrypted with the instance's secret key and never shown again, only its hint.

### Change or remove a webhook

- `Edit` changes the name, the events, whether it is enabled, or the URL (leave `URL` empty to keep it). The kind cannot change. A new URL clears the last delivery times.
- Turning a webhook off, or unticking an event, drops its messages not sent yet.
- `Remove` stops posting to that channel and drops the messages not sent yet.

## The events

Every message title starts with `[<project name>]`, and each message links to the matching FactoryDeck page when the public URL is set.

| Event                  | When it is posted                                                                              | What the message says                                                                                                                                                                           |
| ---------------------- | ---------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Job failed`           | A job of the project fails, whatever ended it (the agent, a runner that stopped or restarted). | `Build failed · #12 <title>` (or `Fix`, `Answer`, `Changes`), the failure, the run number and the runner, with links to the job and the issue.                                                  |
| `Pull request merged`  | A pull or merge request that closes at least one issue of the project is merged.               | `Merged · Pull request #34 <title>`, the issues it closes, and whether it merged without a person, after a person or by a person, with links to the issue and the pull request.                 |
| `Merge refused`        | A review report refuses the merge: its score is below the threshold, or its gates failed.      | `Merge refused · Pull request #34 <title>`, the score and threshold and why, the issues it closes, with links to review the issue and to open the report. Each refused review round posts once. |
| `Waiting for a person` | An open issue starts waiting for someone, as the `Your move` panel of the Overview shows it.   | `Waiting for a person · #12 <title>` and the reason: `Blocked`, `Spec question`, `Below threshold (<score>)` or `Gates failed`, with a link to answer or review it.                             |

A webhook with both `Merge refused` and `Waiting for a person` gets one message for a refused report, the `Merge refused` one.

### When messages arrive

FactoryDeck finds merges, refusals and waiting issues when it collects the project from its git host, so they arrive after the next collection; a failed job posts at once. Each channel gets its messages in order. A delivery that fails is tried again a few times before it is marked failed.

FactoryDeck never posts history: adding a project, changing its remote or upgrading posts nothing about the past, and a new webhook gets only events after its creation. An issue that keeps waiting gets no reminder; it posts again only when a new wait starts.

## How to read the figures

| Figure                                      | What it means                                                                                                            |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `No message sent yet.`                      | The webhook has never delivered or failed.                                                                               |
| `Last sent <time ago>`                      | The latest delivery succeeded.                                                                                           |
| `Last delivery failed <time ago>: <reason>` | The latest delivery failed after its retries (`HTTP 404`, `Timed out after 10 s`…). Check the URL, then use `Send test`. |

## See also

- [Projects](projects.md)
- [Overview](../pages/overview.md)
- [Jobs](../pages/jobs.md)
- [Install and host FactoryDeck](../install.md)
