import { describe, expect, it } from 'vitest';
import { gitlabBlockers } from './gitlab-blockers.ts';

function answer(projectId: unknown, blockerProjectId: unknown): unknown {
  return {
    data: {
      project: {
        id: projectId,
        issues: {
          nodes: [
            {
              iid: '7',
              blockedByIssues: {
                nodes: [{ iid: '3', projectId: blockerProjectId }],
              },
            },
          ],
          pageInfo: { hasNextPage: false, endCursor: null },
        },
      },
    },
  };
}

async function blockers(
  projectId: unknown,
  blockerProjectId: unknown,
): Promise<number[] | undefined> {
  const found = await gitlabBlockers(
    () => Promise.resolve(answer(projectId, blockerProjectId)),
    'example-group/example-api',
    { since: null, closedUpdated: false },
  );
  return found?.get(7);
}

describe('the project of a GitLab blocker', () => {
  it.each([
    ['gid://gitlab/Project/12', 12],
    ['gid://gitlab/Project/12', '12'],
    ['gid://gitlab/Project/12', 'gid://gitlab/Project/012'],
    [12, 'gid://gitlab/Project/12'],
  ])('counts a blocker of %j from %j', async (project, blocker) => {
    expect(await blockers(project, blocker)).toEqual([3]);
  });

  it.each([
    ['gid://gitlab/Project/12', 'gid://gitlab/Project/13'],
    ['gid://gitlab/Project/12', 'gid://gitlab/Project/12x'],
    ['gid://gitlab/Project/12', 'gid://gitlab/Project/'],
    ['gid://gitlab/Project/12', 'gid://gitlab/Project/١٢'],
    ['gid://gitlab/Project/0', 'gid://gitlab/Project/0'],
    ['gid://gitlab/Project/12', null],
    ['gid://gitlab/Project', 'gid://gitlab/Project'],
  ])('leaves out a blocker of %j from %j', async (project, blocker) => {
    expect(await blockers(project, blocker)).toEqual([]);
  });

  it('reads the digits that end a long run of digits', async () => {
    const digits = '1'.repeat(10_000);
    expect(await blockers(`gid://gitlab/Project/${digits}x`, 12)).toEqual([]);
    expect(await blockers(`x${'0'.repeat(10_000)}12`, 12)).toEqual([3]);
  });
});
