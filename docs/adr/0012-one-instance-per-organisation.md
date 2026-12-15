# 0012. One instance per organisation

- Status: Accepted
- Date: 2026-11-27

## Context

The move to a hosted team instance ([0001](0001-team-instance-fed-by-a-cli.md)) brings accounts. Each team hosts its own instance, and the server belongs to the same organisation as the developers who feed it ([0002](0002-figures-not-conversations.md)). Its members already share the repositories, and the agents push with their own accounts. A multi-tenant design would put an organisation on every row and a tenant filter in every query, for a separation the hosting already gives.

Sending email would add a mail server to configure on every instance, and one more thing that can fail.

## Decision

- One instance serves one organisation. The data holds no organisation: every account sees every project.
- There are two roles, manager and dev. Managers administer the instance (projects, tokens, accounts, runner tokens, trackers, webhooks). Since 2026-12-01, any account may queue jobs, answer spec questions and merge.
- FactoryDeck sends no email. Invitation and reset links are made by a manager and handed over by hand.

## Consequences

- No tenant filter can be forgotten in a query, and no row can leak to another organisation. Two organisations run two instances.
- The first manager is created with a one-time setup code that the server prints in its log while no account exists.
- Invitation and reset links work once and are stored as hashes. A locked-out sole manager creates one with a command on the server ([Install](../guide/install.md)).
- Accounts are deactivated, never deleted: nothing they did is lost, and reactivation lets them sign in again. Deactivation ends their browser sessions, CLI connections, runner tokens and unused reset links. The last active manager cannot be deactivated.
- The CLI logs in by browser approval, a device flow: `factorydeck login` shows a code that a signed-in person approves. CLI connections (`fdk_`) are stored as hashes and expire after 30 days unused.
- A browser session is a random token in a cookie, stored as a hash, that expires 30 days after its last use. Passwords are hashed with scrypt.
- Sign-in attempts are limited per email address.
- Write routes accept only JSON bodies, so a form on another site cannot send one with the session cookie.
- Fine-grained permissions per project or per action are given up. A dev can queue a job or merge a pull request on any project from the site.

See [Team and accounts](../guide/admin/team-and-accounts.md).
