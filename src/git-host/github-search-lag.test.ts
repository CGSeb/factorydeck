import { describe, expect, it } from 'vitest';
import { ghIssue } from '../test/git-host.ts';
import { githubCodeReader } from './github-code.ts';
import { githubIssueReader } from './github-issues.ts';

const SINCE = new Date('2026-03-03T08:00:00.500Z');
const REREAD = '2026-03-03T07:50:00+00:00';
const NO_PAGE = { nodes: [], pageInfo: { hasNextPage: false } };

describe('an incremental GitHub read', () => {
  it('starts ten minutes early for issues, their timelines and their blockers', async () => {
    const calls: string[][] = [];
    const reader = githubIssueReader(async (args) => {
      calls.push(args);
      return args[0] === 'api'
        ? { data: { repository: { id: 'r', issues: NO_PAGE } } }
        : [ghIssue(1, '2026-03-03T07:59:57Z')];
    }, 'example-org/example-app');
    await reader.issues(SINCE);
    expect(calls[0]).toContain(`sort:updated-asc updated:>=${REREAD}`);
    expect(calls[1]).toContain(`since=${REREAD}`);
    await reader.blockers({ since: SINCE, closedUpdated: true });
    expect(calls.at(-1)).toContain(`since=${REREAD}`);
  });

  it('starts ten minutes early for pull requests', async () => {
    const calls: string[][] = [];
    const reader = githubCodeReader(async (args) => {
      calls.push(args);
      return [];
    }, 'example-org/example-app');
    await reader.requests(SINCE);
    expect(calls[0]).toContain(`sort:updated-asc updated:>=${REREAD}`);
  });
});
