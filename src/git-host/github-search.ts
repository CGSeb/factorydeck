import { RUN_MARGIN_MS } from '../notifications/found.ts';
import type { RunCli } from './command.ts';
import { searchTime } from './github-timeline.ts';
import { type Json, PAGE_SIZE, objects, time } from './parse.ts';

/**
 * Where an incremental read starts. GitHub's search index can show a change after a read that started
 * later than the change, so each read covers again the same margin as the notifications' window.
 */
export function rereadFrom(since: Date | null): Date | null {
  return since === null ? null : new Date(since.getTime() - RUN_MARGIN_MS);
}

export interface Search {
  run: RunCli;
  repository: string;
  kind: 'issue' | 'pr';
  fields: string;
}

function searchArgs(
  { repository, kind, fields }: Search,
  cursor: string | null,
  after: string,
): string[] {
  const search = [
    'sort:updated-asc',
    ...(cursor === null ? [] : [`updated:${after}${cursor}`]),
  ].join(' ');
  return [
    kind,
    'list',
    '--repo',
    repository,
    '--state',
    'all',
    '--limit',
    String(PAGE_SIZE),
    '--search',
    search,
    '--json',
    fields,
  ];
}

export async function searchAll(
  query: Search,
  since: Date | null,
): Promise<Json[]> {
  const rows: Json[] = [];
  let cursor = since === null ? null : searchTime(since);
  let after = '>=';
  for (;;) {
    const page = objects(
      await query.run(searchArgs(query, cursor, after)),
      `${query.kind} list`,
    );
    rows.push(...page);
    const last = time(page.at(-1)?.['updatedAt']);
    if (page.length < PAGE_SIZE || last === null) return rows;
    const next = searchTime(last);
    after = next === cursor ? '>' : '>=';
    cursor = next;
  }
}
