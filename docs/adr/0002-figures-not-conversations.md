# 0002. Store figures and labels, not conversations

- Status: Accepted
- Date: 2026-11-27

## Context

Session logs hold everything an agent saw and wrote: prompts, file contents, command outputs, sometimes secrets. FactoryDeck needs very little of it to show cost, flow and friction. Since the local version, it has kept figures only, so the dashboard never becomes a copy of the team's conversations and code.

Moving to a hosted instance fed by a CLI ([0001](0001-team-instance-fed-by-a-cli.md)) made the question sharper: anything kept now leaves the developer's machine. Yet the details of a friction (the command that failed, its error, its output) are what make the Frictions page useful for a retrospective. The instance belongs to the same organisation as the developers, so sending those details is acceptable, as long as known secrets do not travel with them.

## Decision

- FactoryDeck stores figures and labels: tokens, models, times, session titles, sub-agent descriptions, branches, skills launched, closing lines, issue and pull request labels. No prompt text and no file content is stored.
- Of the comments of pull or merge requests, only the text of serenity reports is kept.
- Friction details (commands, errors, outputs, hook messages) are sent by the CLI and stored on the server.
- The CLI prepares those details: it cleans them, caps their length and masks known secrets before they leave the machine.

## Consequences

- A user prompt is stored as a time marker, never as text; costs are computed from the stored tokens when shown.
- Masking prefers hiding too much over too little: a false positive only blurs a friction, a miss leaks a secret.
- Masking and cleaning happen in the CLI's readers only. The server stores the details it receives as they are and does not mask them again.
- Details live and die with their friction: deleting a friction deletes its details.
- A friction sent without details still counts, and shows that no details were sent.
- A friction report marked as handed over stores only the keys of its friction groups and their counts, not their texts.
- Questions that need the conversation itself (why an agent chose something) cannot be answered from FactoryDeck; the logs on the developer's machine remain the source for that.
