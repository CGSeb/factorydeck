import type { RunCli } from './command.ts';
import { type Json, PAGE_SIZE, objects } from './parse.ts';

export interface Api {
  run: RunCli;
  project: string;
  now: () => string;
}

export function gitlabApi(
  run: RunCli,
  repository: string,
  now: () => string,
): Api {
  return { run, project: `projects/${encodeURIComponent(repository)}`, now };
}

export function updatedQuery(since: Date | null): URLSearchParams {
  const query = new URLSearchParams({ order_by: 'updated_at', sort: 'asc' });
  if (since !== null) query.set('updated_after', since.toISOString());
  return query;
}

export async function pages(
  { run, project }: Api,
  resource: string,
  query: URLSearchParams,
): Promise<Json[]> {
  const rows: Json[] = [];
  for (let page = 1; ; page += 1) {
    query.set('per_page', String(PAGE_SIZE));
    query.set('page', String(page));
    const found = objects(
      await run(['api', `${project}/${resource}?${query.toString()}`]),
      resource,
    );
    rows.push(...found);
    if (found.length < PAGE_SIZE) return rows;
  }
}
