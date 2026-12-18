import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { gitHostIssue, gitHostRequest } from '../db/schema.ts';
import { writeFakeGitHostData } from '../demo/fake-git-host.ts';
import { fakeCollectionInProcess } from '../demo/fake-git-host-token.ts';
import {
  T1,
  addProject,
  clock,
  ghIssue,
  ghRequest,
  github,
} from '../test/git-host.ts';
import { outcomeContext } from '../test/outcome.ts';
import { collect } from './collect.ts';

const ctx = outcomeContext();

const NEEDS_SPEC = { name: 'agent:needs-spec', color: '' };
const SPEC = { name: 'spec', color: '' };
const CHANGED = '2026-03-03T07:59:57Z';

async function collectAt(at: string): Promise<void> {
  const result = await collect(ctx.db(), {
    ...fakeCollectionInProcess(),
    now: clock(at),
  });
  expect(result.failures).toEqual([]);
}

describe('a change the GitHub search index shows late', () => {
  it('is read by the next collection, though it is older than the last one', async () => {
    const before = github({
      issues: [ghIssue(1, T1, { labels: [SPEC, NEEDS_SPEC] })],
      requests: [ghRequest(3, [1], [])],
    });
    const root = await addProject(ctx.db(), ctx.work(), 'app', before);
    await collectAt('2026-03-03T07:55:00Z');
    await collectAt('2026-03-03T08:00:00Z');

    await writeFakeGitHostData(root, {
      ...github({
        issues: [ghIssue(1, CHANGED, { labels: [SPEC] })],
        requests: [
          ghRequest(3, [1], [], { title: 'Renamed', updatedAt: CHANGED }),
        ],
      }),
      log: join(root, 'calls.log'),
    });
    await collectAt('2026-03-03T08:05:00Z');

    const [issue] = await ctx.db().select().from(gitHostIssue);
    expect(issue?.labels.map((label) => label.name)).toEqual(['spec']);
    const [request] = await ctx.db().select().from(gitHostRequest);
    expect(request?.title).toBe('Renamed');
  });
});
