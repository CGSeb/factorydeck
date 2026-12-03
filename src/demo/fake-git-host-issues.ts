import type { FakeGitHostData } from './fake-git-host.ts';

type Row = Record<string, unknown>;

const ISSUE_ROUTE =
  /^\/repos\/([^/]+\/[^/]+)\/issues\/(\d+)\/(comments|labels)(\/.*)?$/;
const PAGE_SIZE = 30;

function page(query: URLSearchParams, rows: Row[]): Row[] {
  const size = Number(query.get('per_page') ?? String(PAGE_SIZE));
  const start = (Number(query.get('page') ?? '1') - 1) * size;
  return rows.slice(start, start + size);
}

function methodOf(args: readonly string[]): string {
  const index = args.indexOf('--method');
  return index === -1 ? 'GET' : (args[index + 1] ?? 'GET');
}

/** Answers the GitHub issue comment and label calls of the questions routes, or `undefined` for another endpoint. */
export function githubIssueAnswer(
  data: FakeGitHostData,
  args: readonly string[],
): unknown {
  const url = new URL(args.at(-1) ?? '', 'https://github.invalid/');
  const match = ISSUE_ROUTE.exec(url.pathname);
  if (match === null || match[1] !== data.repository) return undefined;
  const [, repository, number = '', resource] = match;
  const method = methodOf(args);
  if (resource === 'labels') return method === 'DELETE' ? {} : [];
  if (method !== 'POST') {
    return page(url.searchParams, data.issueComments?.[number] ?? []);
  }
  const id = Date.now();
  return {
    id,
    html_url: `https://github.com/${repository ?? ''}/issues/${number}#issuecomment-${String(id)}`,
  };
}
