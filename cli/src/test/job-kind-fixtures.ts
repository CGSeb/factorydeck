import { readFile } from 'node:fs/promises';
import path from 'node:path';
import {
  type ClaimedRunBody,
  type JobTest,
  RUN,
  acceptRuns,
  claims,
  completed,
  fakeAgent,
  makeRemote,
  start,
} from './job-fixtures.ts';
import { CLAIM } from './runner-fixtures.ts';

export interface KindRun extends ClaimedRunBody {
  kind?: string;
  issueKind?: string | null;
  commentUrl?: string | null;
  pullRequest?: number | null;
}

export const URL_12 =
  'https://git.example.test/acme/widgets/issues/12#issuecomment-7';

export const BUILD =
  'Build issue #12 with the build-feature skill. Build only issue #12; take no other issue of the queue. If an earlier attempt left a branch or a worktree for this issue, continue from it rather than failing to create it. Nobody is at the terminal: wherever the skill asks the person, follow its steps for when the person is not there, and do not wait for a person to merge. This run ends when your turn ends: start every agent you need (worker, debugger, reviewer, shipper, spec check) in the foreground and wait for its result before going on, never end your turn while an agent or a command you started still runs, and so go through the whole skill (review, score, ship, merge or hand-over) within this run.';
export const FIX =
  'Fix bug #12 with the fix-bug skill. Fix only bug #12; take no other bug of the queue. If issue #12 is closed, change nothing and say so in your final report. If an earlier attempt left a branch or a worktree for this issue, continue from it rather than failing to create it. Nobody is at the terminal: wherever the skill asks the person, follow its steps for when the person is not there, and do not wait for a person to merge. This run ends when your turn ends: start every agent you need (worker, debugger, reviewer, shipper, spec check) in the foreground and wait for its result before going on, never end your turn while an agent or a command you started still runs, and so go through the whole skill (review, score, ship, merge or hand-over) within this run.';
export const ANSWER_FEATURE = `A person answered the spec questions of issue #12 in this comment: ${URL_12}. Read it. If issue #12 is closed, change nothing and say so in your final report. If issue #12 still has the needs-spec label, move its labels from the needs-spec label to the ready label. Write each answer into the spec of issue #12 as the check-spec skill does with the person. If every question is now settled, add its checked line, then build issue #12 with the build-feature skill, only that issue; if an earlier attempt left a branch or a worktree for this issue, continue from it. Otherwise post the questions still open on the issue as the check-spec skill does before a build, move the issue's labels from the ready label to the needs-spec label, hand the issue to the person, and stop without building. Nobody is at the terminal: wherever a skill asks the person, follow its steps for when the person is not there, and do not wait for a person to merge. This run ends when your turn ends: start every agent you need (worker, debugger, reviewer, shipper, spec check) in the foreground and wait for its result before going on, never end your turn while an agent or a command you started still runs, and so go through the whole skill (review, score, ship, merge or hand-over) within this run.`;
export const ANSWER_BUG = `A person answered the spec questions of issue #12 in this comment: ${URL_12}. Read it. If issue #12 is closed, change nothing and say so in your final report. If issue #12 still has the needs-spec label, move its labels from the needs-spec label to the ready label. Write each answer into the bug report of issue #12 as the check-bug skill does with the person. If every question is now settled, add its checked line, then fix bug #12 with the fix-bug skill, only that bug; if an earlier attempt left a branch or a worktree for this issue, continue from it. Otherwise post the questions still open on the issue as the check-bug skill does before a fix, move the issue's labels from the ready label to the needs-spec label, hand the issue to the person, and stop without fixing. Nobody is at the terminal: wherever a skill asks the person, follow its steps for when the person is not there, and do not wait for a person to merge. This run ends when your turn ends: start every agent you need (worker, debugger, reviewer, shipper, spec check) in the foreground and wait for its result before going on, never end your turn while an agent or a command you started still runs, and so go through the whole skill (review, score, ship, merge or hand-over) within this run.`;
export const CHANGES_FEATURE = `A person reviewed pull request #34 of issue #12 and asked for changes in this comment: ${URL_12}. Read it. If pull request #34 is no longer open, change nothing and say so in your final report. Otherwise move the labels of issue #12 from the review label to the working label, then address that comment as a follow-up of the build-feature skill: work on pull request #34's head branch as it is on the git host, in a worktree beside the clone (reuse the one already there for that branch after bringing it to the git host's state), make the change as its worker does, have it reviewed, ship it as an update of pull request #34, then score it and merge it or hand it to the person as the skill does. Work only on pull request #34. Nobody is at the terminal: wherever the skill asks the person, follow its steps for when the person is not there, and do not wait for a person to merge. This run ends when your turn ends: start every agent you need (worker, debugger, reviewer, shipper, spec check) in the foreground and wait for its result before going on, never end your turn while an agent or a command you started still runs, and so go through the whole skill (review, score, ship, merge or hand-over) within this run.`;
export const CHANGES_BUG = `A person reviewed pull request #34 of issue #12 and asked for changes in this comment: ${URL_12}. Read it. If pull request #34 is no longer open, change nothing and say so in your final report. Otherwise move the labels of issue #12 from the review label to the working label, then address that comment as a follow-up of the fix-bug skill: work on pull request #34's head branch as it is on the git host, in a worktree beside the clone (reuse the one already there for that branch after bringing it to the git host's state), make the change as its debugger does, have it reviewed, ship it as an update of pull request #34, then score it and merge it or hand it to the person as the skill does. Work only on pull request #34. Nobody is at the terminal: wherever the skill asks the person, follow its steps for when the person is not there, and do not wait for a person to merge. This run ends when your turn ends: start every agent you need (worker, debugger, reviewer, shipper, spec check) in the foreground and wait for its result before going on, never end your turn while an agent or a command you started still runs, and so go through the whole skill (review, score, ship, merge or hand-over) within this run.`;

export const ANSWER: Partial<KindRun> = { kind: 'answer', commentUrl: URL_12 };
export const CHANGES: Partial<KindRun> = {
  kind: 'changes',
  commentUrl: URL_12,
  pullRequest: 34,
};
export const INCOMPLETE = 'The job sent by the instance is incomplete.';

export function withoutIssueKind(fields: Partial<KindRun>): KindRun {
  const run: KindRun = { ...RUN, ...fields };
  delete run.issueKind;
  return run;
}

export async function promptOf(
  t: JobTest,
  run: KindRun,
  program = 'claude',
): Promise<string> {
  await makeRemote(t);
  await fakeAgent(t, program, 'exit 0');
  claims(t, [run]);
  acceptRuns(t);
  void start(t);
  await completed(t);
  return readFile(path.join(t.fake, 'stdin.txt'), 'utf8');
}

export async function failureOf(t: JobTest, run: unknown): Promise<unknown> {
  let claimed = false;
  t.server.route(CLAIM, () => {
    if (claimed) return { status: 204 };
    claimed = true;
    return { status: 200, body: { run } };
  });
  acceptRuns(t);
  void start(t);
  return completed(t);
}

export function failedWith(failure: string): unknown {
  return { outcome: 'failed', exitCode: null, result: null, failure };
}
