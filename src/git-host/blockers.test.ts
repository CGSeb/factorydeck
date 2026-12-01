import { describe, expect, it } from 'vitest';
import { graphqlData, withoutBlockerField } from './blockers.ts';
import type { RunCli } from './command.ts';
import { githubBlockers } from './github-blockers.ts';
import { gitlabBlockers } from './gitlab-blockers.ts';

type Issue = { number: number; open: boolean; updatedAt: string };

const T1 = '2026-03-02T10:00:00Z';
const T2 = '2026-03-05T10:00:00Z';

function issues(open: number, closed: number): Issue[] {
  return Array.from({ length: open + closed }, (_, index) => ({
    number: index + 1,
    open: index < open,
    updatedAt: index === open ? T2 : T1,
  }));
}

function fieldOf(args: string[], name: string): string | undefined {
  return args.find((arg) => arg.startsWith(`${name}=`))?.slice(name.length + 1);
}

function selected(all: Issue[], args: string[]): Issue[] {
  const query = fieldOf(args, 'query') ?? '';
  const since = fieldOf(args, 'since');
  return all.filter((issue) => {
    if (/states: \[OPEN\]|state: opened/.test(query) && !issue.open) {
      return false;
    }
    if (/states: \[CLOSED\]|state: closed/.test(query) && issue.open) {
      return false;
    }
    return (
      since === undefined || Date.parse(issue.updatedAt) >= Date.parse(since)
    );
  });
}

function fakeHost(
  all: Issue[],
  host: 'github' | 'gitlab',
): { run: RunCli; calls: string[][] } {
  const calls: string[][] = [];
  const run: RunCli = (args) => {
    calls.push(args);
    const start = Number(fieldOf(args, 'after') ?? '0');
    const rows = selected(all, args);
    const page = rows.slice(start, start + 100);
    const connection = {
      nodes: page.map((issue) =>
        host === 'github'
          ? {
              number: issue.number,
              blockedBy: {
                nodes: [{ number: 1, repository: { id: 'R_1' } }],
              },
            }
          : {
              iid: String(issue.number),
              blockedByIssues: { nodes: [{ iid: '1', projectId: 4 }] },
            },
      ),
      pageInfo: {
        hasNextPage: start + 100 < rows.length,
        endCursor: String(start + 100),
      },
    };
    return Promise.resolve(
      host === 'github'
        ? { data: { repository: { id: 'R_1', issues: connection } } }
        : {
            data: {
              project: { id: 'gid://gitlab/Project/4', issues: connection },
            },
          },
    );
  };
  return { run, calls };
}

const READERS = {
  github: githubBlockers,
  gitlab: gitlabBlockers,
} as const;

describe.each(['github', 'gitlab'] as const)(
  'reading the blockers on %s',
  (host) => {
    const read = READERS[host];

    it('reads 250 open issues in 3 calls at a later run', async () => {
      const fake = fakeHost(issues(250, 40), host);
      const found = await read(fake.run, 'example-org/example-app', {
        since: new Date(T2),
        closedUpdated: false,
      });
      expect(fake.calls).toHaveLength(3);
      expect(found?.size).toBe(250);
      expect(found?.get(2)).toEqual([1]);
      expect(found?.get(1)).toEqual([]);
    });

    it('reads 250 open issues in 3 calls on a full read, closed ones included', async () => {
      const fake = fakeHost(issues(250, 0), host);
      const found = await read(fake.run, 'example-org/example-app', {
        since: null,
        closedUpdated: false,
      });
      expect(fake.calls).toHaveLength(3);
      expect(found?.size).toBe(250);
    });

    it('adds the closed issues updated since the last run', async () => {
      const fake = fakeHost(issues(250, 40), host);
      const found = await read(fake.run, 'example-org/example-app', {
        since: new Date(T2),
        closedUpdated: true,
      });
      expect(fake.calls).toHaveLength(4);
      expect(found?.size).toBe(251);
      expect(found?.has(251)).toBe(true);
      expect(found?.has(252)).toBe(false);
    });
  },
);

describe('a GraphQL answer about the blockers', () => {
  it('gives no blocker when its error says the field does not exist', async () => {
    const answer = {
      errors: [
        { message: "Field 'blockedByIssues' doesn't exist on type 'Issue'" },
      ],
    };
    await expect(
      withoutBlockerField('blockedByIssues', () => {
        graphqlData(answer, 'blockedByIssues');
        return Promise.resolve(new Map([[1, [2]]]));
      }),
    ).resolves.toBeNull();
    await expect(
      withoutBlockerField('blockedBy', () =>
        Promise.reject(
          new Error("gh: Field 'blockedBy' does not exist on type 'Issue'"),
        ),
      ),
    ).resolves.toBeNull();
  });

  it('fails the read on any other error', async () => {
    await expect(
      withoutBlockerField('blockedBy', () => {
        graphqlData(
          { errors: [{ message: 'Something went wrong' }] },
          'blockedBy',
        );
        return Promise.resolve(new Map());
      }),
    ).rejects.toThrow('Something went wrong');
    await expect(
      withoutBlockerField('blockedBy', () =>
        Promise.reject(new Error('gh did not answer within 30 seconds')),
      ),
    ).rejects.toThrow('gh did not answer within 30 seconds');
    await expect(
      withoutBlockerField('blockedBy', () =>
        Promise.reject(
          new Error(
            "gh: Field 'blockedByIssues' doesn't exist on type 'Issue'",
          ),
        ),
      ),
    ).rejects.toThrow("Field 'blockedByIssues'");
  });
});
