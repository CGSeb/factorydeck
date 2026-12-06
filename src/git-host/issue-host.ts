import type { GitHostKind } from '../team/host-cli.ts';
import {
  REPOSITORY_NOT_FOUND,
  endpoints,
  unreachableHost,
} from '../team/token-check.ts';
import {
  type IssueCli,
  type IssueCliResult,
  hostMessage,
} from './issue-cli.ts';
import {
  type Json,
  PAGE_SIZE,
  field,
  isJson,
  positive,
  text,
  time,
} from './parse.ts';
import type { LabelChange } from './types.ts';

export const MAX_COMMENT_BODY = 65_536;

export interface IssueComment {
  url: string;
  author: string | null;
  createdAt: string;
  body: string;
}

export type HostOutcome<T> =
  { ok: true; value: T } | { ok: false; error: string };

export interface IssueHost {
  comments: () => Promise<HostOutcome<IssueComment[]>>;
  post: (body: string) => Promise<HostOutcome<string>>;
  moveLabels: (from: string, to: string) => Promise<HostOutcome<null>>;
}

export interface IssueTarget {
  gitHost: GitHostKind;
  host: string;
  path: string;
  issue: number;
  issueUrl: string;
}

type Failed = Extract<IssueCliResult, { ok: false }>;

function authorOf(user: unknown, key: string): string | null {
  const login = text(field(user, key));
  return login === '' ? null : login;
}

function commentOf(row: Json, target: IssueTarget): IssueComment | undefined {
  const createdAt = time(row['created_at']);
  if (createdAt === null) return undefined;
  const body = text(row['body']).slice(0, MAX_COMMENT_BODY);
  if (target.gitHost === 'github') {
    return {
      url: text(row['html_url']),
      author: authorOf(row['user'], 'login'),
      createdAt,
      body,
    };
  }
  if (row['system'] === true || row['internal'] === true) return undefined;
  if (row['confidential'] === true) return undefined;
  const id = positive(row['id']);
  if (id === undefined) return undefined;
  return {
    url: noteUrl(target, id),
    author: authorOf(row['author'], 'username'),
    createdAt,
    body,
  };
}

function noteUrl(target: IssueTarget, id: number): string {
  return `${target.issueUrl}#note_${String(id)}`;
}

function secondOf(at: string): number {
  return Math.floor(Date.parse(at) / 1000);
}

function latest(comments: readonly IssueComment[]): IssueComment | undefined {
  let found: IssueComment | undefined;
  for (const comment of comments) {
    if (found === undefined || comment.createdAt >= found.createdAt) {
      found = comment;
    }
  }
  return found;
}

export function questionsComment(
  comments: readonly IssueComment[],
  needsSpec: readonly LabelChange[],
): IssueComment | undefined {
  const changes = [...needsSpec].sort((a, b) =>
    a.at < b.at ? -1 : a.at > b.at ? 1 : 0,
  );
  const addedAt = changes.findLastIndex((change) => change.added);
  const added = changes[addedAt];
  if (added === undefined) return latest(comments);
  const removed = changes.slice(0, addedAt).findLast((change) => !change.added);
  const until = secondOf(added.at);
  const after = removed === undefined ? undefined : secondOf(removed.at);
  return latest(
    comments.filter((comment) => {
      const second = secondOf(comment.createdAt);
      return second <= until && (after === undefined || second > after);
    }),
  );
}

function issuePath(target: IssueTarget): string | undefined {
  const urls = endpoints(target);
  return urls === undefined
    ? undefined
    : `${urls.repository}/issues/${String(target.issue)}`;
}

function commentsPath(target: IssueTarget, base: string, page: number): string {
  const query = new URLSearchParams({
    per_page: String(PAGE_SIZE),
    page: String(page),
  });
  if (target.gitHost === 'gitlab') {
    query.set('sort', 'asc');
    query.set('order_by', 'created_at');
    return `${base}/notes?${query.toString()}`;
  }
  return `${base}/comments?${query.toString()}`;
}

function refused(
  target: IssueTarget,
  result: Failed,
  write: boolean,
): { ok: false; error: string } {
  return { ok: false, error: hostMessage(target, result, write) };
}

async function readComments(
  cli: IssueCli,
  target: IssueTarget,
  base: string,
  timeoutMs: number,
): Promise<HostOutcome<IssueComment[]>> {
  const deadline = Date.now() + timeoutMs;
  const comments: IssueComment[] = [];
  for (let page = 1; ; page += 1) {
    const left = deadline - Date.now();
    if (left <= 0) return { ok: false, error: unreachableHost(target.host) };
    const result = await cli(['api', commentsPath(target, base, page)], left);
    if (!result.ok) return refused(target, result, false);
    if (!Array.isArray(result.value)) {
      return { ok: false, error: unreachableHost(target.host) };
    }
    const rows = result.value.filter(isJson);
    comments.push(...rows.flatMap((row) => commentOf(row, target) ?? []));
    if (result.value.length < PAGE_SIZE) return { ok: true, value: comments };
  }
}

export async function postComment(
  cli: IssueCli,
  target: IssueTarget,
  {
    base,
    body,
    refusal = (result) => hostMessage(target, result, true),
  }: { base: string; body: string; refusal?: (result: Failed) => string },
): Promise<HostOutcome<string>> {
  const resource = target.gitHost === 'github' ? 'comments' : 'notes';
  const result = await cli([
    'api',
    '--method',
    'POST',
    '--raw-field',
    `body=${body}`,
    `${base}/${resource}`,
  ]);
  if (!result.ok) return { ok: false, error: refusal(result) };
  if (target.gitHost === 'github') {
    const url = text(field(result.value, 'html_url'));
    return url === ''
      ? { ok: false, error: unreachableHost(target.host) }
      : { ok: true, value: url };
  }
  const id = positive(field(result.value, 'id'));
  return id === undefined
    ? { ok: false, error: unreachableHost(target.host) }
    : { ok: true, value: noteUrl(target, id) };
}

async function moveLabels(
  cli: IssueCli,
  target: IssueTarget,
  base: string,
  { from, to }: { from: string; to: string },
): Promise<HostOutcome<null>> {
  if (target.gitHost === 'gitlab') {
    const result = await cli([
      'api',
      '--method',
      'PUT',
      '--raw-field',
      `add_labels=${to}`,
      '--raw-field',
      `remove_labels=${from}`,
      base,
    ]);
    return result.ok
      ? { ok: true, value: null }
      : refused(target, result, true);
  }
  const added = await cli([
    'api',
    '--method',
    'POST',
    '--raw-field',
    `labels[]=${to}`,
    `${base}/labels`,
  ]);
  if (!added.ok) return refused(target, added, true);
  const removed = await cli([
    'api',
    '--method',
    'DELETE',
    `${base}/labels/${encodeURIComponent(from)}`,
  ]);
  if (removed.ok || removed.status === 404) return { ok: true, value: null };
  return refused(target, removed, true);
}

const NOT_FOUND: { ok: false; error: string } = {
  ok: false,
  error: REPOSITORY_NOT_FOUND,
};

export function issueHost(
  cli: IssueCli,
  target: IssueTarget,
  timeoutMs: number,
): IssueHost {
  const base = issuePath(target);
  return {
    comments: () =>
      base === undefined
        ? Promise.resolve(NOT_FOUND)
        : readComments(cli, target, base, timeoutMs),
    post: (body) =>
      base === undefined
        ? Promise.resolve(NOT_FOUND)
        : postComment(cli, target, { base, body }),
    moveLabels: (from, to) =>
      base === undefined
        ? Promise.resolve(NOT_FOUND)
        : moveLabels(cli, target, base, { from, to }),
  };
}

export type LabelRemoval =
  | { ok: true; removed: string[] }
  | { ok: false; removed: string[]; failure: Failed };

const NO_ISSUE_PATH: Failed = {
  ok: false,
  failure: 'not-found',
  status: undefined,
  message: '',
};

export async function removeIssueLabels(
  cli: IssueCli,
  target: Omit<IssueTarget, 'issueUrl'>,
  labels: readonly string[],
): Promise<LabelRemoval> {
  const base = issuePath({ ...target, issueUrl: '' });
  if (base === undefined) {
    return { ok: false, removed: [], failure: NO_ISSUE_PATH };
  }
  if (target.gitHost === 'gitlab') {
    const result = await cli([
      'api',
      '--method',
      'PUT',
      '--raw-field',
      `remove_labels=${labels.join(',')}`,
      base,
    ]);
    if (!result.ok && result.status !== 404) {
      return { ok: false, removed: [], failure: result };
    }
    return { ok: true, removed: [...labels] };
  }
  const removed: string[] = [];
  for (const label of labels) {
    const result = await cli([
      'api',
      '--method',
      'DELETE',
      `${base}/labels/${encodeURIComponent(label)}`,
    ]);
    if (!result.ok && result.status !== 404) {
      return { ok: false, removed, failure: result };
    }
    removed.push(label);
  }
  return { ok: true, removed };
}
