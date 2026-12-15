# Team and accounts

On the Team page a manager sees every account, invites people, changes roles, hands out reset links and cuts off someone who left. One instance serves one team: every account sees every project.

## Roles

| Role      | Can                                                                                                                                               |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Manager` | Everything a dev can, plus the `Team`, `Projects` and `Issue trackers` pages and the runner tokens of the Runners page. The first account is one. |
| `Dev`     | Every dashboard page, the Jobs and Runners pages, and their own CLI connections.                                                                  |

## The first manager

Until the instance has an account, each start of the server writes a setup code to its log (`No account yet. Setup code: K7MQ2XRD`), so only someone who can read that log can set it up.

1. Open the instance in a browser: every page shows `Set up FactoryDeck`.
2. Type the setup code, your name, your email and a password of at least 12 characters.
3. Click `Create manager account`. You are signed in as the first manager.

## Signing in

Everyone signs in with their email and password. A session lasts 30 days after its last use. `Sign out`, in the account menu at the bottom of the sidebar, closes only that browser's session. After 10 failed sign-ins on one email within 15 minutes, that email is locked out for the rest of those 15 minutes.

When the server or its database does not answer, the app shows `Database unreachable. Try again in a moment.` or `Could not reach the server`, with a `Retry` button.

## What you see

- The header reads `<n> accounts · <m> managers`, with an `Invite` button.
- The table lists every account, active ones first: `Name`, `Email`, `Role`, `Status` (`Active` or `Deactivated`), `Last sign-in` and `CLI`, then an actions menu (`⋯`). Your own row carries a `You` tag.
- `Pending invitations` lists the invitations not used yet, with who invited and when they expire.

## What you can do

### Invite someone

1. Click `Invite`, type the email, choose `Dev` or `Manager`, and click `Create invitation`. FactoryDeck sends no email.
2. Copy the link with `Copy link` and send it to the person. It works once, for 7 days, and is shown only now.
3. The person opens it, types their name and a password of at least 12 characters, and clicks `Create account`.

In `Pending invitations`, `New link` replaces a lost link (the old one stops working) and `Revoke` cancels the invitation. You cannot invite an email that already has an account, even a deactivated one: reactivate it instead.

### Change a role

`Make manager` or `Make dev` in a row's menu applies at once, from the person's next click. You cannot change your own role, and the team always keeps at least one active manager.

### Reset a password

1. Choose `Reset password link` in the person's menu.
2. Copy the link that shows under the row and hand it over. It works once, for 24 hours. A new link replaces the previous one.
3. The person opens it, sees `Choose a new password`, and saves a new one. Every session of their account is signed out, and they are signed in again.

You cannot reset your own password from the Team page: another manager does it. When the only manager is locked out, run `pnpm account:reset-link <email> --origin <address>` on the server; it prints a reset link.

### Deactivate or reactivate an account

`Deactivate` (after a confirmation) cuts someone off at once:

- they are signed out everywhere and cannot sign in;
- their CLI connections are deleted, so their machines stop sending, and the runner of each of their machines goes with them;
- the runner tokens they created stop working, with their runners;
- their unused reset links stop working.

Nothing they did is deleted. `Reactivate` lets them sign in again with their password; their CLI must log in again, and their runner tokens do not come back. You cannot deactivate yourself or the last active manager.

### Disconnect a machine

`CLI connections` in a row's menu lists the machines where that person's CLI is logged in. `Disconnect` cuts one off, for example a lost laptop: its CLI stops sending until someone logs in again there.

## How to read the figures

| Figure         | What it means                                                                                  |
| -------------- | ---------------------------------------------------------------------------------------------- |
| `<n> accounts` | Every account of the instance, deactivated ones included. Pending invitations are not counted. |
| `<m> managers` | Every account with the manager role, deactivated ones included.                                |
| `Last sign-in` | When the person last signed in (`3 min ago`, `5 d ago`), or `Never`.                           |
| `CLI`          | How many machines have this account's CLI logged in now, or `—` for none.                      |

## See also

- [Projects](projects.md)
- [Issue trackers](trackers.md)
- [The factorydeck command](../cli.md)
- [Runners](../pages/runners.md)
- [Install and host FactoryDeck](../install.md)
