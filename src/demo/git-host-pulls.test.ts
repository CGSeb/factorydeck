import { describe, expect, it } from 'vitest';
import {
  GITHUB_PULL_REQUEST_FIELDS,
  githubPullRequest,
} from '../git-host/pull-request-host.ts';
import { fakeCliAnswer } from './fake-git-host-answer.ts';
import { demoGitHub } from './git-host.ts';

const NOW = new Date('2026-11-24T10:00:00.000Z');

function answer(args: string[]): unknown {
  const data = demoGitHub(NOW);
  const result = fakeCliAnswer(data, '/nowhere', args);
  if (!('code' in result) || result.code !== 0) {
    throw new Error(`Fake gh failed: ${JSON.stringify(result)}`);
  }
  return JSON.parse(result.stdout);
}

function openRequest(): { repository: string; number: number } {
  const data = demoGitHub(NOW);
  const row = data.requests.find(
    (request) => request['state'] === 'OPEN' && request['isDraft'] === false,
  );
  if (row === undefined) throw new Error('No open request in the demo');
  return { repository: data.repository, number: Number(row['number']) };
}

describe('demo pull requests', () => {
  it('answers the live read of an open request with what a merge needs', () => {
    const { repository, number } = openRequest();
    const live = githubPullRequest(
      answer([
        'pr',
        'view',
        '--repo',
        repository,
        '--json',
        GITHUB_PULL_REQUEST_FIELDS,
        String(number),
      ]),
    );
    expect(live).toMatchObject({
      number,
      state: 'open',
      mergeable: true,
      fork: false,
    });
    expect(live?.headSha).not.toBe('');
  });

  it('keeps answering the collection read, with the number first', () => {
    const { repository, number } = openRequest();
    expect(
      answer(['pr', 'view', String(number), '--repo', repository]),
    ).toMatchObject({ number });
  });

  it('merges a request and deletes its branch', () => {
    const { repository, number } = openRequest();
    expect(
      answer([
        'api',
        '--method',
        'PUT',
        '--raw-field',
        'merge_method=squash',
        '--raw-field',
        'sha=d3m0',
        `repos/${repository}/pulls/${String(number)}/merge`,
      ]),
    ).toMatchObject({ merged: true });
    expect(
      answer([
        'api',
        '--method',
        'DELETE',
        `repos/${repository}/git/refs/heads/feat/12-demo`,
      ]),
    ).toEqual({});
  });
});
