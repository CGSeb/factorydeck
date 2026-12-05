import { describe, expect, it } from 'vitest';
import { HOST_CLI_TIMEOUT_MS } from '../team/host-cli.ts';
import type { IssueCli } from './issue-cli.ts';
import {
  type LivePullRequest,
  type PullRequestTarget,
  pullRequestHost,
} from './pull-request-host.ts';

const TARGET: PullRequestTarget = {
  gitHost: 'github',
  host: 'github.com',
  path: 'owner/shop',
};

const PULL_REQUEST: LivePullRequest = {
  number: 12,
  url: 'https://github.com/owner/shop/pull/12',
  title: 'Add a thing',
  state: 'open',
  draft: false,
  mergeable: true,
  checks: 'passing',
  headSha: 'abc',
  branch: 'feature',
  fork: false,
};

const SILENT: IssueCli = () =>
  Promise.resolve({
    ok: false,
    failure: 'unreachable',
    status: undefined,
    message: '',
    timedOut: true,
  });

describe('pullRequestHost timeout message', () => {
  it.each([
    [2000, 'gh did not answer within 2 seconds'],
    [HOST_CLI_TIMEOUT_MS, 'gh did not answer within 30 seconds'],
  ])(
    'names the %d ms limit of a merge that does not answer',
    async (ms, error) => {
      const host = pullRequestHost(SILENT, TARGET, ms);
      await expect(host.merge(PULL_REQUEST, 'squash')).resolves.toEqual({
        ok: false,
        changed: false,
        error,
      });
    },
  );

  it('names the same limit when a comment does not answer', async () => {
    const host = pullRequestHost(SILENT, TARGET, 2000);
    await expect(host.comment(PULL_REQUEST, 'Fix')).resolves.toEqual({
      ok: false,
      error: 'gh did not answer within 2 seconds',
    });
  });

  it('waits 30 seconds by default', () => {
    expect(HOST_CLI_TIMEOUT_MS).toBe(30_000);
  });
});
