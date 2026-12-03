import { cut, masked } from './texts.ts';

export const INCOMPLETE_JOB = 'The job sent by the instance is incomplete.';
const KIND_LENGTH = 40;
const MAX_ID = 2_147_483_647;
const MAX_COMMENT_URL = 500;
const CONTROL = /\p{Cc}/gu;
const UNSAFE_IN_URL = /[\s\p{Cc}]/u;

export interface JobOrder {
  kind: string;
  issue: number;
  issueKind?: unknown;
  commentUrl?: unknown;
  pullRequest?: unknown;
  remote: string;
}

interface Base {
  issue: number;
  bug: boolean;
}

export type Task =
  | (Base & { kind: 'build' | 'fix' })
  | (Base & { kind: 'answer'; commentUrl: string })
  | (Base & { kind: 'changes'; commentUrl: string; pullRequest: number });

export type TaskRead =
  { status: 'ok'; task: Task } | { status: 'failed'; failure: string };

export function shownKind(kind: string): string {
  return cut(masked(kind).replaceAll(CONTROL, ''), KIND_LENGTH);
}

function isId(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= 1 &&
    value <= MAX_ID
  );
}

function underRemote(url: string, remote: string): boolean {
  const slash = remote.indexOf('/');
  const host = slash === -1 ? remote : remote.slice(0, slash);
  const rest = slash === -1 ? '/' : `${remote.slice(slash)}/`;
  const prefix = `https://${host}`;
  const start = url.slice(0, prefix.length);
  if (
    !start.startsWith('https://') ||
    start.toLowerCase() !== prefix.toLowerCase()
  ) {
    return false;
  }
  if (!url.slice(prefix.length).startsWith(rest)) return false;
  const base = URL.parse(`${prefix}${rest}`);
  const parsed = URL.parse(url);
  return (
    base !== null &&
    parsed !== null &&
    parsed.origin === base.origin &&
    parsed.pathname.startsWith(base.pathname)
  );
}

export function isSafeCommentUrl(
  value: unknown,
  remote: string,
): value is string {
  if (typeof value !== 'string') return false;
  if (value.length > MAX_COMMENT_URL || UNSAFE_IN_URL.test(value)) {
    return false;
  }
  const parsed = URL.parse(value);
  if (parsed === null || parsed.protocol !== 'https:') return false;
  return underRemote(value, remote);
}

function incomplete(): TaskRead {
  return { status: 'failed', failure: INCOMPLETE_JOB };
}

export function taskOf(order: JobOrder): TaskRead {
  const { kind, issue, remote } = order;
  if (
    kind !== 'build' &&
    kind !== 'fix' &&
    kind !== 'answer' &&
    kind !== 'changes'
  ) {
    return {
      status: 'failed',
      failure: `This runner cannot run ${shownKind(kind)} jobs: update the factorydeck CLI.`,
    };
  }
  if (!isId(issue)) return incomplete();
  const bug = order.issueKind === 'bug';
  if (kind === 'build' || kind === 'fix') {
    return { status: 'ok', task: { kind, issue, bug } };
  }
  const { commentUrl, pullRequest } = order;
  if (!isSafeCommentUrl(commentUrl, remote)) return incomplete();
  if (kind === 'answer') {
    return { status: 'ok', task: { kind, issue, bug, commentUrl } };
  }
  if (!isId(pullRequest)) return incomplete();
  return {
    status: 'ok',
    task: { kind, issue, bug, commentUrl, pullRequest },
  };
}

const NOBODY = (who: 'the skill' | 'a skill'): string =>
  `Nobody is at the terminal: wherever ${who} asks the person, follow its steps for when the person is not there, and do not wait for a person to merge. This run ends when your turn ends: start every agent you need (worker, debugger, reviewer, shipper, spec check) in the foreground and wait for its result before going on, never end your turn while an agent or a command you started still runs, and so go through the whole skill (review, score, ship, merge or hand-over) within this run.`;

const CONTINUE =
  'If an earlier attempt left a branch or a worktree for this issue, continue from it rather than failing to create it.';

function answerPrompt(n: string, url: string, bug: boolean): string {
  const record = bug
    ? `the bug report of issue #${n} as the check-bug skill does with the person`
    : `the spec of issue #${n} as the check-spec skill does with the person`;
  const work = bug
    ? `fix bug #${n} with the fix-bug skill, only that bug`
    : `build issue #${n} with the build-feature skill, only that issue`;
  const ask = bug
    ? 'as the check-bug skill does before a fix'
    : 'as the check-spec skill does before a build';
  const without = bug ? 'without fixing' : 'without building';
  return `A person answered the spec questions of issue #${n} in this comment: ${url}. Read it. If issue #${n} is closed, change nothing and say so in your final report. If issue #${n} still has the needs-spec label, move its labels from the needs-spec label to the ready label. Write each answer into ${record}. If every question is now settled, add its checked line, then ${work}; if an earlier attempt left a branch or a worktree for this issue, continue from it. Otherwise post the questions still open on the issue ${ask}, move the issue's labels from the ready label to the needs-spec label, hand the issue to the person, and stop ${without}. ${NOBODY('a skill')}`;
}

function changesPrompt(
  n: string,
  url: string,
  p: string,
  bug: boolean,
): string {
  const skill = bug ? 'fix-bug skill' : 'build-feature skill';
  const builder = bug ? 'as its debugger does' : 'as its worker does';
  return `A person reviewed pull request #${p} of issue #${n} and asked for changes in this comment: ${url}. Read it. If pull request #${p} is no longer open, change nothing and say so in your final report. Otherwise move the labels of issue #${n} from the review label to the working label, then address that comment as a follow-up of the ${skill}: work on pull request #${p}'s head branch as it is on the git host, in a worktree beside the clone (reuse the one already there for that branch after bringing it to the git host's state), make the change ${builder}, have it reviewed, ship it as an update of pull request #${p}, then score it and merge it or hand it to the person as the skill does. Work only on pull request #${p}. ${NOBODY('the skill')}`;
}

export function promptFor(task: Task): string {
  const n = String(task.issue);
  switch (task.kind) {
    case 'build':
      return `Build issue #${n} with the build-feature skill. Build only issue #${n}; take no other issue of the queue. ${CONTINUE} ${NOBODY('the skill')}`;
    case 'fix':
      return `Fix bug #${n} with the fix-bug skill. Fix only bug #${n}; take no other bug of the queue. If issue #${n} is closed, change nothing and say so in your final report. ${CONTINUE} ${NOBODY('the skill')}`;
    case 'answer':
      return answerPrompt(n, task.commentUrl, task.bug);
    case 'changes':
      return changesPrompt(
        n,
        task.commentUrl,
        String(task.pullRequest),
        task.bug,
      );
  }
}
