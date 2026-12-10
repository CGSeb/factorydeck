import { numberReferences } from '../issues/reference.ts';
import { gitlabChecks } from './checks.ts';
import type { RunCli } from './command.ts';
import { requestReports } from './report.ts';
import { noteUrl } from './report-text.ts';
import { type Api, gitlabApi, pages, updatedQuery } from './gitlab-api.ts';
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

function requestState(value: unknown): RequestState {
  const state = text(value);
  if (state === 'merged') return 'merged';
  if (state === 'closed' || state === 'locked') return 'closed';
  return 'open';
}

function closesOf(
  value: unknown,
  projectId: unknown,
  description: unknown,
): string[] {
  const numbers = list(value).flatMap((issue) => {
    const number = positive(issue['iid']);
    const otherProject =
      projectId !== undefined &&
      issue['project_id'] !== undefined &&
      issue['project_id'] !== projectId;
    return number === undefined || otherProject ? [] : [number];
  });
  const closes = [...new Set(numbers)].sort((a, b) => a - b);
  return numberReferences(
    closes.length > 0 ? closes : closedInBody(description),
  );
}

export function gitlabRequest(
  row: Json,
  closes: unknown,
  now: string,
  { notes = [], team = null }: { notes?: unknown; team?: string | null } = {},
): RequestRecord | undefined {
  const number = positive(row['iid']);
  if (number === undefined) return undefined;
  const createdAt = requiredTime(row['created_at'], now);
  return {
    number,
    title: text(row['title']),
    state: requestState(row['state']),
    draft: row['draft'] === true || row['work_in_progress'] === true,
    headBranch: text(row['source_branch']),
    url: text(row['web_url']),
    createdAt,
    mergedAt: time(row['merged_at']),
    closedAt: time(row['closed_at']),
    updatedAt: requiredTime(row['updated_at'], createdAt),
    closes:
      team === null
        ? closesOf(
            closes,
            row['target_project_id'] ?? row['project_id'],
            row['description'],
          )
        : ticketCloses(team, row['source_branch'], row['description']),
    checks: gitlabChecks(field(row['head_pipeline'], 'status')),
    ...reportsOf(notes, text(row['web_url'])),
  };
}

function reportsOf(
  notes: unknown,
  requestUrl: string,
): Pick<RequestRecord, 'report' | 'reports' | 'reportTexts'> {
  return requestReports(
    list(notes)
      .filter((note) => note['system'] !== true)
      .map((note) => ({
        body: text(note['body']),
        createdAt: time(note['created_at']),
        commentUrl: noteUrl(requestUrl, positive(note['id'])),
      })),
  );
}

async function requestsOf(
  api: Api,
  numbers: number[],
  team: string | null,
): Promise<RequestRecord[]> {
  const found: RequestRecord[] = [];
  for (const iid of numbers) {
    const path = `${api.project}/merge_requests/${String(iid)}`;
    const detail = object(await api.run(['api', path]), 'merge request');
    const closes =
      team === null
        ? await pages(
            api,
            `merge_requests/${String(iid)}/closes_issues`,
            new URLSearchParams(),
          )
        : [];
    const notes = await pages(
      api,
      `merge_requests/${String(iid)}/notes`,
      new URLSearchParams({ order_by: 'created_at', sort: 'asc' }),
    );
    const record = gitlabRequest(detail, closes, api.now(), { notes, team });
    if (record !== undefined) found.push(record);
  }
  return found;
}

export function gitlabCodeReader(
  run: RunCli,
  repository: string,
  now: () => string = () => new Date().toISOString(),
  team: string | null = null,
): CodeReader {
  const api = gitlabApi(run, repository, now);
  return {
    requests: async (since) => {
      const query = updatedQuery(since);
      query.set('state', 'all');
      const rows = await pages(api, 'merge_requests', query);
      const numbers = rows.flatMap((row) => positive(row['iid']) ?? []);
      return byNumber(await requestsOf(api, numbers, team));
    },
    pendingRequests: (numbers) => requestsOf(api, numbers, team),
  };
}
