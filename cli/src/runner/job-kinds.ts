import {
  displayReference,
  parseReference,
} from '../../../src/issues/reference.ts';
import { cut, masked } from './texts.ts';

export const INCOMPLETE_JOB = 'The job sent by the instance is incomplete.';
const KIND_LENGTH = 40;
const MAX_ID = 2_147_483_647;
const MAX_COMMENT_URL = 500;
const CONTROL = /\p{Cc}/gu;
const UNSAFE_IN_URL = /[\s\p{Cc}]/u;
const LINEAR_ROOT = 'https://linear.app/';

export interface JobOrder {
  kind: string;
  issue?: unknown;
  reference?: unknown;
  tracker?: unknown;
  issueKind?: unknown;
  commentUrl?: unknown;
  pullRequest?: unknown;
  remote: string;
}

export interface JobTracker {
  kind: string;
  site: string;
}

interface Base {
  reference: string;
  bug: boolean;
  tracker: JobTracker | null;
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

export function jobReference(order: {
  issue?: unknown;
  reference?: unknown;
}): string | undefined {
  const { issue, reference } = order;
  if (reference !== undefined && reference !== null) {
    return typeof reference === 'string'
      ? (parseReference(reference) ?? undefined)
      : undefined;
  }
  return isId(issue) ? String(issue) : undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function trackerOf(value: unknown): JobTracker | null | undefined {
  if (value === undefined || value === null) return null;
  if (!isRecord(value)) return undefined;
  const { kind, site } = value;
  if (typeof kind !== 'string' || typeof site !== 'string' || site === '') {
    return undefined;
  }
  return { kind, site };
}

// GitHub and GitLab ignore letter case in repository paths, and the instance
// sends the remote in lower case while their comment URLs keep the real one.
function underRemote(url: string, remote: string): boolean {
  const root = `https://${remote}/`;
  if (!url.startsWith('https://')) return false;
  if (url.slice(0, root.length).toLowerCase() !== root.toLowerCase()) {
    return false;
  }
  const base = URL.parse(root);
  const parsed = URL.parse(url);
  return (
    base !== null &&
    parsed !== null &&
    parsed.origin === base.origin &&
    parsed.pathname.toLowerCase().startsWith(base.pathname.toLowerCase())
  );
}

export interface LinearTicket {
  kind?: 'linear';
  site: string;
  reference: string;
}

export interface JiraTicket {
  kind: 'jira';
  site: string;
  reference: string;
}

function onLinearTicket(url: string, { site, reference }: LinearTicket) {
  if (url.slice(0, LINEAR_ROOT.length).toLowerCase() !== LINEAR_ROOT) {
    return false;
  }
  const parsed = URL.parse(url);
  if (parsed === null) return false;
  const ticket = `/${site}/issue/${reference}`;
  return parsed.pathname === ticket || parsed.pathname.startsWith(`${ticket}/`);
}

function isJiraSite(site: string): boolean {
  const parsed = URL.parse(site);
  return (
    parsed !== null &&
    parsed.protocol === 'https:' &&
    parsed.port === '' &&
    parsed.origin === site.toLowerCase()
  );
}

function onJiraTicket(url: string, { site, reference }: JiraTicket) {
  if (!isJiraSite(site)) return false;
  if (url.slice(0, site.length).toLowerCase() !== site.toLowerCase()) {
    return false;
  }
  const path = url.slice(site.length);
  if (!path.startsWith('/browse/')) return false;
  const rest = path.slice('/browse/'.length);
  return (
    rest === reference ||
    rest.startsWith(`${reference}?`) ||
    rest.startsWith(`${reference}#`)
  );
}

export function isSafeCommentUrl(
  value: unknown,
  remote: string,
  ticket?: LinearTicket | JiraTicket,
): value is string {
  if (typeof value !== 'string') return false;
  if (value.length > MAX_COMMENT_URL || UNSAFE_IN_URL.test(value)) {
    return false;
  }
  const parsed = URL.parse(value);
  if (parsed === null || parsed.protocol !== 'https:') return false;
  if (ticket === undefined) return underRemote(value, remote);
  return ticket.kind === 'jira'
    ? onJiraTicket(value, ticket)
    : onLinearTicket(value, ticket);
}

function incomplete(): TaskRead {
  return { status: 'failed', failure: INCOMPLETE_JOB };
}

function answerUrlSafe(
  commentUrl: unknown,
  remote: string,
  base: Base,
): commentUrl is string {
  const { tracker, reference } = base;
  if (tracker === null) return isSafeCommentUrl(commentUrl, remote);
  const { kind, site } = tracker;
  if (kind !== 'linear' && kind !== 'jira') return false;
  return isSafeCommentUrl(commentUrl, remote, { kind, site, reference });
}

export function taskOf(order: JobOrder): TaskRead {
  const { kind } = order;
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
  const reference = jobReference(order);
  const tracker = trackerOf(order.tracker);
  if (reference === undefined || tracker === undefined) return incomplete();
  const base: Base = { reference, bug: order.issueKind === 'bug', tracker };
  if (kind === 'build' || kind === 'fix') {
    return { status: 'ok', task: { kind, ...base } };
  }
  return kind === 'answer' ? answerTask(order, base) : changesTask(order, base);
}

function answerTask(order: JobOrder, base: Base): TaskRead {
  const { commentUrl, remote } = order;
  if (!answerUrlSafe(commentUrl, remote, base)) return incomplete();
  return { status: 'ok', task: { kind: 'answer', ...base, commentUrl } };
}

function changesTask(order: JobOrder, base: Base): TaskRead {
  const { commentUrl, pullRequest, remote } = order;
  if (!isSafeCommentUrl(commentUrl, remote)) return incomplete();
  if (!isId(pullRequest)) return incomplete();
  return {
    status: 'ok',
    task: { kind: 'changes', ...base, commentUrl, pullRequest },
  };
}

const NOBODY = (who: 'the skill' | 'a skill'): string =>
  `Nobody is at the terminal: wherever ${who} asks the person, follow its steps for when the person is not there, and do not wait for a person to merge. This run ends when your turn ends: start every agent you need (worker, debugger, reviewer, shipper, spec check) in the foreground and wait for its result before going on, never end your turn while an agent or a command you started still runs, and so go through the whole skill (review, score, ship, merge or hand-over) within this run.`;

const CONTINUE =
  'If an earlier attempt left a branch or a worktree for this issue, continue from it rather than failing to create it.';

type AnswerTask = Extract<Task, { kind: 'answer' }>;
type ChangesTask = Extract<Task, { kind: 'changes' }>;

function answerPrompt(n: string, task: AnswerTask): string {
  const { bug, commentUrl: url } = task;
  const states = task.tracker !== null;
  const record = bug
    ? `the bug report of issue ${n} as the check-bug skill does with the person`
    : `the spec of issue ${n} as the check-spec skill does with the person`;
  const work = bug
    ? `fix bug ${n} with the fix-bug skill, only that bug`
    : `build issue ${n} with the build-feature skill, only that issue`;
  const ask = bug
    ? 'as the check-bug skill does before a fix'
    : 'as the check-spec skill does before a build';
  const without = bug ? 'without fixing' : 'without building';
  const toReady = states
    ? `If issue ${n} is still in the needs-spec state, move it from the needs-spec state to the ready state.`
    : `If issue ${n} still has the needs-spec label, move its labels from the needs-spec label to the ready label.`;
  const toNeedsSpec = states
    ? 'move the issue from the ready state to the needs-spec state'
    : "move the issue's labels from the ready label to the needs-spec label";
  return `A person answered the spec questions of issue ${n} in this comment: ${url}. Read it. If issue ${n} is closed, change nothing and say so in your final report. ${toReady} Write each answer into ${record}. If every question is now settled, add its checked line, then ${work}; if an earlier attempt left a branch or a worktree for this issue, continue from it. Otherwise post the questions still open on the issue ${ask}, ${toNeedsSpec}, hand the issue to the person, and stop ${without}. ${NOBODY('a skill')}`;
}

function changesPrompt(n: string, task: ChangesTask): string {
  const { bug, commentUrl: url } = task;
  const p = String(task.pullRequest);
  const states = task.tracker !== null;
  const skill = bug ? 'fix-bug skill' : 'build-feature skill';
  const builder = bug ? 'as its debugger does' : 'as its worker does';
  const toWorking = states
    ? `move issue ${n} from the review state to the working state`
    : `move the labels of issue ${n} from the review label to the working label`;
  return `A person reviewed pull request #${p} of issue ${n} and asked for changes in this comment: ${url}. Read it. If pull request #${p} is no longer open, change nothing and say so in your final report. Otherwise ${toWorking}, then address that comment as a follow-up of the ${skill}: work on pull request #${p}'s head branch as it is on the git host, in a worktree beside the clone (reuse the one already there for that branch after bringing it to the git host's state), make the change ${builder}, have it reviewed, ship it as an update of pull request #${p}, then score it and merge it or hand it to the person as the skill does. Work only on pull request #${p}. ${NOBODY('the skill')}`;
}

export function promptFor(task: Task): string {
  const n = displayReference(task.reference);
  switch (task.kind) {
    case 'build':
      return `Build issue ${n} with the build-feature skill. Build only issue ${n}; take no other issue of the queue. ${CONTINUE} ${NOBODY('the skill')}`;
    case 'fix':
      return `Fix bug ${n} with the fix-bug skill. Fix only bug ${n}; take no other bug of the queue. If issue ${n} is closed, change nothing and say so in your final report. ${CONTINUE} ${NOBODY('the skill')}`;
    case 'answer':
      return answerPrompt(n, task);
    case 'changes':
      return changesPrompt(n, task);
  }
}
