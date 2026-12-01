import type { FakeGitHostData } from './fake-git-host.ts';

type Row = Record<string, unknown>;

export type GraphqlField = (name: string) => string | undefined;

export type BlockersAnswer = { fail: string } | { answer: unknown };

function updatedAt(row: Row): number {
  const value = row['updatedAt'] ?? row['updated_at'];
  return new Date(typeof value === 'string' ? value : '').getTime();
}

function isOpen(data: FakeGitHostData, row: Row): boolean {
  return data.host === 'github'
    ? String(row['state']).toUpperCase() !== 'CLOSED'
    : row['state'] !== 'closed';
}

function rowsOf(data: FakeGitHostData, field: GraphqlField): Row[] {
  const query = field('query') ?? '';
  const state = /states?: \[?(OPEN|CLOSED|opened|closed|all)\]?/.exec(
    query,
  )?.[1];
  const since = field('since');
  return data.issues.filter((row) => {
    if (state === 'OPEN' || state === 'opened') {
      if (!isOpen(data, row)) return false;
    } else if (state === 'CLOSED' || state === 'closed') {
      if (isOpen(data, row)) return false;
    }
    return since === undefined || updatedAt(row) >= new Date(since).getTime();
  });
}

function page(field: GraphqlField, rows: Row[], node: (row: Row) => Row): Row {
  const query = field('query') ?? '';
  const size = Number(/issues\(first: (\d+)/.exec(query)?.[1] ?? '100');
  const start = Number(field('after') ?? '0');
  return {
    nodes: rows.slice(start, start + size).map(node),
    pageInfo: {
      hasNextPage: start + size < rows.length,
      endCursor: String(start + size),
    },
  };
}

function blockersOf(
  data: FakeGitHostData,
  number: unknown,
): { nodes: Row[] } | null {
  const found = data.blockedBy?.[String(number)];
  return found === null ? null : { nodes: found ?? [] };
}

export function fakeBlockersAnswer(
  data: FakeGitHostData,
  field: GraphqlField,
): BlockersAnswer {
  const github = data.host === 'github';
  if (data.noBlockerField === true) {
    const name = github ? 'blockedBy' : 'blockedByIssues';
    return {
      fail: `${github ? 'gh' : 'glab'}: Field '${name}' doesn't exist on type 'Issue'`,
    };
  }
  const rows = rowsOf(data, field);
  if (github) {
    return {
      answer: {
        data: {
          repository: {
            id: data.repositoryId ?? 'R_fake',
            issues: page(field, rows, (row) => ({
              number: row['number'],
              blockedBy: blockersOf(data, row['number']),
            })),
          },
        },
      },
    };
  }
  if (field('path') !== data.repository) {
    return { answer: { data: { project: null } } };
  }
  return {
    answer: {
      data: {
        project: {
          id: data.repositoryId ?? 'gid://gitlab/Project/1',
          issues: page(field, rows, (row) => ({
            iid: String(row['iid']),
            blockedByIssues: blockersOf(data, row['iid']),
          })),
        },
      },
    },
  };
}
