import { describe, expect, it } from 'vitest';
import { ghIssue, ghRequest } from '../test/git-host.ts';
import type { RunCli } from './command.ts';
import { githubCodeReader } from './github-code.ts';
import { githubIssueReader } from './github-issues.ts';
import { gitlabCodeReader } from './gitlab-code.ts';
import { gitlabIssueReader } from './gitlab-issues.ts';

const NOW = '2026-03-05T10:00:00.000Z';
const SINCE = new Date('2026-03-01T00:00:00.000Z');
const READ = { since: SINCE, closedUpdated: true };

function recorder(answer: (args: string[]) => unknown): {
  run: RunCli;
  seen: string[][];
} {
  const seen: string[][] = [];
  return {
    seen,
    run: async (args) => {
      seen.push(args);
      return answer(args);
    },
  };
}

function githubAnswer(args: string[]): unknown {
  if (args[0] === 'issue') return [ghIssue(1, '2026-03-02T10:00:00Z')];
  if (args[0] === 'pr' && args[1] === 'list') return [ghRequest(4, [1], [])];
  if (args[0] === 'pr') return ghRequest(Number(args[2]), [1], []);
  if (args.includes('graphql')) {
    return {
      data: {
        repository: {
          id: 'R1',
          issues: { nodes: [], pageInfo: { hasNextPage: false } },
        },
      },
    };
  }
  return [];
}

function gitlabAnswer(args: string[]): unknown {
  const path = args[1] ?? '';
  if (args.includes('graphql')) {
    return {
      data: {
        project: {
          id: 'P1',
          issues: { nodes: [], pageInfo: { hasNextPage: false } },
        },
      },
    };
  }
  if (/\/issues\?/.test(path)) return [{ iid: 3, updated_at: NOW }];
  if (/\/merge_requests\?/.test(path)) return [{ iid: 4, updated_at: NOW }];
  if (/\/merge_requests\/\d+$/.test(path)) return { iid: 4, updated_at: NOW };
  return [];
}

describe('issue and code readers', () => {
  it('reads GitHub issues without reading a pull request', async () => {
    const { run, seen } = recorder(githubAnswer);
    const reader = githubIssueReader(run, 'example-org/example-app', () => NOW);
    expect((await reader.issues(SINCE)).map(({ number }) => number)).toEqual([
      1,
    ]);
    await reader.milestones();
    await reader.blockers(READ);
    expect(seen.map((args) => args[0])).not.toContain('pr');
    expect(seen.some((args) => args.join(' ').includes('/pulls'))).toBe(false);
  });

  it('reads GitHub pull requests without reading an issue', async () => {
    const { run, seen } = recorder(githubAnswer);
    const reader = githubCodeReader(run, 'example-org/example-app', () => NOW);
    expect((await reader.requests(SINCE)).map(({ number }) => number)).toEqual([
      4,
    ]);
    expect(
      (await reader.pendingRequests([5, 6])).map(({ number }) => number),
    ).toEqual([5, 6]);
    expect(seen.map((args) => args.slice(0, 2).join(' '))).toEqual([
      'pr list',
      'pr view',
      'pr view',
    ]);
  });

  it('reads GitLab issues without reading a merge request', async () => {
    const { run, seen } = recorder(gitlabAnswer);
    const reader = gitlabIssueReader(
      run,
      'example-group/example-api',
      () => NOW,
    );
    expect((await reader.issues(SINCE)).map(({ number }) => number)).toEqual([
      3,
    ]);
    await reader.milestones();
    await reader.blockers(READ);
    expect(seen.some((args) => args.join(' ').includes('merge_requests'))).toBe(
      false,
    );
  });

  it('reads GitLab merge requests without reading an issue', async () => {
    const { run, seen } = recorder(gitlabAnswer);
    const reader = gitlabCodeReader(
      run,
      'example-group/example-api',
      () => NOW,
    );
    expect((await reader.requests(SINCE)).map(({ number }) => number)).toEqual([
      4,
    ]);
    await reader.pendingRequests([4]);
    expect(seen.length).toBeGreaterThan(0);
    expect(
      seen.every((args) => (args[1] ?? '').includes('/merge_requests')),
    ).toBe(true);
  });
});
