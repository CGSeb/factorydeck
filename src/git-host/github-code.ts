import { numberReferences } from '../issues/reference.ts';
import { githubChecks } from './checks.ts';
import type { RunCli } from './command.ts';
import { rereadFrom, searchAll } from './github-search.ts';
import { requestReports } from './report.ts';
import { webUrl } from './report-text.ts';
import {
  type CodeReader,
  type Json,
  byNumber,
  closedInBody,
  field,
  list,
  object,
  positive,
  requiredTime,
  text,
  time,
} from './parse.ts';
import { ticketCloses } from './ticket-closes.ts';
import type { RequestRecord, RequestState } from './types.ts';

const REQUEST_FIELDS =
  'number,title,state,isDraft,headRefName,url,createdAt,mergedAt,closedAt,updatedAt,body,closingIssuesReferences,statusCheckRollup,comments';

function requestState(value: unknown): RequestState {
  const state = text(value).toUpperCase();
  if (state === 'MERGED') return 'merged';
  if (state === 'CLOSED') return 'closed';
  return 'open';
}

function sameRepository(reference: Json, repository: string): boolean {
  const repo = reference['repository'];
  const login = text(field(field(repo, 'owner'), 'login'));
  const name = text(field(repo, 'name'));
  if (login === '' || name === '') return true;
  return `${login}/${name}`.toLowerCase() === repository.toLowerCase();
}

function closesOf(value: unknown, repository: string, body: unknown): string[] {
  const numbers = list(value).flatMap((reference) => {
    const number = positive(reference['number']);
    return number === undefined || !sameRepository(reference, repository)
      ? []
      : [number];
  });
  const closes = [...new Set(numbers)].sort((a, b) => a - b);
  return numberReferences(closes.length > 0 ? closes : closedInBody(body));
}

export function githubRequest(
  row: Json,
  repository: string,
  now: string,
  team: string | null = null,
): RequestRecord | undefined {
  const number = positive(row['number']);
  if (number === undefined) return undefined;
  const createdAt = requiredTime(row['createdAt'], now);
  return {
    number,
    title: text(row['title']),
    state: requestState(row['state']),
    draft: row['isDraft'] === true,
    headBranch: text(row['headRefName']),
    url: text(row['url']),
    createdAt,
    mergedAt: time(row['mergedAt']),
    closedAt: time(row['closedAt']),
    updatedAt: requiredTime(row['updatedAt'], createdAt),
    closes:
      team === null
        ? closesOf(row['closingIssuesReferences'], repository, row['body'])
        : ticketCloses(team, row['headRefName'], row['body']),
    checks: githubChecks(row['statusCheckRollup']),
    ...reportsOf(row['comments']),
  };
}

function reportsOf(
  comments: unknown,
): Pick<RequestRecord, 'report' | 'reports' | 'reportTexts'> {
  return requestReports(
    list(comments).map((comment) => ({
      body: text(comment['body']),
      createdAt: time(comment['createdAt']),
      commentUrl: webUrl(text(comment['url'])),
    })),
  );
}

export function githubCodeReader(
  run: RunCli,
  repository: string,
  now: () => string = () => new Date().toISOString(),
  team: string | null = null,
): CodeReader {
  async function view(number: number): Promise<RequestRecord | undefined> {
    const args = ['pr', 'view', String(number), '--repo', repository];
    const row = object(
      await run([...args, '--json', REQUEST_FIELDS]),
      'pr view',
    );
    return githubRequest(row, repository, now(), team);
  }

  return {
    requests: async (since) => {
      const at = now();
      const rows = await searchAll(
        { run, repository, kind: 'pr', fields: REQUEST_FIELDS },
        rereadFrom(since),
      );
      return byNumber(
        rows.flatMap((row) => githubRequest(row, repository, at, team) ?? []),
      );
    },
    pendingRequests: async (numbers) => {
      const rows: RequestRecord[] = [];
      for (const number of numbers) {
        const request = await view(number);
        if (request !== undefined) rows.push(request);
      }
      return rows;
    },
  };
}
